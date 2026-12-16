package handler

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"tempmail/internal/config"
	"tempmail/internal/store"

	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

const (
	oauthStatePrefix    = "oauth:state:"
	oauthExchangePrefix = "oauth:exchange:"
	oauthStateTTL       = 10 * time.Minute
	oauthExchangeTTL    = 60 * time.Second
)

type OAuthHandler struct {
	cfg        *config.Config
	store      *store.Store
	rdb        *redis.Client
	httpClient *http.Client
}

func NewOAuthHandler(cfg *config.Config, s *store.Store, rdb *redis.Client) *OAuthHandler {
	return &OAuthHandler{
		cfg:        cfg,
		store:      s,
		rdb:        rdb,
		httpClient: &http.Client{Timeout: 12 * time.Second},
	}
}

func (h *OAuthHandler) Start(c *gin.Context) {
	provider := strings.ToLower(strings.TrimSpace(c.Param("provider")))
	ctx := c.Request.Context()

	if !h.isProviderEnabled(ctx, provider) {
		respondError(c, http.StatusForbidden, "OAUTH_DISABLED", provider+" OAuth login is not enabled")
		return
	}

	state, err := randomHex(20)
	if err != nil {
		respondInternalError(c, "oauth_state_rand", err)
		return
	}
	if h.rdb == nil {
		respondError(c, http.StatusServiceUnavailable, "REDIS_REQUIRED", "OAuth requires Redis session store")
		return
	}
	if err := h.rdb.Set(ctx, oauthStatePrefix+state, provider, oauthStateTTL).Err(); err != nil {
		respondInternalError(c, "oauth_state_save", err)
		return
	}

	redirectURI := h.resolveRedirectURI(c, provider)
	var authURL string

	switch provider {
	case "github":
		q := url.Values{
			"client_id":    {h.cfg.GitHubClientID},
			"redirect_uri": {redirectURI},
			"scope":        {"read:user user:email"},
			"state":        {state},
		}
		authURL = "https://github.com/login/oauth/authorize?" + q.Encode()
	case "linuxdo":
		q := url.Values{
			"client_id":     {h.cfg.LinuxDOClientID},
			"redirect_uri":  {redirectURI},
			"response_type": {"code"},
			"scope":         {"user"},
			"state":         {state},
		}
		authURL = "https://connect.linux.do/oauth2/authorize?" + q.Encode()
	default:
		respondError(c, http.StatusBadRequest, "INVALID_PROVIDER", "unsupported OAuth provider")
		return
	}

	c.Redirect(http.StatusFound, authURL)
}

func (h *OAuthHandler) Callback(c *gin.Context) {
	provider := strings.ToLower(strings.TrimSpace(c.Param("provider")))
	code := strings.TrimSpace(c.Query("code"))
	state := strings.TrimSpace(c.Query("state"))
	ctx := c.Request.Context()

	if code == "" || state == "" || h.rdb == nil {
		c.Redirect(http.StatusFound, "/#oauth_error=invalid_callback")
		return
	}

	savedProvider, err := h.rdb.GetDel(ctx, oauthStatePrefix+state).Result()
	if err != nil || savedProvider != provider {
		c.Redirect(http.StatusFound, "/#oauth_error=invalid_state")
		return
	}

	redirectURI := h.resolveRedirectURI(c, provider)
	var providerID, username, email string

	switch provider {
	case "github":
		providerID, username, email, err = h.exchangeGitHub(ctx, code, redirectURI)
	case "linuxdo":
		providerID, username, email, err = h.exchangeLinuxDO(ctx, code, redirectURI)
	default:
		c.Redirect(http.StatusFound, "/#oauth_error=unsupported_provider")
		return
	}
	if err != nil || providerID == "" {
		c.Redirect(http.StatusFound, "/#oauth_error=oauth_exchange_failed")
		return
	}

	account, err := h.store.FindOrCreateOAuthAccount(ctx, provider, providerID, username, email)
	if err != nil {
		c.Redirect(http.StatusFound, "/#oauth_error=account_provision_failed")
		return
	}

	// 签发 60 秒一次性兑换码，绝不把永久 API Key 放进 URL 历史记录
	exchangeCode, err := randomHex(24)
	if err != nil {
		c.Redirect(http.StatusFound, "/#oauth_error=internal_error")
		return
	}
	payload, _ := json.Marshal(gin.H{
		"api_key":  account.APIKey,
		"username": account.Username,
		"provider": provider,
	})
	if err := h.rdb.Set(ctx, oauthExchangePrefix+exchangeCode, payload, oauthExchangeTTL).Err(); err != nil {
		c.Redirect(http.StatusFound, "/#oauth_error=internal_error")
		return
	}

	c.Redirect(http.StatusFound, "/#oauth_code="+url.QueryEscape(exchangeCode))
}

