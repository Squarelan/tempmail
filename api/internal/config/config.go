package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
)

type Config struct {
	Port                 string
	DBDSN                string
	RedisAddr            string
	RedisPassword        string
	RateLimit            int
	RateWindow           int // seconds
	PublicRegisterLimit  int
	PublicRegisterWindow int // seconds
	PublicStatsLimit     int
	PublicStatsWindow    int // seconds
	SMTPServerIP         string
	SMTPHostname         string
	InternalAPISecret    string
	CORSAllowOrigins     []string
	AllowQueryAPIKey     bool
	TrustedProxies       []string
	TrustedPlatform      string
	PublicBaseURL        string
	GitHubClientID       string
	GitHubClientSecret   string
	GitHubRedirectURI    string
	LinuxDOClientID      string
	LinuxDOClientSecret  string
	LinuxDORedirectURI   string
	AdminKeyFile         string
	MaxDeliverBodyBytes  int64
}

func (c *Config) GitHubOAuthConfigured() bool {
	return c.GitHubClientID != "" && c.GitHubClientSecret != ""
}

func (c *Config) LinuxDOOAuthConfigured() bool {
	return c.LinuxDOClientID != "" && c.LinuxDOClientSecret != ""
}

func Load() (*Config, error) {
	cfg := &Config{
		Port:                 getEnv("PORT", "8080"),
		DBDSN:                strings.TrimSpace(os.Getenv("DB_DSN")),
		RedisAddr:            getEnv("REDIS_ADDR", "redis:6379"),
		RedisPassword:        os.Getenv("REDIS_PASSWORD"),
		RateLimit:            getEnvInt("RATE_LIMIT", 500),
		RateWindow:           getEnvInt("RATE_WINDOW", 60),
		PublicRegisterLimit:  getEnvInt("PUBLIC_REGISTER_LIMIT", 5),
		PublicRegisterWindow: getEnvInt("PUBLIC_REGISTER_WINDOW", 3600),
		PublicStatsLimit:     getEnvInt("PUBLIC_STATS_LIMIT", 120),
		PublicStatsWindow:    getEnvInt("PUBLIC_STATS_WINDOW", 60),
		SMTPServerIP:         strings.TrimSpace(os.Getenv("SMTP_SERVER_IP")),
		SMTPHostname:         strings.TrimSpace(os.Getenv("SMTP_HOSTNAME")),
		InternalAPISecret:    strings.TrimSpace(os.Getenv("INTERNAL_API_SECRET")),
		CORSAllowOrigins:     parseCSV(os.Getenv("CORS_ALLOW_ORIGINS")),
		AllowQueryAPIKey:     getEnvBool("ALLOW_QUERY_API_KEY", false),
		TrustedProxies:       parseCSV(getEnv("TRUSTED_PROXIES", "172.16.0.0/12,10.0.0.0/8,127.0.0.1")),
		TrustedPlatform:      strings.ToLower(strings.TrimSpace(os.Getenv("TRUSTED_PLATFORM"))),
		PublicBaseURL:        strings.TrimRight(strings.TrimSpace(os.Getenv("PUBLIC_BASE_URL")), "/"),
		GitHubClientID:       strings.TrimSpace(os.Getenv("GITHUB_CLIENT_ID")),
		GitHubClientSecret:   strings.TrimSpace(os.Getenv("GITHUB_CLIENT_SECRET")),
		GitHubRedirectURI:    strings.TrimSpace(os.Getenv("GITHUB_REDIRECT_URI")),
		LinuxDOClientID:      strings.TrimSpace(os.Getenv("LINUXDO_CLIENT_ID")),
		LinuxDOClientSecret:  strings.TrimSpace(os.Getenv("LINUXDO_CLIENT_SECRET")),
		LinuxDORedirectURI:   strings.TrimSpace(os.Getenv("LINUXDO_REDIRECT_URI")),
		AdminKeyFile:         getEnv("ADMIN_KEY_FILE", "/data/admin.key"),
		MaxDeliverBodyBytes:  int64(getEnvInt("MAX_DELIVER_BODY_MB", 25)) * 1024 * 1024,
	}

	if cfg.DBDSN == "" {
		return nil, fmt.Errorf("DB_DSN is required")
	}
	if cfg.InternalAPISecret == "" {
		return nil, fmt.Errorf("INTERNAL_API_SECRET is required")
	}
	return cfg, nil
}

func getEnv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}
	v, err := strconv.Atoi(raw)
	if err != nil || v <= 0 {
		return fallback
	}
	return v
}

func getEnvBool(key string, fallback bool) bool {
	raw := strings.ToLower(strings.TrimSpace(os.Getenv(key)))
	switch raw {
	case "1", "true", "yes", "on":
		return true
	case "0", "false", "no", "off":
		return false
	default:
		return fallback
	}
}

func parseCSV(raw string) []string {
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if trimmed := strings.TrimSpace(p); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}
