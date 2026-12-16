import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, Shield, ShieldOff, Sliders, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { formatDateTime, maskApiKey } from '../../lib/utils';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { CopyButton } from '../../components/ui/CopyButton';
import { Modal } from '../../components/ui/Modal';
import type { Account } from '../../types/api';

export function AdminAccountsPage() {
  const { account: me } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newIsAdmin, setNewIsAdmin] = useState(false);

  const [quotaTarget, setQuotaTarget] = useState<Account | null>(null);
  const [quotaValue, setQuotaValue] = useState('5');

  const listQuery = useQuery({
    queryKey: ['admin-accounts', page, search, role],
    queryFn: () => api.admin.listAccounts({ page, size: 20, q: search.trim(), role }),
  });

  const createMut = useMutation({
    mutationFn: () => api.admin.createAccount(newUsername.trim(), newIsAdmin),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['admin-accounts'] });
      toast(`已创建账户 ${created.username}`, 'success');
      setCreateOpen(false);
      setNewUsername('');
      setNewIsAdmin(false);
    },
    onError: (err) => toast(err instanceof Error ? err.message : '创建失败', 'error'),
  });

  const roleMut = useMutation({
    mutationFn: ({ id, isAdmin }: { id: string; isAdmin: boolean }) => api.admin.setAdmin(id, isAdmin),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-accounts'] });
      toast('账户角色已更新', 'success');
    },
    onError: (err) => toast(err instanceof Error ? err.message : '操作失败', 'error'),
  });

  const quotaMut = useMutation({
    mutationFn: ({ id, quota }: { id: string; quota: number }) => api.admin.setQuota(id, quota),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-accounts'] });
      toast('永久邮箱额度已更新', 'success');
      setQuotaTarget(null);
    },
    onError: (err) => toast(err instanceof Error ? err.message : '更新失败', 'error'),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api.admin.deleteAccount(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-accounts'] });
      toast('账户已删除', 'success');
    },
    onError: (err) => toast(err instanceof Error ? err.message : '删除失败', 'error'),
  });

  const accounts = listQuery.data?.data ?? [];
  const total = listQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 20));

  return (
    <div className="h-full overflow-y-auto p-5 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">账户管理</h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              共 {total} 个账户；权限或配额变更后会立即失效对应 Redis 认证缓存
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>创建账户</span>
          </button>
        </div>

        {/* 搜索与角色过滤 */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="按用户名搜索..."
              className="w-full pl-9 pr-3 py-2 rounded-xl text-sm ds-card focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>

          <div className="inline-flex rounded-xl ds-card p-1 text-xs">
            {[
              { id: 'all', label: '全部' },
              { id: 'admin', label: '管理员' },
              { id: 'user', label: '普通用户' },
              { id: 'system', label: '系统' },
            ].map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setRole(r.id);
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
                  role === r.id
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {/* 表格 */}
        <div className="rounded-2xl ds-card overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 border-b border-slate-200/80 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 font-semibold">用户名</th>
                <th className="px-4 py-3 font-semibold">API Key（脱敏）</th>
                <th className="px-4 py-3 font-semibold">角色</th>
                <th className="px-4 py-3 font-semibold">永久额度</th>
                <th className="px-4 py-3 font-semibold">创建时间</th>
                <th className="px-4 py-3 font-semibold text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {listQuery.isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    加载中...
                  </td>
                </tr>
              ) : accounts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    无匹配账户
                  </td>
                </tr>
              ) : (
                accounts.map((acc) => (
                  <tr key={acc.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <span>{acc.username}</span>
                        {acc.id === me?.id && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                            当前
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {acc.is_system ? (
                        <span className="text-slate-400">系统内置</span>
                      ) : (
                        <div className="flex items-center gap-1.5 font-mono text-slate-600 dark:text-slate-300">
                          <span>{maskApiKey(acc.api_key)}</span>
                          <CopyButton text={acc.api_key} size="xs" toastText={`已复制 ${acc.username} 的 API Key`} />
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          acc.is_system
                            ? 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                            : acc.is_admin
                              ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {acc.is_system ? '系统账号' : acc.is_admin ? '管理员' : '普通用户'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300">
                      {acc.is_system ? '—' : acc.is_admin ? '∞ 无限制' : `${acc.permanent_mailbox_quota} 个`}
                    </td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400">{formatDateTime(acc.created_at)}</td>
                    <td className="px-4 py-3">
                      {acc.is_system ? (
                        <div className="text-right text-slate-400">系统保留</div>
                      ) : (
                        <div className="flex items-center justify-end gap-1">
                          {!acc.is_admin && (
                            <button
                              type="button"
                              onClick={() => {
                                setQuotaTarget(acc);
                                setQuotaValue(String(acc.permanent_mailbox_quota));
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title="调整永久邮箱额度"
                            >
                              <Sliders className="h-3.5 w-3.5" />
                              <span>额度</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const action = acc.is_admin ? '解除管理员' : '设为管理员';
                              if (window.confirm(`确定将账户 ${acc.username} ${action}？`)) {
                                roleMut.mutate({ id: acc.id, isAdmin: !acc.is_admin });
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {acc.is_admin ? <ShieldOff className="h-3.5 w-3.5" /> : <Shield className="h-3.5 w-3.5 text-emerald-500" />}
                            <span>{acc.is_admin ? '降级' : '设管理'}</span>
                          </button>
                          {!acc.is_admin && (
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm(`确定永久删除账户 ${acc.username} 及其全部邮箱与邮件？`)) {
                                  deleteMut.mutate(acc.id);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>删除</span>
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* 分页 */}
        {totalPages > 1 && (
          <div className="flex items-center justify-end gap-2 text-xs">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 disabled:opacity-40 cursor-pointer"
            >
              上一页
            </button>
            <span className="text-slate-500">
              第 {page} / {totalPages} 页
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 disabled:opacity-40 cursor-pointer"
            >
              下一页
            </button>
          </div>
        )}
      </div>

      {/* 创建账户弹窗 */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="创建新账户"
        subtitle="用户名仅允许 2-64 位字母、数字、下划线或连字符"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 rounded-xl text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              disabled={createMut.isPending}
              onClick={() => createMut.mutate()}
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              {createMut.isPending ? '创建中...' : '确认创建'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">用户名</label>
            <input
              type="text"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="例如 dev_user"
              className="w-full px-3.5 py-2 rounded-xl text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              autoFocus
            />
          </div>
          <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={newIsAdmin}
              onChange={(e) => setNewIsAdmin(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            <span>授予管理员权限</span>
          </label>
        </div>
      </Modal>

      {/* 调整永久额度弹窗 */}
      <Modal
        open={Boolean(quotaTarget)}
        onClose={() => setQuotaTarget(null)}
        title={`调整永久邮箱额度 — ${quotaTarget?.username ?? ''}`}
        footer={
          <>
            <button
              type="button"
              onClick={() => setQuotaTarget(null)}
              className="px-4 py-2 rounded-xl text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              disabled={quotaMut.isPending}
              onClick={() => {
                if (!quotaTarget) return;
                const parsed = Number.parseInt(quotaValue, 10);
                if (Number.isNaN(parsed) || parsed < 0 || parsed > 100000) {
                  toast('请输入 0 ~ 100000 的整数', 'warn');
                  return;
                }
                quotaMut.mutate({ id: quotaTarget.id, quota: parsed });
              }}
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              保存额度
            </button>
          </>
        }
      >
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            永久邮箱配额上限
          </label>
          <input
            type="number"
            min={0}
            max={100000}
            value={quotaValue}
            onChange={(e) => setQuotaValue(e.target.value)}
            className="w-full px-3.5 py-2 rounded-xl text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
        </div>
      </Modal>
    </div>
  );
}