func (h *OAuthHandler) Exchange(c *gin.Context) {
	var req struct {
		Code string `json:"code" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		respondError(c, http.StatusBadRequest, "INVALID_REQUEST", "code is required")
		return
	}
	if h.rdb == nil {
		respondError(c, http.StatusServiceUnavailable, "REDIS_REQUIRED", "OAuth exchange unavailable")
		return
	}
	raw, err := h.rdb.GetDel(c.Request.Context(), oauthExchangePrefix+strings.TrimSpace(req.Code)).Bytes()
	if err != nil {
		respondError(c, http.StatusUnauthorized, "INVALID_CODE", "OAuth code expired or already used")
		return
	}
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		respondInternalError(c, "oauth_exchange_decode", err)
		return
	}
	c.JSON(http.StatusOK, out)
}

func (h *OAuthHandler) isProviderEnabled(ctx context.Context, provider string) bool {
	switch provider {
	case "github":
		return h.cfg.GitHubOAuthConfigured() && h.store.GetBoolSetting(ctx, "oauth_github_enabled", false)
	case "linuxdo":
		return h.cfg.LinuxDOOAuthConfigured() && h.store.GetBoolSetting(ctx, "oauth_linuxdo_enabled", false)
	default:
		return false
	}
}

func (h *OAuthHandler) resolveRedirectURI(c *gin.Context, provider string) string {
	if provider == "github" && h.cfg.GitHubRedirectURI != "" {
		return h.cfg.GitHubRedirectURI
	}
	if provider == "linuxdo" && h.cfg.LinuxDORedirectURI != "" {
		return h.cfg.LinuxDORedirectURI
	}
	base := h.cfg.PublicBaseURL
	if base == "" {
		scheme := "http"
		if strings.EqualFold(c.GetHeader("X-Forwarded-Proto"), "https") || c.Request.TLS != nil {
			scheme = "https"
		}
		base = fmt.Sprintf("%s://%s", scheme, c.Request.Host)
	}
	return fmt.Sprintf("%s/public/oauth/%s/callback", base, provider)
}

func (h *OAuthHandler) exchangeGitHub(ctx context.Context, code, redirectURI string) (string, string, string, error) {
	form := url.Values{
		"client_id":     {h.cfg.GitHubClientID},
		"client_secret": {h.cfg.GitHubClientSecret},
		"code":          {code},
		"redirect_uri":  {redirectURI},
	}
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, "https://github.com/login/oauth/access_token", strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")

	resp, err := h.httpClient.Do(req)
	if err != nil {
		return "", "", "", err
	}
	defer resp.Body.Close()

	var tok struct {
		AccessToken string `json:"access_token"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&tok); err != nil || tok.AccessToken == "" {
		return "", "", "", fmt.Errorf("failed to obtain github access token")
	}

	uReq, _ := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.github.com/user", nil)
	uReq.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	uReq.Header.Set("Accept", "application/vnd.github+json")
	uReq.Header.Set("User-Agent", "TempMail")

	uResp, err := h.httpClient.Do(uReq)
	if err != nil {
		return "", "", "", err
	}
	defer uResp.Body.Close()

	var user struct {
		ID    int64  `json:"id"`
		Login string `json:"login"`
		Email string `json:"email"`
	}
	if err := json.NewDecoder(io.LimitReader(uResp.Body, 1<<20)).Decode(&user); err != nil || user.ID == 0 {
		return "", "", "", fmt.Errorf("failed to decode github user")
	}
	return strconv.FormatInt(user.ID, 10), user.Login, user.Email, nil
}

func (h *OAuthHandler) exchangeLinuxDO(ctx context.Context, code, redirectURI string) (string, string, string, error) {
	form := url.Values{
		"grant_type":    {"authorization_code"},
		"code":          {code},
		"redirect_uri":  {redirectURI},
		"client_id":     {h.cfg.LinuxDOClientID},
		"client_secret": {h.cfg.LinuxDOClientSecret},
	}
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, "https://connect.linux.do/oauth2/token", strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")

	resp, err := h.httpClient.Do(req)
	if err != nil {
		return "", "", "", err
	}
	defer resp.Body.Close()

	var tok struct {
		AccessToken string `json:"access_token"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&tok); err != nil || tok.AccessToken == "" {
		return "", "", "", fmt.Errorf("failed to obtain linuxdo access token")
	}

	uReq, _ := http.NewRequestWithContext(ctx, http.MethodGet, "https://connect.linux.do/api/user", nil)
	uReq.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	uReq.Header.Set("Accept", "application/json")

	uResp, err := h.httpClient.Do(uReq)
	if err != nil {
		return "", "", "", err
	}
	defer uResp.Body.Close()

	var user struct {
		ID       int64  `json:"id"`
		Username string `json:"username"`
		Email    string `json:"email"`
	}
	if err := json.NewDecoder(io.LimitReader(uResp.Body, 1<<20)).Decode(&user); err != nil || user.ID == 0 {
		return "", "", "", fmt.Errorf("failed to decode linuxdo user")
	}
	return strconv.FormatInt(user.ID, 10), user.Username, user.Email, nil
}

func randomHex(nBytes int) (string, error) {
	b := make([]byte, nBytes)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}
