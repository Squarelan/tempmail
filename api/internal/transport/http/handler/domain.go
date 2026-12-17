package handler

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"tempmail/internal/model"
	"tempmail/internal/store"
	"tempmail/internal/transport/http/middleware"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
)

const (
	maxPendingDomainsGlobal  = 100
	maxPendingDomainsPerUser = 10
)

type DomainHandler struct {
	store       *store.Store
	cfgIP       string
	cfgHostname string
}

func NewDomainHandler(s *store.Store, smtpIP, smtpHostname string) *DomainHandler {
	return &DomainHandler{store: s, cfgIP: smtpIP, cfgHostname: smtpHostname}
}

func (h *DomainHandler) getServerIP(ctx context.Context) string {
	return h.store.GetSMTPServerIP(ctx, h.cfgIP)
}

func (h *DomainHandler) getServerHostname(ctx context.Context) string {
	return h.store.GetSMTPHostname(ctx, h.cfgHostname)
}

func (h *DomainHandler) buildDNSRecords(domain, serverIP, hostname string) []model.DNSRecord {
	isWildcard := store.IsWildcardDomain(domain)
	baseDomain := domain
	mxHost := "@"
	txtHost := "@"

	if isWildcard {
		baseDomain = store.WildcardBaseDomain(domain)
		mxHost = "*"
		txtHost = "*"
	}

	mxValue := hostname
	if mxValue == "" {
		mxValue = fmt.Sprintf("mail.%s", baseDomain)
	}

	records := []model.DNSRecord{
		{Type: "MX", Host: mxHost, Value: mxValue, Priority: 10, Description: "邮件交换记录，指向本服务器"},
	}

	if hostname == "" {
		records = append(records, model.DNSRecord{
			Type:        "A",
			Host:        fmt.Sprintf("mail.%s", baseDomain),
			Value:       serverIP,
			Description: "邮件服务器 A 记录",
		})
	}

	records = append(records, model.DNSRecord{
		Type:        "TXT",
		Host:        txtHost,
		Value:       fmt.Sprintf("v=spf1 ip4:%s ~all", serverIP),
		Description: "SPF 记录（可选）",
	})

	return records
}

func (h *DomainHandler) buildDomainInstructions(domain string) string {
	if store.IsWildcardDomain(domain) {
		baseDomain := store.WildcardBaseDomain(domain)
		return fmt.Sprintf(
			"请在域名 %s 的 DNS 管理面板中为通配子域规则 %s 添加以上记录。任意子域（如 inbox.%s、a.b.%s）均可收信；根域 %s 本身不会被覆盖，如需接收 @%s 请额外添加精确域名。",
			baseDomain, domain, baseDomain, baseDomain, baseDomain, baseDomain,
		)
	}
	return fmt.Sprintf("请在域名 %s 的 DNS 管理面板中添加以上记录，通常 5-30 分钟内生效。", domain)
}

func (h *DomainHandler) Add(c *gin.Context) {
	account := middleware.GetAccount(c)
	var req struct {
		Domain string `json:"domain" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_REQUEST", "domain is required")
		return
	}

	normalizedDomain, err := store.NormalizeManagedDomain(req.Domain)
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_DOMAIN", err.Error())
		return
	}

	var submittedBy = &account.ID
	domain, err := h.store.AddDomain(c.Request.Context(), normalizedDomain, submittedBy)
	if err != nil {
		if store.IsUniqueViolation(err) {
			respondError(c, http.StatusConflict, "DOMAIN_EXISTS", "domain already exists")
			return
		}
		respondInternalError(c, "add_domain", err)
		return
	}

	serverIP := h.getServerIP(c.Request.Context())
	hostname := h.getServerHostname(c.Request.Context())
	c.JSON(http.StatusCreated, gin.H{
		"domain":       domain,
		"dns_records":  h.buildDNSRecords(normalizedDomain, serverIP, hostname),
		"instructions": h.buildDomainInstructions(normalizedDomain),
	})
}

func (h *DomainHandler) List(c *gin.Context) {
	account := middleware.GetAccount(c)
	var (
		domains []model.Domain
		err     error
	)
	if account != nil && account.IsAdmin {
		domains, err = h.store.ListDomains(c.Request.Context())
	} else {
		domains, err = h.store.ListPublicDomains(c.Request.Context())
	}
	if err != nil {
		respondInternalError(c, "list_domains", err)
		return
	}
	if domains == nil {
		domains = []model.Domain{}
	}
	c.JSON(http.StatusOK, gin.H{"domains": domains})
}

func (h *DomainHandler) Delete(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid domain id")
		return
	}
	force := strings.EqualFold(strings.TrimSpace(c.Query("force")), "true")

	if !force {
		count, err := h.store.CountMailboxesByDomain(c.Request.Context(), id)
		if err != nil {
			respondInternalError(c, "count_domain_mailboxes", err)
			return
		}
		if count > 0 {
			respondError(c, http.StatusConflict, "DOMAIN_IN_USE",
				fmt.Sprintf("该域名下仍有 %d 个关联邮箱，请先清理邮箱或使用强制删除（force=true）", count))
			return
		}
	}

	if err := h.store.DeleteDomain(c.Request.Context(), id, force); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			respondError(c, http.StatusNotFound, "NOT_FOUND", "domain not found")
			return
		}
		if store.IsForeignKeyViolation(err) {
			respondError(c, http.StatusConflict, "DOMAIN_IN_USE", "domain still has active mailboxes; pass force=true to cascade delete")
			return
		}
		respondInternalError(c, "delete_domain", err)
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "domain deleted"})
}

func (h *DomainHandler) Toggle(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid domain id")
		return
	}

	var req struct {
		Active bool `json:"active"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_REQUEST", "invalid request payload")
		return
	}

	if err := h.store.ToggleDomain(c.Request.Context(), id, req.Active); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			respondError(c, http.StatusNotFound, "NOT_FOUND", "domain not found")
			return
		}
		respondInternalError(c, "toggle_domain", err)
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "domain updated"})
}

