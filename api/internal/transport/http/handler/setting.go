package handler

import (
	"net/http"
	"strconv"
	"strings"

	"tempmail/internal/config"
	"tempmail/internal/store"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type SettingHandler struct {
	store *store.Store
	cfg   *config.Config
}

func NewSettingHandler(s *store.Store, cfg *config.Config) *SettingHandler {
	return &SettingHandler{store: s, cfg: cfg}
}

func (h *SettingHandler) GetPublic(c *gin.Context) {
	ctx := c.Request.Context()
	regOpen := h.store.GetBoolSetting(ctx, "registration_open", false)
	siteTitle, _ := h.store.GetSetting(ctx, "site_title")
	siteLogo, _ := h.store.GetSetting(ctx, "site_logo")
	siteLogoURL, _ := h.store.GetSetting(ctx, "site_logo_url")
	siteSubtitle, _ := h.store.GetSetting(ctx, "site_subtitle")
	defaultDomain, _ := h.store.GetSetting(ctx, "default_domain")
	announce, _ := h.store.GetSetting(ctx, "announcement")
	smtpIP := h.store.GetSMTPServerIP(ctx, h.cfg.SMTPServerIP)
	smtpHostname := h.store.GetSMTPHostname(ctx, h.cfg.SMTPHostname)
	renewMins := h.store.GetMailboxRenewMinutes(ctx)
	maxTTLMins := h.store.GetMailboxMaxTTLMinutes(ctx)
	apiKeyLogin := h.store.GetBoolSetting(ctx, "apikey_login_enabled", true)
	githubEnabled := h.cfg.GitHubOAuthConfigured() && h.store.GetBoolSetting(ctx, "oauth_github_enabled", false)
	linuxdoEnabled := h.cfg.LinuxDOOAuthConfigured() && h.store.GetBoolSetting(ctx, "oauth_linuxdo_enabled", false)
	uiPreset, _ := h.store.GetSetting(ctx, "ui_theme_preset")
	if strings.TrimSpace(uiPreset) == "" {
		uiPreset = "vercel-black"
	}
	uiGlass := h.store.GetBoolSetting(ctx, "ui_glass_enabled", true)
	uiGlassBlur, _ := h.store.GetSetting(ctx, "ui_glass_blur")
	uiGlassLightOp, _ := h.store.GetSetting(ctx, "ui_glass_light_opacity")
	uiGlassDarkOp, _ := h.store.GetSetting(ctx, "ui_glass_dark_opacity")
	uiGlassSat, _ := h.store.GetSetting(ctx, "ui_glass_saturation")
	uiWallpaperEnabled := h.store.GetBoolSetting(ctx, "ui_wallpaper_enabled", false)
	uiWallpaperURL, _ := h.store.GetSetting(ctx, "ui_wallpaper_url")
	uiWallpaperBrightness, _ := h.store.GetSetting(ctx, "ui_wallpaper_brightness")
	uiWallpaperBlur, _ := h.store.GetSetting(ctx, "ui_wallpaper_blur")

	c.JSON(http.StatusOK, gin.H{
		"registration_open":       regOpen,
		"site_title":              siteTitle,
		"site_logo":               siteLogo,
		"site_logo_url":           strings.TrimSpace(siteLogoURL),
		"site_subtitle":           siteSubtitle,
		"default_domain":          strings.TrimSpace(defaultDomain),
		"smtp_server_ip":          smtpIP,
		"smtp_hostname":           smtpHostname,
		"announcement":            announce,
		"mailbox_renew_minutes":   renewMins,
		"mailbox_max_ttl_minutes": maxTTLMins,
		"apikey_login_enabled":    apiKeyLogin,
		"oauth_github_enabled":    githubEnabled,
		"oauth_linuxdo_enabled":   linuxdoEnabled,
		"ui_theme_preset":         strings.TrimSpace(uiPreset),
		"ui_glass_enabled":        uiGlass,
		"ui_glass_blur":           strings.TrimSpace(uiGlassBlur),
		"ui_glass_light_opacity":  strings.TrimSpace(uiGlassLightOp),
		"ui_glass_dark_opacity":   strings.TrimSpace(uiGlassDarkOp),
		"ui_glass_saturation":     strings.TrimSpace(uiGlassSat),
		"ui_wallpaper_enabled":    uiWallpaperEnabled,
		"ui_wallpaper_url":        strings.TrimSpace(uiWallpaperURL),
		"ui_wallpaper_brightness": strings.TrimSpace(uiWallpaperBrightness),
		"ui_wallpaper_blur":       strings.TrimSpace(uiWallpaperBlur),
	})
}

func (h *SettingHandler) AdminGetAll(c *gin.Context) {
	settings, err := h.store.GetAllSettings(c.Request.Context())
	if err != nil {
		respondInternalError(c, "get_all_settings", err)
		return
	}
	if strings.TrimSpace(settings["reserved_mailbox_addresses"]) == "" {
		settings["reserved_mailbox_addresses"] = store.DefaultReservedMailboxAddresses
	}
	if strings.TrimSpace(settings["subdomain_wordlist"]) == "" {
		settings["subdomain_wordlist"] = store.DefaultSubdomainWordlistText
	}
	settings["_github_oauth_configured"] = strconv.FormatBool(h.cfg.GitHubOAuthConfigured())
	settings["_linuxdo_oauth_configured"] = strconv.FormatBool(h.cfg.LinuxDOOAuthConfigured())
	c.JSON(http.StatusOK, settings)
}

func (h *SettingHandler) AdminUpdate(c *gin.Context) {
	var req map[string]string
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_REQUEST", "invalid settings payload")
		return
	}

	allowed := map[string]bool{
		"registration_open":          true,
		"rate_limit_enabled":         true,
		"apikey_login_enabled":       true,
		"oauth_github_enabled":       true,
		"oauth_linuxdo_enabled":      true,
		"max_mailboxes_per_user":     true,
		"smtp_server_ip":             true,
		"smtp_hostname":              true,
		"site_title":                 true,
		"site_logo":                  true,
		"site_logo_url":              true,
		"site_subtitle":              true,
		"announcement":               true,
		"default_domain":             true,
		"mailbox_ttl_minutes":        true,
		"mailbox_renew_minutes":      true,
		"mailbox_max_ttl_minutes":    true,
		"reserved_mailbox_addresses": true,
		"subdomain_wordlist":         true,
		"unknown_recipient_policy":   true,
		"catchall_admin_account_id":  true,
		"ui_theme_preset":            true,
		"ui_glass_enabled":           true,
		"ui_glass_blur":              true,
		"ui_glass_light_opacity":     true,
		"ui_glass_dark_opacity":      true,
		"ui_glass_saturation":        true,
		"ui_wallpaper_enabled":       true,
		"ui_wallpaper_url":           true,
		"ui_wallpaper_brightness":    true,
		"ui_wallpaper_blur":          true,
	}

	ctx := c.Request.Context()
	for k, v := range req {
		if !allowed[k] {
			respondError(c, http.StatusBadRequest, "UNKNOWN_SETTING", "unknown setting key: "+k)
			return
		}
		switch k {
		case "registration_open", "rate_limit_enabled", "apikey_login_enabled", "oauth_github_enabled", "oauth_linuxdo_enabled",
			"ui_glass_enabled", "ui_wallpaper_enabled":
			lv := strings.ToLower(strings.TrimSpace(v))
			if lv != "true" && lv != "false" {
				respondError(c, http.StatusBadRequest, "INVALID_SETTING", k+" must be true or false")
				return
			}
			v = lv
		case "mailbox_ttl_minutes", "mailbox_renew_minutes", "mailbox_max_ttl_minutes":
			n, err := strconv.Atoi(strings.TrimSpace(v))
			if err != nil || n < 1 || n > 525600 {
				respondError(c, http.StatusBadRequest, "INVALID_SETTING", k+" must be between 1 and 525600")
				return
			}
			v = strconv.Itoa(n)
		case "max_mailboxes_per_user":
			n, err := strconv.Atoi(strings.TrimSpace(v))
			if err != nil || n < 1 || n > 100000 {
				respondError(c, http.StatusBadRequest, "INVALID_SETTING", "max_mailboxes_per_user must be between 1 and 100000")
				return
			}
			v = strconv.Itoa(n)
		case "site_logo_url", "ui_wallpaper_url":
			v = strings.TrimSpace(v)
			if v != "" && !strings.HasPrefix(v, "https://") && !strings.HasPrefix(v, "http://") && !strings.HasPrefix(v, "/") {
				respondError(c, http.StatusBadRequest, "INVALID_SETTING", k+" must start with https://, http://, or /")
				return
			}
		case "ui_theme_preset":
			v = strings.TrimSpace(strings.ToLower(v))
			switch v {
			case "vercel-black", "graphite-gray", "classic-blue-black", "warm-black", "cool-black":
			default:
				respondError(c, http.StatusBadRequest, "INVALID_SETTING", "invalid ui_theme_preset")
				return
			}
		case "ui_glass_blur":
			n, err := strconv.Atoi(strings.TrimSpace(v))
			if err != nil || n < 0 || n > 32 {
				respondError(c, http.StatusBadRequest, "INVALID_SETTING", "ui_glass_blur must be between 0 and 32")
				return
			}
			v = strconv.Itoa(n)
		case "ui_glass_saturation":
			n, err := strconv.Atoi(strings.TrimSpace(v))
			if err != nil || n < 80 || n > 200 {
				respondError(c, http.StatusBadRequest, "INVALID_SETTING", "ui_glass_saturation must be between 80 and 200")
				return
			}
			v = strconv.Itoa(n)
		case "ui_glass_light_opacity", "ui_glass_dark_opacity":
			f, err := strconv.ParseFloat(strings.TrimSpace(v), 64)
			if err != nil || f < 0.05 || f > 1.0 {
				respondError(c, http.StatusBadRequest, "INVALID_SETTING", k+" must be between 0.05 and 1.00")
				return
			}
			v = strconv.FormatFloat(f, 'f', 2, 64)
		case "ui_wallpaper_brightness":
			n, err := strconv.Atoi(strings.TrimSpace(v))
			if err != nil || n < 20 || n > 100 {
				respondError(c, http.StatusBadRequest, "INVALID_SETTING", "ui_wallpaper_brightness must be between 20 and 100")
				return
			}
			v = strconv.Itoa(n)
		case "ui_wallpaper_blur":
			n, err := strconv.Atoi(strings.TrimSpace(v))
			if err != nil || n < 0 || n > 24 {
				respondError(c, http.StatusBadRequest, "INVALID_SETTING", "ui_wallpaper_blur must be between 0 and 24")
				return
			}
			v = strconv.Itoa(n)
		case "default_domain":
			v = strings.TrimSpace(strings.ToLower(v))
			if v != "" {
				normalized, err := store.NormalizeManagedDomain(v)
				if err != nil {
					respondError(c, http.StatusBadRequest, "INVALID_SETTING", "invalid default_domain: "+err.Error())
					return
				}
				v = normalized
			}
		case "unknown_recipient_policy":
			switch strings.ToLower(strings.TrimSpace(v)) {
			case store.UnknownRecipientPolicyClaimable, store.UnknownRecipientPolicyAdminOnly:
				v = strings.ToLower(strings.TrimSpace(v))
			default:
				respondError(c, http.StatusBadRequest, "INVALID_SETTING", "unknown_recipient_policy must be claimable or admin_only")
				return
			}
		case "catchall_admin_account_id":
			v = strings.TrimSpace(v)
			if v != "" {
				accountID, err := uuid.Parse(v)
				if err != nil {
					respondError(c, http.StatusBadRequest, "INVALID_SETTING", "catchall_admin_account_id must be a valid UUID or empty")
					return
				}
				account, err := h.store.GetAccountByID(ctx, accountID)
				if err != nil {
					respondError(c, http.StatusBadRequest, "INVALID_SETTING", "catchall admin account not found")
					return
				}
				if !account.IsAdmin || !account.IsActive || account.IsSystem {
					respondError(c, http.StatusBadRequest, "INVALID_SETTING", "catchall admin account must be an active non-system admin")
					return
				}
				v = accountID.String()
			}
		case "reserved_mailbox_addresses":
			v = store.NormalizeReservedMailboxAddresses(v)
		case "subdomain_wordlist":
			v = store.NormalizeSubdomainWordlist(v)
		default:
			v = strings.TrimSpace(v)
		}

		if err := h.store.SetSetting(ctx, k, v); err != nil {
			respondInternalError(c, "set_setting", err)
			return
		}
	}
	c.JSON(http.StatusOK, gin.H{"message": "settings updated"})
}
