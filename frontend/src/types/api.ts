export interface PublicSettings {
  registration_open: boolean;
  site_title: string;
  site_logo: string;
  site_logo_url: string;
  site_subtitle: string;
  default_domain: string;
  smtp_server_ip: string;
  smtp_hostname: string;
  announcement: string;
  mailbox_renew_minutes: number;
  mailbox_max_ttl_minutes: number;
  apikey_login_enabled: boolean;
  oauth_github_enabled: boolean;
  oauth_linuxdo_enabled: boolean;
  ui_theme_preset?: string;
  ui_glass_enabled?: boolean;
  ui_glass_blur?: string;
  ui_glass_light_opacity?: string;
  ui_glass_dark_opacity?: string;
  ui_glass_saturation?: string;
  ui_wallpaper_enabled?: boolean;
  ui_wallpaper_url?: string;
  ui_wallpaper_brightness?: string;
  ui_wallpaper_blur?: string;
}

export interface MeAccount {
  id: string;
  username: string;
  email?: string;
  is_admin: boolean;
  is_system: boolean;
  permanent_mailbox_quota: number;
  permanent_mailbox_count: number;
  mailbox_count: number;
  max_mailboxes_per_user: number;
  created_at: string;
}

export interface Account {
  id: string;
  username: string;
  email?: string;
  api_key: string;
  github_id?: string | null;
  linuxdo_id?: string | null;
  is_admin: boolean;
  is_active: boolean;
  is_system: boolean;
  permanent_mailbox_quota: number;
  created_at: string;
  updated_at: string;
}

export interface Domain {
  id: number;
  domain: string;
  is_active: boolean;
  status: 'active' | 'pending' | 'disabled' | string;
  disabled_by_admin?: boolean;
  admin_only?: boolean;
  submitted_by?: string | null;
  supports_single?: boolean;
  supports_wildcard?: boolean;
  created_at: string;
  mx_checked_at?: string | null;
}

export interface DNSRecord {
  type: string;
  host: string;
  value: string;
  priority?: number;
  description?: string;
}

export interface Stats {
  total_mailboxes: number;
  active_mailboxes: number;
  total_emails: number;
  total_emails_received?: number;
  active_domains: number;
  pending_domains: number;
  total_accounts: number;
}

export interface Mailbox {
  id: string;
  account_id: string;
  address: string;
  domain_id: number;
  full_address: string;
  is_catchall: boolean;
  is_permanent: boolean;
  email_count: number;
  received_email_count?: number;
  created_at: string;
  expires_at?: string | null;
}

export interface CatchallMailboxSummary {
  id: string;
  account_id: string;
  owner_username: string;
  owner_is_admin: boolean;
  owner_is_system: boolean;
  address: string;
  domain_id: number;
  full_address: string;
  is_catchall: boolean;
  email_count: number;
  last_received_at?: string | null;
  created_at: string;
  expires_at?: string | null;
}

export interface EmailSummary {
  id: string;
  sender: string;
  subject: string;
  verification_code?: string;
  size_bytes: number;
  received_at: string;
}

export interface EmailDetail {
  id: string;
  mailbox_id: string;
  sender: string;
  subject: string;
  body_text: string;
  body_html: string;
  raw_message?: string;
  verification_code?: string;
  size_bytes: number;
  received_at: string;
}

export interface PagedResponse<T> {
  data: T[];
  total: number;
  page: number;
  size: number;
}

export interface CreateMailboxPayload {
  address?: string;
  domain?: string;
  permanent?: boolean;
  auto_subdomain?: boolean;
  subdomain_mode?: 'random' | 'wordlist';
}

export interface CreateMailboxResponse {
  mailbox: Mailbox;
  claimed?: boolean;
  auto_subdomain?: boolean;
  subdomain_mode?: string;
  generated_domain?: string;
  message?: string;
}

export interface SubmitDomainResponse {
  domain: Domain;
  status: string;
  server_ip?: string;
  mx_status?: string;
  message?: string;
  dns_required?: DNSRecord[];
  dns_records?: DNSRecord[];
  instructions?: string;
}

export type ThemeMode = 'system' | 'light' | 'dark';

export type NavPage =
  | 'workspace'
  | 'domains'
  | 'api-docs'
  | 'admin-overview'
  | 'admin-accounts'
  | 'admin-catchall'
  | 'admin-domains'
  | 'admin-settings';
