import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Globe, Inbox, Mail, Palette, Save, Shield } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

type SettingTab = 'brand' | 'mailbox' | 'mailserver' | 'catchall' | 'security';

export function AdminSettingsPage() {
  const { refreshPublicSettings } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();

  const [tab, setTab] = useState<SettingTab>('brand');
  const [form, setForm] = useState<Record<string, string>>({});

  const settingsQuery = useQuery({
    queryKey: ['admin-settings'],
    queryFn: api.admin.getSettings,
  });

  const domainsQuery = useQuery({
    queryKey: ['domains'],
    queryFn: api.domains,
  });

  const adminsQuery = useQuery({
    queryKey: ['admin-accounts-only'],
    queryFn: () => api.admin.listAccounts({ page: 1, size: 100, role: 'admin' }),
  });

  useEffect(() => {
    if (settingsQuery.data) {
      setForm(settingsQuery.data);
    }
  }, [settingsQuery.data]);

  const saveMut = useMutation({
    mutationFn: (payload: Record<string, string>) => api.admin.saveSettings(payload),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['admin-settings'] }),
        refreshPublicSettings(),
      ]);
      toast('设置已保存并实时生效', 'success');
    },
    onError: (err) => toast(err instanceof Error ? err.message : '保存失败', 'error'),
  });

  const updateField = (key: string, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const saveKeys = (keys: string[]) => {
    const payload: Record<string, string> = {};
    keys.forEach((k) => {
      payload[k] = form[k] ?? '';
    });
    saveMut.mutate(payload);
  };

  const activeDomains = (domainsQuery.data ?? []).filter((d) => d.is_active && !d.domain.startsWith('*.'));
  const adminAccounts = (adminsQuery.data?.data ?? []).filter((a) => a.is_admin && a.is_active && !a.is_system);

  const tabs: { id: SettingTab; label: string; icon: React.ReactNode }[] = [
    { id: 'brand', label: '站点品牌', icon: <Palette className="h-4 w-4" /> },
    { id: 'mailbox', label: '邮箱与配额', icon: <Mail className="h-4 w-4" /> },
    { id: 'mailserver', label: 'SMTP 与词库', icon: <Globe className="h-4 w-4" /> },
    { id: 'catchall', label: 'Catch-all', icon: <Inbox className="h-4 w-4" /> },
    { id: 'security', label: '安全与开关', icon: <Shield className="h-4 w-4" /> },
  ];

  const wordlistCount = (form.subdomain_wordlist || '')
    .split(/[\s,;]+/)
    .map((x) => x.trim())
    .filter(Boolean).length;

  return (
    <div className="h-full overflow-y-auto p-5 sm:p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">系统设置</h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            所有配置项均已完整接入后端实时生效（包括每账户邮箱上限、默认域名、限速开关与通配词库）
          </p>
        </div>

        {/* 分组标签 */}
        <div className="flex flex-wrap gap-1.5 p-1 rounded-2xl ds-card">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer transition-all ${
                tab === t.id
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        <div className="rounded-2xl ds-card p-6">
          {settingsQuery.isLoading ? (
            <div className="py-10 text-center text-xs text-slate-400">加载系统设置中...</div>
          ) : tab === 'brand' ? (
            <div className="space-y-4">
              <FieldInput label="站点名称" value={form.site_title || ''} onChange={(v) => updateField('site_title', v)} placeholder="TempMail" />
              <div className="grid sm:grid-cols-2 gap-4">
                <FieldInput label="站点文字徽标（1-2 字符）" value={form.site_logo || ''} onChange={(v) => updateField('site_logo', v)} placeholder="TM" />
                <FieldInput
                  label="自定义 Logo 图片 URL（可选）"
                  value={form.site_logo_url || ''}
                  onChange={(v) => updateField('site_logo_url', v)}
                  placeholder="https://example.com/logo.png"
                  hint="填写后优先显示图片 Logo"
                />
              </div>
              <FieldInput label="站点副标题" value={form.site_subtitle || ''} onChange={(v) => updateField('site_subtitle', v)} placeholder="临时邮箱服务 · 安全隔离 · 按需分配" />
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">全局公告（留空不显示）</label>
                <textarea
                  rows={3}
                  value={form.announcement || ''}
                  onChange={(e) => updateField('announcement', e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>
              <SaveBar loading={saveMut.isPending} onSave={() => saveKeys(['site_title', 'site_logo', 'site_logo_url', 'site_subtitle', 'announcement'])} />
            </div>
          ) : tab === 'mailbox' ? (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  默认收件域名（一键创建与弹窗默认优先选中）
                </label>
                <select
                  value={form.default_domain || ''}
                  onChange={(e) => updateField('default_domain', e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                >
                  <option value="">自动随机选择活跃精确域名</option>
                  {activeDomains.map((d) => (
                    <option key={d.id} value={d.domain}>
                      {d.domain}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <FieldInput
                  label="临时邮箱初始有效期（分钟）"
                  type="number"
                  value={form.mailbox_ttl_minutes || '30'}
                  onChange={(v) => updateField('mailbox_ttl_minutes', v)}
                  hint="仅对临时邮箱生效；永久邮箱永不过期"
                />
                <FieldInput
                  label="每账户最大活跃邮箱数上限"
                  type="number"
                  value={form.max_mailboxes_per_user || '100'}
                  onChange={(v) => updateField('max_mailboxes_per_user', v)}
                  hint="后端事务级强制校验，管理员不受限制"
                />
                <FieldInput
                  label="单次一键续期时长（分钟）"
                  type="number"
                  value={form.mailbox_renew_minutes || '30'}
                  onChange={(v) => updateField('mailbox_renew_minutes', v)}
                  hint="点击续期按钮每次延长的分钟数"
                />
                <FieldInput
                  label="单个临时邮箱最长存活上限（分钟）"
                  type="number"
                  value={form.mailbox_max_ttl_minutes || '1440'}
                  onChange={(v) => updateField('mailbox_max_ttl_minutes', v)}
                  hint="默认 1440 分钟（24 小时），防止无限续期"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  普通用户保留前缀（仅管理员可创建，每行一个）
                </label>
                <textarea
                  rows={6}
                  value={form.reserved_mailbox_addresses || ''}
                  onChange={(e) => updateField('reserved_mailbox_addresses', e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>
              <SaveBar
                loading={saveMut.isPending}
                onSave={() =>
                  saveKeys([
                    'default_domain',
                    'mailbox_ttl_minutes',
                    'mailbox_renew_minutes',
                    'mailbox_max_ttl_minutes',
                    'max_mailboxes_per_user',
                    'reserved_mailbox_addresses',
                  ])
                }
              />
            </div>
          ) : tab === 'mailserver' ? (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <FieldInput
                  label="SMTP 服务器公网 IP"
                  value={form.smtp_server_ip || ''}
                  onChange={(v) => updateField('smtp_server_ip', v)}
                  placeholder="1.2.3.4"
                  hint="用于 MX IP 校验与 SPF 记录生成（留空回退环境变量）"
                />
                <FieldInput
                  label="邮件服务器主机名 (SMTP Hostname)"
                  value={form.smtp_hostname || ''}
                  onChange={(v) => updateField('smtp_hostname', v)}
                  placeholder="mail.yourdomain.com"
                  hint="设置后用户域名只需配置单条 MX 记录指向此主机名"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    通配子域词库（wordlist 模式，每行一个标签）
                  </label>
                  <span className="text-[11px] text-slate-400">当前 {wordlistCount} 个词条</span>
                </div>
                <textarea
                  rows={10}
                  value={form.subdomain_wordlist || ''}
                  onChange={(e) => updateField('subdomain_wordlist', e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>
              <SaveBar loading={saveMut.isPending} onSave={() => saveKeys(['smtp_server_ip', 'smtp_hostname', 'subdomain_wordlist'])} />
            </div>
          ) : tab === 'catchall' ? (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-3">
                {[
                  {
                    value: 'claimable',
                    title: '弱所有权（可认领模式）',
                    desc: '未知地址收到的邮件暂存系统 _catchall，用户创建同名邮箱时自动认领历史邮件。',
                  },
                  {
                    value: 'admin_only',
                    title: '管理员专属模式',
                    desc: '未知地址收到的邮件仅归属管理员 Catch-all 收件箱，普通用户不可认领。',
                  },
                ].map((opt) => {
                  const selected = (form.unknown_recipient_policy || 'claimable') === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => updateField('unknown_recipient_policy', opt.value)}
                      className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                        selected
                          ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30 ring-1 ring-indigo-500'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">{opt.title}</div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  指定 Catch-all 接收管理员（仅 admin_only 模式生效）
                </label>
                <select
                  value={form.catchall_admin_account_id || ''}
                  onChange={(e) => updateField('catchall_admin_account_id', e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                >
                  <option value="">自动选择最早创建的活跃管理员</option>
                  {adminAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.username}
                    </option>
                  ))}
                </select>
              </div>
              <SaveBar loading={saveMut.isPending} onSave={() => saveKeys(['unknown_recipient_policy', 'catchall_admin_account_id'])} />
            </div>
          ) : (
            <div className="space-y-4">
              <ToggleRow
                title="开放公开自助注册"
                desc="开启后未登录用户可在登录页自行注册账号（后端受按 IP 原子限速保护）"
                checked={form.registration_open === 'true'}
                onChange={(v) => updateField('registration_open', v ? 'true' : 'false')}
              />
              <ToggleRow
                title="启用 API Key 登录"
                desc="允许用户使用独立 API Key 登录工作台"
                checked={form.apikey_login_enabled !== 'false'}
                onChange={(v) => updateField('apikey_login_enabled', v ? 'true' : 'false')}
              />
              <ToggleRow
                title="启用 GitHub OAuth 登录"
                desc={
                  form._github_oauth_configured === 'true'
                    ? '已检测到 GITHUB_CLIENT_ID/SECRET 环境变量，开启即可在登录页显示'
                    : '未在 .env 配置 GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET，配置后生效'
                }
                checked={form.oauth_github_enabled === 'true'}
                onChange={(v) => updateField('oauth_github_enabled', v ? 'true' : 'false')}
              />
              <ToggleRow
                title="启用 Linux DO Connect OAuth 登录"
                desc={
                  form._linuxdo_oauth_configured === 'true'
                    ? '已检测到 LINUXDO_CLIENT_ID/SECRET 环境变量，开启即可在登录页显示'
                    : '未在 .env 配置 LINUXDO_CLIENT_ID / LINUXDO_CLIENT_SECRET，配置后生效'
                }
                checked={form.oauth_linuxdo_enabled === 'true'}
                onChange={(v) => updateField('oauth_linuxdo_enabled', v ? 'true' : 'false')}
              />
              <ToggleRow
                title="启用已登录 API 速率限制"
                desc="基于 Redis Lua 原子固定窗口按账号 ID 限速，修改后 5 秒内全局生效"
                checked={form.rate_limit_enabled !== 'false'}
                onChange={(v) => updateField('rate_limit_enabled', v ? 'true' : 'false')}
              />
              <SaveBar
                loading={saveMut.isPending}
                onSave={() =>
                  saveKeys([
                    'registration_open',
                    'apikey_login_enabled',
                    'oauth_github_enabled',
                    'oauth_linuxdo_enabled',
                    'rate_limit_enabled',
                  ])
                }
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function FieldInput({
  label,
  value,
  onChange,
  placeholder,
  hint,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  hint?: string;
  type?: string;
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">{label}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
      />
      {hint && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}
    </div>
  );
}

function ToggleRow({
  title,
  desc,
  checked,
  onChange,
}: {
  title: string;
  desc: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 cursor-pointer">
      <div>
        <div className="text-sm font-semibold text-slate-900 dark:text-white">{title}</div>
        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{desc}</div>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-5 w-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 shrink-0"
      />
    </label>
  );
}

function SaveBar({ loading, onSave }: { loading: boolean; onSave: () => void }) {
  return (
    <div className="pt-2 flex justify-end border-t border-slate-100 dark:border-slate-800">
      <button
        type="button"
        disabled={loading}
        onClick={onSave}
        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
      >
        <Save className="h-3.5 w-3.5" />
        <span>{loading ? '保存中...' : '保存本组配置'}</span>
      </button>
    </div>
  );
}
