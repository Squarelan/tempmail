import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, Globe, Plus, Search, Sparkles } from 'lucide-react';
import { api } from '../lib/api';
import { formatRelativeTime, getWildcardBaseDomain, isWildcardDomain } from '../lib/utils';
import { useAuth } from '../context/AuthContext';
import { SubmitDomainModal } from '../components/SubmitDomainModal';
import { CopyButton } from '../components/ui/CopyButton';

export function DomainsPage() {
  const { publicSettings } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [submitOpen, setSubmitOpen] = useState(false);

  const domainsQuery = useQuery({
    queryKey: ['domains'],
    queryFn: api.domains,
    refetchInterval: 15_000,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (domainsQuery.data ?? []).filter((d) => !q || d.domain.toLowerCase().includes(q));
  }, [domainsQuery.data, search]);

  const activeExact = filtered.filter((d) => d.is_active && !isWildcardDomain(d.domain));
  const activeWildcard = filtered.filter((d) => d.is_active && isWildcardDomain(d.domain));
  const pendingDomains = filtered.filter((d) => d.status === 'pending');

  const mxTarget = publicSettings.smtp_hostname || '<请配置 SMTP_HOSTNAME>';
  const spfRecord = `v=spf1 ip4:${publicSettings.smtp_server_ip || '<服务器公网IP>'} ~all`;

  return (
    <div className="h-full overflow-y-auto p-5 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* 页头 */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">域名池与 DNS 接入</h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              查看可用收件域名，或自助接入自有根域 / 子域 / 通配规则（*.example.com）
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSubmitOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm shadow-indigo-600/20 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>提交域名自动验证</span>
          </button>
        </div>

        {/* DNS 配置速查卡 */}
        <div className="rounded-2xl ds-card p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Sparkles className="h-4 w-4 text-indigo-500" />
            <span>DNS 快速配置参数</span>
          </div>
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400">MX 指向主机（优先级 10）</div>
                <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                  {mxTarget}
                </div>
              </div>
              {publicSettings.smtp_hostname && <CopyButton text={publicSettings.smtp_hostname} size="xs" />}
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400">TXT (SPF 记录，可选)</div>
                <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate mt-0.5">
                  {spfRecord}
                </div>
              </div>
              {publicSettings.smtp_server_ip && <CopyButton text={spfRecord} size="xs" />}
            </div>
          </div>
        </div>

        {/* 搜索 */}
        <div className="relative max-w-sm">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索域名..."
            className="w-full pl-9 pr-3 py-2 rounded-xl text-sm ds-card focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
          />
        </div>

        {/* 待验证队列 */}
        {pendingDomains.length > 0 && (
          <div className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 animate-pulse" />
              <span>等待 MX 自动验证 ({pendingDomains.length})</span>
            </h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {pendingDomains.map((d) => (
                <div
                  key={d.id}
                  className="p-4 rounded-2xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20 space-y-1.5"
                >
                  <div className="font-mono text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {d.domain}
                  </div>
                  <div className="text-[11px] text-amber-700 dark:text-amber-300">
                    后台每 30 秒检测 · 上次检测：{d.mx_checked_at ? formatRelativeTime(d.mx_checked_at) : '即将开始'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 精确域名 */}
        <div className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            精确域名 ({activeExact.length})
          </h2>
          {activeExact.length === 0 ? (
            <div className="p-6 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400">
              暂无激活中的精确域名
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {activeExact.map((d) => (
                <div
                  key={d.id}
                  className="p-4 rounded-2xl ds-card flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                      <span className="font-mono text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {d.domain}
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-400 truncate">
                      示例：user@{d.domain}
                    </div>
                  </div>
                  <CopyButton text={d.domain} size="xs" />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 通配子域规则 */}
        <div className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            通配子域规则 ({activeWildcard.length})
          </h2>
          {activeWildcard.length === 0 ? (
            <div className="p-6 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400">
              暂无通配子域规则
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {activeWildcard.map((d) => {
                const base = getWildcardBaseDomain(d.domain);
                return (
                  <div
                    key={d.id}
                    className="p-4 rounded-2xl ds-card space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Globe className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                        <span className="font-mono text-sm font-semibold text-indigo-700 dark:text-indigo-300 truncate">
                          {d.domain}
                        </span>
                      </div>
                      <CopyButton text={d.domain} size="xs" />
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      支持：user@任意子域.{base}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <SubmitDomainModal
        open={submitOpen}
        onClose={() => setSubmitOpen(false)}
        onSuccess={() => qc.invalidateQueries({ queryKey: ['domains'] })}
      />
    </div>
  );
}