func (h *DomainHandler) SetAdminOnly(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid domain id")
		return
	}

	var req struct {
		AdminOnly bool `json:"admin_only"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_REQUEST", "invalid request payload")
		return
	}

	if err := h.store.SetDomainAdminOnly(c.Request.Context(), id, req.AdminOnly); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			respondError(c, http.StatusNotFound, "NOT_FOUND", "domain not found")
			return
		}
		respondInternalError(c, "set_domain_admin_only", err)
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "domain visibility updated", "admin_only": req.AdminOnly})
}

func (h *DomainHandler) BatchSetAdminOnly(c *gin.Context) {
	var req struct {
		IDs       []int `json:"ids"`
		All       bool  `json:"all"`
		AdminOnly bool  `json:"admin_only"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_REQUEST", "invalid request payload")
		return
	}
	if !req.All && len(req.IDs) == 0 {
		respondError(c, http.StatusBadRequest, "INVALID_REQUEST", "ids or all=true is required")
		return
	}

	affected, err := h.store.BatchSetDomainsAdminOnly(c.Request.Context(), req.IDs, req.All, req.AdminOnly)
	if err != nil {
		respondInternalError(c, "batch_set_domains_admin_only", err)
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"message":    "domains visibility updated",
		"affected":   affected,
		"admin_only": req.AdminOnly,
	})
}

