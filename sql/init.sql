-- ============================================================
-- TempMail 临时邮箱平台 - 数据库初始化 (v6)
-- 针对高并发与安全优化：UUID主键、Trigram搜索索引、规范约束
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- ============================================================
-- 1. 账号表 (accounts)
-- ============================================================
CREATE TABLE accounts (
    id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username                 VARCHAR(64)  NOT NULL UNIQUE,
    email                    VARCHAR(255) NOT NULL DEFAULT '',
    api_key                  VARCHAR(64)  NOT NULL UNIQUE,
    github_id                VARCHAR(128),
    linuxdo_id               VARCHAR(128),
    is_admin                 BOOLEAN      NOT NULL DEFAULT FALSE,
    is_active                BOOLEAN      NOT NULL DEFAULT TRUE,
    is_system                BOOLEAN      NOT NULL DEFAULT FALSE,
    permanent_mailbox_quota  INT          NOT NULL DEFAULT 5,
    created_at               TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_accounts_username_trgm ON accounts USING gin (username gin_trgm_ops);
CREATE UNIQUE INDEX idx_accounts_github_id ON accounts (github_id) WHERE github_id IS NOT NULL AND github_id <> '';
CREATE UNIQUE INDEX idx_accounts_linuxdo_id ON accounts (linuxdo_id) WHERE linuxdo_id IS NOT NULL AND linuxdo_id <> '';

-- ============================================================
-- 2. 域名池表 (domains)
-- ============================================================
CREATE TABLE domains (
    id                SERIAL PRIMARY KEY,
    domain            VARCHAR(255) NOT NULL UNIQUE,
    is_active         BOOLEAN      NOT NULL DEFAULT TRUE,
    status            VARCHAR(16)  NOT NULL DEFAULT 'active',  -- active / pending / disabled
    disabled_by_admin BOOLEAN      NOT NULL DEFAULT FALSE,
    admin_only        BOOLEAN      NOT NULL DEFAULT FALSE,
    submitted_by      UUID         REFERENCES accounts(id) ON DELETE SET NULL,
    supports_single   BOOLEAN      NOT NULL DEFAULT FALSE,
    supports_wildcard BOOLEAN      NOT NULL DEFAULT FALSE,
    mx_checked_at     TIMESTAMPTZ,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_domains_active ON domains (is_active) WHERE is_active = TRUE;
CREATE INDEX idx_domains_status ON domains (status) WHERE status = 'pending';

-- ============================================================
-- 3. 邮箱表 (mailboxes)
-- ============================================================
CREATE TABLE mailboxes (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id   UUID         NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    address      VARCHAR(128) NOT NULL,
    domain_id    INT          NOT NULL REFERENCES domains(id),
    full_address VARCHAR(320) NOT NULL,
    is_catchall          BOOLEAN      NOT NULL DEFAULT FALSE,
    is_permanent         BOOLEAN      NOT NULL DEFAULT FALSE,
    received_email_count BIGINT       NOT NULL DEFAULT 0,
    created_at           TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    expires_at   TIMESTAMPTZ           DEFAULT NOW() + INTERVAL '30 minutes'
);

CREATE UNIQUE INDEX idx_mailboxes_full_address ON mailboxes (full_address);
CREATE INDEX idx_mailboxes_account_id ON mailboxes (account_id);
CREATE INDEX idx_mailboxes_account_perm_created ON mailboxes (account_id, is_permanent DESC, created_at DESC);
CREATE INDEX idx_mailboxes_expires_at ON mailboxes (expires_at);
CREATE INDEX idx_mailboxes_full_address_trgm ON mailboxes USING gin (full_address gin_trgm_ops);

-- ============================================================
-- 4. 邮件表 (emails)
-- ============================================================
CREATE TABLE emails (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mailbox_id        UUID         NOT NULL REFERENCES mailboxes(id) ON DELETE CASCADE,
    sender            VARCHAR(320) NOT NULL DEFAULT '',
    subject           VARCHAR(998) NOT NULL DEFAULT '',
    body_text         TEXT         NOT NULL DEFAULT '',
    body_html         TEXT         NOT NULL DEFAULT '',
    raw_message       TEXT         NOT NULL DEFAULT '',
    verification_code VARCHAR(16)  NOT NULL DEFAULT '',
    size_bytes        INT          NOT NULL DEFAULT 0,
    received_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_emails_mailbox_received ON emails (mailbox_id, received_at DESC);
CREATE INDEX idx_emails_sender_trgm ON emails USING gin (sender gin_trgm_ops);
CREATE INDEX idx_emails_subject_trgm ON emails USING gin (subject gin_trgm_ops);

-- ============================================================
-- 5. 初始管理员与系统账号
-- ============================================================
INSERT INTO accounts (username, api_key, is_admin)
VALUES ('admin', 'tm_admin_' || encode(gen_random_bytes(24), 'hex'), TRUE)
ON CONFLICT (username) DO NOTHING;

INSERT INTO accounts (username, api_key, is_admin, is_active, is_system)
VALUES ('_catchall', 'tm_sys_' || encode(gen_random_bytes(24), 'hex'), FALSE, FALSE, TRUE)
ON CONFLICT (username) DO NOTHING;

-- ============================================================
-- 6. 应用设置表 (app_settings)
-- ============================================================
CREATE TABLE IF NOT EXISTS app_settings (
    key        VARCHAR(64) PRIMARY KEY,
    value      TEXT        NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO app_settings (key, value) VALUES ('registration_open', 'true') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('site_title', 'TempMail') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('site_logo', 'TM') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('site_logo_url', '') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('site_subtitle', '临时邮箱服务 · 安全隔离 · 按需分配') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('smtp_server_ip', '') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('smtp_hostname', '') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('default_domain', '') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('mailbox_ttl_minutes', '30') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('mailbox_renew_minutes', '30') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('mailbox_max_ttl_minutes', '1440') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('max_mailboxes_per_user', '100') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('announcement', '') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('rate_limit_enabled', 'true') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('apikey_login_enabled', 'true') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('oauth_github_enabled', 'false') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('oauth_linuxdo_enabled', 'false') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('ui_theme_preset', 'vercel-black') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('ui_glass_enabled', 'true') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('ui_glass_blur', '8') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('ui_glass_light_opacity', '0.18') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('ui_glass_dark_opacity', '0.20') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('ui_glass_saturation', '100') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('ui_wallpaper_enabled', 'false') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('ui_wallpaper_url', '') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('ui_wallpaper_brightness', '75') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('ui_wallpaper_blur', '5') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('total_emails_received', '0') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('unknown_recipient_policy', 'claimable') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('catchall_admin_account_id', '') ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('reserved_mailbox_addresses', $$admin
administrator
root
system
support
noreply
no-reply
no_reply
notification
notifications
notify
alerts
mailer-daemon
postmaster
hostmaster
webmaster
security
abuse
daemon$$) ON CONFLICT DO NOTHING;
INSERT INTO app_settings (key, value) VALUES ('subdomain_wordlist', $$access
account
accounts
admin
admin-center
admin-portal
analytics
api
api-gateway
app
apps
archive
archives
assets
audit
auth
auth-center
auth-gateway
autoconfig
autodiscover
backend
backup
billing
billing-center
billing-ops
biz
blog
board
bridge
calendar
campus
care
careers
case
cdn
center
central
chat
client
client-center
client-portal
cloud
cloud-core
cloud-hub
code
community
compliance
conference
connect
console
content
control
core
crm
customer
customer-center
dashboard
data
data-core
datahub
delivery
demo
deploy
desk
dev
digital
direct
dispatch
docs
domain
domains
download
downloads
edge
education
email
eng
enterprise
events
exchange
extranet
feedback
file
files
finance
finance-center
forums
gateway
global
group
groups
guide
help
help-center
helpdesk
hub
id
identity
images
imap
index
infra
internal
intranet
jobs
kb
knowledge
library
link
links
live
login
mail
mail-center
mail-gateway
mail-hub
mailbox
manage
manager
member
member-center
member-portal
members
message
messaging
mobile
monitor
monitoring
mx
network
news
newsletter
noc
notice
notify
office
ops
ops-center
ops-hub
panel
partner
partner-center
partner-portal
pay
pay-center
payment
payments
people
platform
portal
preview
private
project
project-center
projects
proxy
qa
register
registry
relay
remote
report
reports
research
sandbox
search
secure
security
service
service-center
service-desk
service-hub
services
share
site
sites
smtp
source
staff
staff-center
stage
staging
start
static
status
storage
store
support
support-center
support-desk
support-hub
sync
sys
system
team
team-center
team-hub
teams
test
testing
ticket
tickets
tools
tracking
training
update
upload
user
user-center
users
vault
verify
web
webmail
wiki
work
workbench
workcenter
workflow
workspace
zone$$) ON CONFLICT DO NOTHING;
