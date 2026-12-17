import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  Globe,
  Lock,
  Plus,
  Power,
  Search,
  ShieldAlert,
  Trash2,
  Unlock,
  Zap,
} from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import { formatRelativeTime, isWildcardDomain } from '../../lib/utils';
import { useToast } from '../../context/ToastContext';
import { Modal } from '../../components/ui/Modal';
import type { Domain } from '../../types/api';

type VisibilityFilter = 'all' | 'public' | 'admin_only';

export function AdminDomainsPage() {
  const { toast } = useToast();
  const qc = useQueryClient();

  const [addOpen, setAddOpen] = useState(false);
  const [domainInput, setDomainInput] = useState('');
  const [verifyMxFirst, setVerifyMxFirst] = useState(false);

  const [search, setSearch] = useState('');
  const [visFilter, setVisFilter] = useState<VisibilityFilter>('all');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const [forceDeleteTarget, setForceDeleteTarget] = useState<{ domain: Domain; reason: string } | null>(null);

  const domainsQuery = useQuery({
    queryKey: ['domains'],
    queryFn: api.domains,
    refetchInterval: 15_000,
  });

  const addMut = useMutation({
    mutationFn: async () => {
      const cleaned = domainInput.trim();
      if (verifyMxFirst) {
        return api.admin.mxImportDomain(cleaned, false);
      }
      return api.admin.addDomain(cleaned);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['domains'] });
      toast(`域名 ${domainInput.trim()} 已添加至域名池`, 'success');
      setAddOpen(false);
      setDomainInput('');
    },
    onError: (err) => {
      toast(err instanceof Error ? err.message : '添加失败', 'error');
    },
  });

  const toggleMut = useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) => api.admin.toggleDomain(id, active),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['domains'] });
      toast('域名状态已更新', 'success');
    },
    onError: (err) => toast(err instanceof Error ? err.message : '切换失败', 'error'),
  });

  const visibilityMut = useMutation({
    mutationFn: ({ id, adminOnly }: { id: number; adminOnly: boolean }) =>
      api.admin.setDomainAdminOnly(id, adminOnly),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['domains'] });
      toast(vars.adminOnly ? '已设为仅管理员可用' : '已对普通用户开放', 'success');
    },
    onError: (err) => toast(err instanceof Error ? err.message : '更新权限失败', 'error'),
  });

  const batchVisibilityMut = useMutation({
    mutationFn: (payload: { ids?: number[]; all?: boolean; admin_only: boolean }) =>
      api.admin.batchSetDomainsAdminOnly(payload),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['domains'] });
      setSelectedIds([]);
      toast(
        res.admin_only
          ? `已将 ${res.affected} 条域名设为仅管理员可用`
          : `已将 ${res.affected} 条域名设为普通用户可用`,
        'success',
      );
    },
    onError: (err) => toast(err instanceof Error ? err.message : '批量更新失败', 'error'),
  });

  const deleteMut = useMutation({
    mutationFn: ({ id, force }: { id: number; force: boolean }) => api.admin.deleteDomain(id, force),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['domains'] });
      setSelectedIds((prev) => prev.filter((x) => x !== vars.id));
      setForceDeleteTarget(null);
      toast('域名已删除', 'success');
    },
    onError: (err, vars) => {
      if (!vars.force && err instanceof ApiError && err.status === 409) {
        const target = (domainsQuery.data ?? []).find((d) => d.id === vars.id);
        if (target) {
          setForceDeleteTarget({ domain: target, reason: err.message });
          return;
        }
      }
      toast(err instanceof Error ? err.message : '删除失败', 'error');
    },
  });

  const domains = domainsQuery.data ?? [];

  const counts = useMemo(() => {
    let adminOnly = 0;
    for (const d of domains) {
      if (d.admin_only) adminOnly += 1;
    }
    return { total: domains.length, publicCount: domains.length - adminOnly, adminOnly };
  }, [domains]);

  const filteredDomains = useMemo(() => {
    const q = search.trim().toLowerCase();
    return domains.filter((d) => {
      if (visFilter === 'public' && d.admin_only) return false;
      if (visFilter === 'admin_only' && !d.admin_only) return false;
      if (q && !d.domain.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [domains, search, visFilter]);

  const filteredIdSet = useMemo(() => new Set(filteredDomains.map((d) => d.id)), [filteredDomains]);
  const selectedInFiltered = useMemo(
    () => selectedIds.filter((id) => filteredIdSet.has(id)),
    [selectedIds, filteredIdSet],
  );
  const allFilteredSelected =
    filteredDomains.length > 0 && selectedInFiltered.length === filteredDomains.length;

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      setSelectedIds((prev) => prev.filter((id) => !filteredIdSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredDomains.map((d) => d.id)])));
    }
  };

  const toggleSelectOne = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="h-full overflow-y-auto p-5 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">域名池运维</h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              设为「仅管理员」的域名对普通用户完全隐藏且 API 禁止创建；管理员与 Postfix 收信不受影响
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={batchVisibilityMut.isPending || domains.length === 0}
              onClick={() => {
                if (window.confirm(`确定将全部 ${domains.length} 条域名规则设为「仅管理员可用」？之后可再单独勾选开放少数域名给普通用户。`)) {
                  batchVisibilityMut.mutate({ all: true, admin_only: true });
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 disabled:opacity-50 cursor-pointer"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>全锁仅管理员</span>
            </button>
            <button
              type="button"
              disabled={batchVisibilityMut.isPending || domains.length === 0}
              onClick={() => {
                if (window.confirm(`确定将全部 ${domains.length} 条域名规则设为「普通用户可用」？`)) {
                  batchVisibilityMut.mutate({ all: true, admin_only: false });
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer"
            >
              <Unlock className="h-3.5 w-3.5" />
              <span>全量公开</span>
            </button>
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>添加域名</span>
            </button>
          </div>
        </div>

        {/* 筛选与批量操作工具栏 */}
        <div className="rounded-2xl ds-card p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索域名关键字..."
                className="pl-8 pr-3 py-1.5 w-52 rounded-xl text-xs bg-white/70 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

            <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200/60 dark:border-slate-700/60 text-xs">
              {(
                [
                  { id: 'all', label: `全部 (${counts.total})` },
                  { id: 'public', label: `公开可用 (${counts.publicCount})` },
                  { id: 'admin_only', label: `仅管理员 (${counts.adminOnly})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setVisFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                    visFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                已选 <strong className="text-slate-900 dark:text-white">{selectedIds.length}</strong> 条
              </span>
              <button
                type="button"
                disabled={batchVisibilityMut.isPending}
                onClick={() => batchVisibilityMut.mutate({ ids: selectedIds, admin_only: true })}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 font-medium cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>设为仅管理员</span>
              </button>
              <button
                type="button"
                disabled={batchVisibilityMut.isPending}
                onClick={() => batchVisibilityMut.mutate({ ids: selectedIds, admin_only: false })}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 font-medium cursor-pointer"
              >
                <Unlock className="h-3.5 w-3.5" />
                <span>设为公开</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-2 py-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                清空选择
              </button>
            </div>
          )}
        </div>

        <div className="rounded-2xl ds-card overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 border-b border-slate-200/80 dark:border-slate-800">
              <tr>
                <th className="pl-4 pr-2 py-3 w-8">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={toggleSelectAllFiltered}
                    aria-label="全选当前列表"
                    className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 cursor-pointer"
                  />
                </th>
                <th className="px-3 py-3 font-semibold">域名规则</th>
                <th className="px-3 py-3 font-semibold">类型</th>
                <th className="px-3 py-3 font-semibold">可见权限</th>
                <th className="px-3 py-3 font-semibold">状态</th>
                <th className="px-3 py-3 font-semibold">最近 MX 检测</th>
                <th className="px-4 py-3 font-semibold text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredDomains.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    {domains.length === 0
                      ? '暂无域名，请先点击右上角「添加域名」'
                      : '当前筛选条件下无匹配域名'}
                  </td>
                </tr>
              ) : (
                filteredDomains.map((d) => {
                  const checked = selectedIds.includes(d.id);
                  return (
                    <tr
                      key={d.id}
                      className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 ${
                        checked ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''
                      }`}
                    >
                      <td className="pl-4 pr-2 py-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelectOne(d.id)}
                          aria-label={`选择 ${d.domain}`}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 cursor-pointer"
                        />
                      </td>
                      <td className="px-3 py-3 font-mono font-semibold text-slate-900 dark:text-white">
                        {d.domain}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                            isWildcardDomain(d.domain)
                              ? 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {isWildcardDomain(d.domain) ? '通配子域' : '精确域名'}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        {d.admin_only ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-medium">
                            <Lock className="h-3 w-3" />
                            仅管理员
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-medium">
                            <Globe className="h-3 w-3" />
                            公开可用
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        {d.status === 'active' || d.is_active ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-medium">
                            <CheckCircle2 className="h-3 w-3" />
                            活跃
                          </span>
                        ) : d.status === 'pending' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-medium">
                            <Clock className="h-3 w-3" />
                            待验证
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-medium">
                            <ShieldAlert className="h-3 w-3" />
                            {d.disabled_by_admin ? '已手动停用' : 'MX 失活停用'}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-slate-500">
                        {d.mx_checked_at ? formatRelativeTime(d.mx_checked_at) : '未检测'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            disabled={visibilityMut.isPending}
                            onClick={() => visibilityMut.mutate({ id: d.id, adminOnly: !d.admin_only })}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg cursor-pointer ${
                              d.admin_only
                                ? 'text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                                : 'text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                            }`}
                          >
                            {d.admin_only ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                            <span>{d.admin_only ? '公开' : '锁管理'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleMut.mutate({ id: d.id, active: !d.is_active })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Power className="h-3.5 w-3.5" />
                            <span>{d.is_active ? '停用' : '启用'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`确定删除域名 ${d.domain}？`)) {
                                deleteMut.mutate({ id: d.id, force: false });
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>删除</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 添加域名弹窗 */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="添加域名到域名池"
        subtitle="支持精确域名（example.com / mail.example.com）或通配规则（*.example.com）"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="px-4 py-2 rounded-xl text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              disabled={addMut.isPending || !domainInput.trim()}
              onClick={() => addMut.mutate()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              <Zap className="h-4 w-4" />
              <span>{addMut.isPending ? '处理中...' : '确认添加'}</span>
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">域名规则</label>
            <input
              type="text"
              value={domainInput}
              onChange={(e) => setDomainInput(e.target.value)}
              placeholder="例如 example.com 或 *.example.com"
              className="w-full px-3.5 py-2 rounded-xl text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              autoFocus
            />
          </div>
          <label className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={verifyMxFirst}
              onChange={(e) => setVerifyMxFirst(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            <span>添加前校验 DNS MX 记录（未勾选则跳过校验直接激活）</span>
          </label>
        </div>
      </Modal>

      {/* 域名仍有关联邮箱时的强制级联删除确认弹窗 */}
      <Modal
        open={Boolean(forceDeleteTarget)}
        onClose={() => setForceDeleteTarget(null)}
        title="域名仍有关联邮箱"
        footer={
          <>
            <button
              type="button"
              onClick={() => setForceDeleteTarget(null)}
              className="px-4 py-2 rounded-xl text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              disabled={deleteMut.isPending}
              onClick={() => {
                if (!forceDeleteTarget) return;
                deleteMut.mutate({ id: forceDeleteTarget.domain.id, force: true });
              }}
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
            >
              确认强制级联删除
            </button>
          </>
        }
      >
        <div className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
          <p>{forceDeleteTarget?.reason}</p>
          <p className="text-xs text-rose-600 dark:text-rose-400">
            警告：强制删除将同步永久清除域名 <code className="font-mono">{forceDeleteTarget?.domain.domain}</code> 下的所有邮箱及邮件，无法恢复。
          </p>
        </div>
      </Modal>
    </div>
  );
}