func (h *DomainHandler) MXImport(c *gin.Context) {
	account := middleware.GetAccount(c)
	var req struct {
		Domain string `json:"domain" binding:"required"`
		Force  bool   `json:"force"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_REQUEST", "domain is required")
		return
	}
	normalizedDomain, err := store.NormalizeManagedDomain(req.Domain)
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_DOMAIN", err.Error())
		return
	}

	ctx := c.Request.Context()
	serverIP := h.getServerIP(ctx)
	hostname := h.getServerHostname(ctx)

	matched, mxHosts, mxStatus := store.CheckDomainMX(ctx, normalizedDomain, serverIP, hostname)
	if !matched && !req.Force {
		c.JSON(http.StatusUnprocessableEntity, gin.H{
			"code":      "MX_NOT_MATCHED",
			"error":     "MX 检测未通过，如确定要导入请传 force=true",
			"mx_status": mxStatus,
			"mx_hosts":  mxHosts,
			"server_ip": serverIP,
			"domain":    normalizedDomain,
			"dns_hint":  h.buildDNSRecords(normalizedDomain, serverIP, hostname),
		})
		return
	}

	domain, err := h.store.AddDomain(ctx, normalizedDomain, &account.ID)
	if err != nil {
		if store.IsUniqueViolation(err) {
			respondError(c, http.StatusConflict, "DOMAIN_EXISTS", "域名已存在")
			return
		}
		respondInternalError(c, "mx_import_domain", err)
		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"domain":     domain,
		"mx_status":  mxStatus,
		"mx_matched": matched,
		"message":    fmt.Sprintf("域名 %s 已导入域名池，Postfix 将在 30 秒内自动同步", normalizedDomain),
	})
}

func (h *DomainHandler) MXRegister(c *gin.Context) {
	account := middleware.GetAccount(c)
	var req struct {
		Domain string `json:"domain" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_REQUEST", "domain is required")
		return
	}
	normalizedDomain, err := store.NormalizeManagedDomain(req.Domain)
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_DOMAIN", err.Error())
		return
	}

	ctx := c.Request.Context()
	serverIP := h.getServerIP(ctx)
	hostname := h.getServerHostname(ctx)
	dnsRequired := h.buildDNSRecords(normalizedDomain, serverIP, hostname)

	// 若域名已存在，优先检查是否被管理员手动禁用或设为仅管理员
	if existing, err := h.store.GetDomainByNameAnyStatus(ctx, normalizedDomain); err == nil {
		if existing.AdminOnly && !account.IsAdmin {
			respondError(c, http.StatusForbidden, "DOMAIN_ADMIN_ONLY", "该域名仅限管理员使用")
			return
		}
		if existing.Status == "disabled" && existing.DisabledByAdmin && !account.IsAdmin {
			respondError(c, http.StatusForbidden, "DOMAIN_DISABLED_BY_ADMIN", "该域名已被管理员停用，无法重新提交")
			return
		}
		if existing.Status == "active" {
			c.JSON(http.StatusOK, gin.H{
				"domain":  existing,
				"status":  existing.Status,
				"message": "域名已存在且处于激活状态",
			})
			return
		}
	} else if !errors.Is(err, pgx.ErrNoRows) {
		respondInternalError(c, "check_existing_domain", err)
		return
	}

	// 非管理员受待验证队列数量限制，防 DNS 探测队列滥用
	if !account.IsAdmin {
		globalPending, err := h.store.CountPendingDomains(ctx)
		if err != nil {
			respondInternalError(c, "count_pending_global", err)
			return
		}
		if globalPending >= maxPendingDomainsGlobal {
			respondError(c, http.StatusTooManyRequests, "PENDING_QUEUE_FULL", "当前待验证域名队列已满，请稍后再试")
			return
		}
		userPending, err := h.store.CountPendingDomainsByAccount(ctx, account.ID)
		if err != nil {
			respondInternalError(c, "count_pending_user", err)
			return
		}
		if userPending >= maxPendingDomainsPerUser {
			respondError(c, http.StatusTooManyRequests, "USER_PENDING_LIMIT", fmt.Sprintf("您最多同时有 %d 个待验证域名", maxPendingDomainsPerUser))
			return
		}
	}

	matched, _, mxStatus := store.CheckDomainMX(ctx, normalizedDomain, serverIP, hostname)
	if matched {
		if existing, err := h.store.GetDomainByNameAnyStatus(ctx, normalizedDomain); err == nil {
			if err := h.store.PromoteDomainToActive(ctx, existing.ID); err != nil {
				respondInternalError(c, "promote_domain", err)
				return
			}
			updated, _ := h.store.GetDomainByID(ctx, existing.ID)
			c.JSON(http.StatusOK, gin.H{
				"domain":    updated,
				"status":    "active",
				"mx_status": mxStatus,
				"message":   "MX 验证通过，域名已重新激活",
			})
			return
		}

		domain, err := h.store.AddDomain(ctx, normalizedDomain, &account.ID)
		if err != nil {
			respondInternalError(c, "add_verified_domain", err)
			return
		}
		c.JSON(http.StatusCreated, gin.H{
			"domain":    domain,
			"status":    "active",
			"mx_status": mxStatus,
			"message":   "MX 验证通过，域名已立即加入域名池",
		})
		return
	}

	domain, err := h.store.AddDomainPending(ctx, normalizedDomain, &account.ID, account.IsAdmin)
	if err != nil {
		if errors.Is(err, store.ErrDomainDisabledByAdmin) {
			respondError(c, http.StatusForbidden, "DOMAIN_DISABLED_BY_ADMIN", "该域名已被管理员停用，无法重新提交")
			return
		}
		respondInternalError(c, "add_pending_domain", err)
		return
	}

	c.JSON(http.StatusAccepted, gin.H{
		"domain":       domain,
		"status":       domain.Status,
		"server_ip":    serverIP,
		"mx_status":    mxStatus,
		"message":      fmt.Sprintf("域名 %s 已进入待验证队列，后台每 30 秒自动检测 MX 记录，通过后自动激活", normalizedDomain),
		"dns_required": dnsRequired,
	})
}

func (h *DomainHandler) Submit(c *gin.Context) {
	h.MXRegister(c)
}

func (h *DomainHandler) GetStatus(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_ID", "invalid domain id")
		return
	}

	account := middleware.GetAccount(c)
	domain, err := h.store.GetDomainByID(c.Request.Context(), id)
	if err != nil || (domain.AdminOnly && (account == nil || !account.IsAdmin)) {
		respondError(c, http.StatusNotFound, "NOT_FOUND", "domain not found")
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"id":                domain.ID,
		"domain":            domain.Domain,
		"status":            domain.Status,
		"is_active":         domain.IsActive,
		"disabled_by_admin": domain.DisabledByAdmin,
		"admin_only":        domain.AdminOnly,
		"mx_checked_at":     domain.MxCheckedAt,
	})
}
