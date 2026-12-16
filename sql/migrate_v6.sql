-- ============================================================
-- TempMail v6 迁移 — 安全加固、搜索优化、上游特性融合（OAuth / 续期 / 收件计数 / 验证码）
-- 幂等脚本，可安全在 v5 数据库上重复执行
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pg_trgm";

DROP INDEX IF EXISTS idx_accounts_api_key;

-- 1. accounts 表：可选联系邮箱 + GitHub / Linux DO OAuth 绑定
ALTER TABLE accounts
    ADD COLUMN IF NOT EXISTS email VARCHAR(255) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS github_id VARCHAR(128),
    ADD COLUMN IF NOT EXISTS linuxdo_id VARCHAR(128);

CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_github_id
    ON accounts (github_id) WHERE github_id IS NOT NULL AND github_id <> '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_linuxdo_id
    ON accounts (linuxdo_id) WHERE linuxdo_id IS NOT NULL AND linuxdo_id <> '';

-- 2. domains 表：管理员禁用标记、提交人、单域/通配 MX 能力独立标记
ALTER TABLE domains
    ADD COLUMN IF NOT EXISTS disabled_by_admin BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS submitted_by UUID REFERENCES accounts(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS supports_single BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS supports_wildcard BOOLEAN NOT NULL DEFAULT FALSE;

-- 3. mailboxes 表：累计收件计数
ALTER TABLE mailboxes
    ADD COLUMN IF NOT EXISTS received_email_count BIGINT NOT NULL DEFAULT 0;

-- 4. emails 表：自动提取验证码字段
ALTER TABLE emails
    ADD COLUMN IF NOT EXISTS verification_code VARCHAR(16) NOT NULL DEFAULT '';

-- 5. 索引优化
CREATE INDEX IF NOT EXISTS idx_mailboxes_full_address_trgm
    ON mailboxes USING gin (full_address gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_emails_sender_trgm
    ON emails USING gin (sender gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_emails_subject_trgm
    ON emails USING gin (subject gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_accounts_username_trgm
    ON accounts USING gin (username gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_mailboxes_account_perm_created
    ON mailboxes (account_id, is_permanent DESC, created_at DESC);

-- 6. 新增系统设置项（续期、自定义 Logo URL、登录方式与 OAuth 开关、累计收件数）
INSERT INTO app_settings (key, value) VALUES ('site_logo_url', '') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('mailbox_renew_minutes', '30') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('mailbox_max_ttl_minutes', '1440') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('apikey_login_enabled', 'true') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('oauth_github_enabled', 'false') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('oauth_linuxdo_enabled', 'false') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value)
SELECT 'total_emails_received', COUNT(*)::TEXT FROM emails
ON CONFLICT DO NOTHING;
