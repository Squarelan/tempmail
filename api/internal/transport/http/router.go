package http

import (
	"net/http"
	"time"

	"tempmail/internal/config"
	"tempmail/internal/realtime"
	"tempmail/internal/service"
	"tempmail/internal/store"
	"tempmail/internal/transport/http/handler"
	"tempmail/internal/transport/http/middleware"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

func NewRouter(cfg *config.Config, db *store.Store, rdb *redis.Client, hub *realtime.Hub) *gin.Engine {
	gin.SetMode(gin.ReleaseMode)
	r := gin.New()
	r.Use(gin.Recovery())

	if len(cfg.TrustedProxies) > 0 {
		_ = r.SetTrustedProxies(cfg.TrustedProxies)
	} else {
		_ = r.SetTrustedProxies(nil)
	}
	switch cfg.TrustedPlatform {
	case "cloudflare":
		r.TrustedPlatform = gin.PlatformCloudflare
	case "google":
		r.TrustedPlatform = gin.PlatformGoogleAppEngine
	case "flyio":
		r.TrustedPlatform = gin.PlatformFlyIO
	}

	if len(cfg.CORSAllowOrigins) > 0 {
		r.Use(cors.New(cors.Config{
			AllowOrigins:  cfg.CORSAllowOrigins,
			AllowMethods:  []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
			AllowHeaders:  []string{"Origin", "Content-Type", "Authorization"},
			ExposeHeaders: []string{"X-RateLimit-Limit", "X-RateLimit-Remaining", "X-RateLimit-Reset"},
			MaxAge:        12 * time.Hour,
		}))
	}

	r.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok", "time": time.Now().Unix()})
	})

	accountH := handler.NewAccountHandler(db, rdb)
	domainH := handler.NewDomainHandler(db, cfg.SMTPServerIP, cfg.SMTPHostname)
	mailboxH := handler.NewMailboxHandler(db, hub)
	emailH := handler.NewEmailHandler(db)
	catchallH := handler.NewCatchallHandler(db)
	settingH := handler.NewSettingHandler(db, cfg)
	registerH := handler.NewRegisterHandler(db)
	statsH := handler.NewStatsHandler(db, rdb)
	oauthH := handler.NewOAuthHandler(cfg, db, rdb)
	liveH := handler.NewLiveHandler(hub, rdb, db)
	deliverSvc := service.NewDeliverService(db, hub)
	internalH := handler.NewInternalHandler(db, deliverSvc, cfg.MaxDeliverBodyBytes)

	// 公开路由
	public := r.Group("/public")
	{
		public.GET("/settings", settingH.GetPublic)
		public.POST("/register",
			middleware.IPRateLimit(rdb, "register", cfg.PublicRegisterLimit, cfg.PublicRegisterWindow),
			registerH.Register,
		)
		public.GET("/stats",
			middleware.IPRateLimit(rdb, "stats", cfg.PublicStatsLimit, cfg.PublicStatsWindow),
			statsH.Get,
		)
		public.GET("/oauth/:provider/start",
			middleware.IPRateLimit(rdb, "oauth", 30, 600),
			oauthH.Start,
		)
		public.GET("/oauth/:provider/callback", oauthH.Callback)
		public.POST("/oauth/exchange",
			middleware.IPRateLimit(rdb, "oauth_exchange", 30, 600),
			oauthH.Exchange,
		)
	}

	// SSE 实时流入口（单独支持一次性 ?ticket= 或 Bearer Header，不走普通 30s WriteTimeout 限制）
	r.GET("/api/live", liveH.Stream)

	// 认证路由
	api := r.Group("/api")
	api.Use(middleware.Auth(db, rdb, cfg.AllowQueryAPIKey))
	api.Use(middleware.AccountRateLimit(rdb, db, cfg.RateLimit, cfg.RateWindow))
	{
		api.GET("/me", accountH.Me)
		api.POST("/live/ticket", liveH.CreateTicket)

		api.GET("/domains", domainH.List)
		api.GET("/domains/:id/status", domainH.GetStatus)
		api.POST("/domains/submit", domainH.Submit)
		api.GET("/stats", statsH.Get)

		api.POST("/mailboxes", mailboxH.Create)
		api.GET("/mailboxes", mailboxH.List)
		api.POST("/mailboxes/:id/renew", mailboxH.Renew)
		api.DELETE("/mailboxes/:id", mailboxH.Delete)

		api.GET("/mailboxes/:id/emails", emailH.List)
		api.GET("/mailboxes/:id/emails/:email_id", emailH.Get)
		api.DELETE("/mailboxes/:id/emails/:email_id", emailH.Delete)

		admin := api.Group("/admin")
		admin.Use(middleware.AdminOnly())
		{
			admin.POST("/accounts", accountH.Create)
			admin.GET("/accounts", accountH.List)
			admin.DELETE("/accounts/:id", accountH.Delete)
			admin.PUT("/accounts/:id/admin", accountH.SetAdmin)
			admin.PUT("/accounts/:id/quota", accountH.SetPermanentQuota)

			admin.GET("/catchall/mailboxes", catchallH.ListMailboxes)
			admin.DELETE("/catchall/mailboxes/:id", catchallH.DeleteMailbox)
			admin.GET("/catchall/mailboxes/:id/emails", catchallH.ListEmails)
			admin.GET("/catchall/mailboxes/:id/emails/:email_id", catchallH.GetEmail)
			admin.DELETE("/catchall/mailboxes/:id/emails/:email_id", catchallH.DeleteEmail)

			admin.POST("/domains", domainH.Add)
			admin.DELETE("/domains/:id", domainH.Delete)
			admin.PUT("/domains/:id/toggle", domainH.Toggle)
			admin.PUT("/domains/:id/admin-only", domainH.SetAdminOnly)
			admin.POST("/domains/admin-only/batch", domainH.BatchSetAdminOnly)
			admin.POST("/domains/mx-import", domainH.MXImport)
			admin.POST("/domains/mx-register", domainH.MXRegister)
			admin.GET("/domains/:id/status", domainH.GetStatus)

			admin.GET("/settings", settingH.AdminGetAll)
			admin.PUT("/settings", settingH.AdminUpdate)
		}
	}

	// 内部路由（受 X-Internal-Token 保护）
	internal := r.Group("/internal")
	internal.Use(middleware.InternalTokenAuth(cfg.InternalAPISecret))
	{
		internal.GET("/domains", internalH.ListDomains)
		internal.POST("/deliver", internalH.Deliver)
	}

	return r
}
