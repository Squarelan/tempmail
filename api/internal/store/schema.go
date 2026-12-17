package store

import (
	"context"
	"fmt"
)

// EnsureSchema 在 API 启动时幂等补齐 v6 增量列、索引与默认设置，确保旧库平滑升级
func (s *Store) EnsureSchema(ctx context.Context) error {
	stmts := []string{
		`ALTER TABLE accounts ADD COLUMN IF NOT EXISTS email VARCHAR(255) NOT NULL DEFAULT ''`,
		`ALTER TABLE accounts ADD COLUMN IF NOT EXISTS github_id VARCHAR(128)`,
		`ALTER TABLE accounts ADD COLUMN IF NOT EXISTS linuxdo_id VARCHAR(128)`,
		`CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_github_id ON accounts (github_id) WHERE github_id IS NOT NULL AND github_id <> ''`,
		`CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_linuxdo_id ON accounts (linuxdo_id) WHERE linuxdo_id IS NOT NULL AND linuxdo_id <> ''`,
		`ALTER TABLE domains ADD COLUMN IF NOT EXISTS disabled_by_admin BOOLEAN NOT NULL DEFAULT FALSE`,
		`ALTER TABLE domains ADD COLUMN IF NOT EXISTS admin_only BOOLEAN NOT NULL DEFAULT FALSE`,
		`ALTER TABLE domains ADD COLUMN IF NOT EXISTS submitted_by UUID REFERENCES accounts(id) ON DELETE SET NULL`,
		`ALTER TABLE domains ADD COLUMN IF NOT EXISTS supports_single BOOLEAN NOT NULL DEFAULT FALSE`,
		`ALTER TABLE domains ADD COLUMN IF NOT EXISTS supports_wildcard BOOLEAN NOT NULL DEFAULT FALSE`,
		`ALTER TABLE mailboxes ADD COLUMN IF NOT EXISTS received_email_count BIGINT NOT NULL DEFAULT 0`,
		`ALTER TABLE emails ADD COLUMN IF NOT EXISTS verification_code VARCHAR(16) NOT NULL DEFAULT ''`,
		`INSERT INTO app_settings (key, value) VALUES ('site_logo_url', '') ON CONFLICT DO NOTHING`,
		`INSERT INTO app_settings (key, value) VALUES ('mailbox_renew_minutes', '30') ON CONFLICT DO NOTHING`,
		`INSERT INTO app_settings (key, value) VALUES ('mailbox_max_ttl_minutes', '1440') ON CONFLICT DO NOTHING`,
		`INSERT INTO app_settings (key, value) VALUES ('apikey_login_enabled', 'true') ON CONFLICT DO NOTHING`,
		`INSERT INTO app_settings (key, value) VALUES ('oauth_github_enabled', 'false') ON CONFLICT DO NOTHING`,
		`INSERT INTO app_settings (key, value) VALUES ('oauth_linuxdo_enabled', 'false') ON CONFLICT DO NOTHING`,
		`INSERT INTO app_settings (key, value) VALUES ('ui_theme_preset', 'vercel-black') ON CONFLICT DO NOTHING`,
		`INSERT INTO app_settings (key, value) VALUES ('ui_glass_enabled', 'true') ON CONFLICT DO NOTHING`,
		`INSERT INTO app_settings (key, value) VALUES ('ui_glass_blur', '8') ON CONFLICT DO NOTHING`,
		`INSERT INTO app_settings (key, value) VALUES ('ui_glass_light_opacity', '0.18') ON CONFLICT DO NOTHING`,
		`INSERT INTO app_settings (key, value) VALUES ('ui_glass_dark_opacity', '0.20') ON CONFLICT DO NOTHING`,
		`INSERT INTO app_settings (key, value) VALUES ('ui_glass_saturation', '100') ON CONFLICT DO NOTHING`,
		`INSERT INTO app_settings (key, value) VALUES ('ui_wallpaper_enabled', 'false') ON CONFLICT DO NOTHING`,
		`INSERT INTO app_settings (key, value) VALUES ('ui_wallpaper_url', '') ON CONFLICT DO NOTHING`,
		`INSERT INTO app_settings (key, value) VALUES ('ui_wallpaper_brightness', '75') ON CONFLICT DO NOTHING`,
		`INSERT INTO app_settings (key, value) VALUES ('ui_wallpaper_blur', '5') ON CONFLICT DO NOTHING`,
		`INSERT INTO app_settings (key, value) VALUES ('total_emails_received', '0') ON CONFLICT DO NOTHING`,
	}

	for _, sql := range stmts {
		if _, err := s.pool.Exec(ctx, sql); err != nil {
			return fmt.Errorf("ensure schema failed on %q: %w", sql, err)
		}
	}
	return nil
}
