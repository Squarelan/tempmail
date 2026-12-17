import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Inbox, KeyRound, RefreshCw, Search, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { extractSenderDisplay, formatRelativeTime } from '../../lib/utils';
import { useToast } from '../../context/ToastContext';
import { EmailViewer } from '../../components/EmailViewer';
import { CopyButton } from '../../components/ui/CopyButton';
import type { CatchallMailboxSummary, EmailDetail } from '../../types/api';

export function AdminCatchallPage() {
  const { toast } = useToast();
  const qc = useQueryClient();

  const [owner, setOwner] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedMbId, setSelectedMbId] = useState<string | null>(null);
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<'mailboxes' | 'emails' | 'reader'>('mailboxes');

  const mailboxesQuery = useQuery({
    queryKey: ['admin-catchall-mailboxes', owner, search],
    queryFn: () => api.admin.listCatchallMailboxes({ page: 1, size: 100, owner, q: search.trim() }),
    refetchInterval: 15_000,
  });

  const mailboxes = mailboxesQuery.data?.data ?? [];
  const selectedMb: CatchallMailboxSummary | null =
    mailboxes.find((m) => m.id === selectedMbId) ?? mailboxes[0] ?? null;

  useEffect(() => {
    if (!selectedMbId && mailboxes.length > 0) {
      setSelectedMbId(mailboxes[0].id);
    }
  }, [selectedMbId, mailboxes]);

  const emailsQuery = useQuery({
    queryKey: ['admin-catchall-emails', selectedMb?.id],
    queryFn: () => api.admin.listCatchallEmails(selectedMb!.id, { page: 1, size: 50 }),
    enabled: Boolean(selectedMb?.id),
    refetchInterval: 10_000,
  });

  const emailDetailQuery = useQuery({
    queryKey: ['admin-catchall-email-detail', selectedMb?.id, selectedEmailId],
    queryFn: () => api.admin.getCatchallEmail(selectedMb!.id, selectedEmailId!),
    enabled: Boolean(selectedMb?.id && selectedEmailId),
  });

  const delMbMut = useMutation({
    mutationFn: (id: string) => api.admin.deleteCatchallMailbox(id),
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: ['admin-catchall-mailboxes'] });
      if (selectedMb?.id === id) {
        setSelectedMbId(null);
        setSelectedEmailId(null);
      }
      toast('Catch-all 邮箱已删除', 'success');
    },
    onError: (err) => toast(err instanceof Error ? err.message : '删除失败', 'error'),
  });

  const delEmailMut = useMutation({
    mutationFn: ({ mbId, emailId }: { mbId: string; emailId: string }) =>
      api.admin.deleteCatchallEmail(mbId, emailId),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['admin-catchall-emails', vars.mbId] });
      qc.invalidateQueries({ queryKey: ['admin-catchall-mailboxes'] });
      if (selectedEmailId === vars.emailId) setSelectedEmailId(null);
      toast('邮件已删除', 'success');
    },
    onError: (err) => toast(err instanceof Error ? err.message : '删除邮件失败', 'error'),
  });

  const emails = emailsQuery.data?.data ?? [];

  return (
    <div className="h-full flex flex-col pt-14 md:pt-16 pb-0 sm:pb-7">
      <div className="px-4 sm:px-5 py-3 bg-white dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-base font-semibold text-slate-900 dark:text-white">Catch-all 收件中心</h1>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            集中查看与清理未预创建地址收到的 Catch-all 邮箱（共 {mailboxesQuery.data?.total ?? 0} 个）
          </p>
        </div>
        <button
          type="button"
          onClick={() => mailboxesQuery.refetch()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${mailboxesQuery.isFetching ? 'animate-spin text-indigo-500' : ''}`} />
          <span>刷新</span>
        </button>
      </div>

      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* 左栏：Catch-all 邮箱 */}
        <section
          className={`${
            mobilePane === 'mailboxes' ? 'flex' : 'hidden md:flex'
          } w-full md:w-72 lg:w-80 flex-col border-r border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0`}
        >
          <div className="p-3 space-y-2 border-b border-slate-100 dark:border-slate-800">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索地址或归属用户..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
              />
            </div>
            <div className="flex gap-1 text-[11px]">
              {[
                { id: 'all', label: '全部' },
                { id: 'system', label: '系统待认领' },
                { id: 'admin', label: '管理员专属' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setOwner(item.id)}
                  className={`flex-1 py-1 rounded-lg font-medium cursor-pointer ${
                    owner === item.id
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                      : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {mailboxes.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">暂无 Catch-all 邮箱</div>
            ) : (
              mailboxes.map((mb) => {
                const active = selectedMb?.id === mb.id;
                return (
                  <div
                    key={mb.id}
                    onClick={() => {
                      setSelectedMbId(mb.id);
                      setSelectedEmailId(null);
                      setMobilePane('emails');
                    }}
                    className={`group px-3.5 py-3 cursor-pointer ${
                      active
                        ? 'bg-indigo-50/75 dark:bg-indigo-950/35 border-l-2 border-l-indigo-600'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 border-l-2 border-l-transparent'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {mb.full_address}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                          <span>{mb.owner_is_system ? '待认领' : mb.owner_username}</span>
                          <span>·</span>
                          <span>{mb.email_count} 封</span>
                          {mb.last_received_at && (
                            <>
                              <span>·</span>
                              <span>{formatRelativeTime(mb.last_received_at)}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <CopyButton text={mb.full_address} size="xs" stopPropagation />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (window.confirm(`确定删除 Catch-all 邮箱 ${mb.full_address}？`)) {
                              delMbMut.mutate(mb.id);
                            }
                          }}
                          className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* 中栏：邮件列表 */}
        <section
          className={`${
            mobilePane === 'emails' ? 'flex' : 'hidden md:flex'
          } w-full md:w-80 flex-col border-r border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0d1321] shrink-0`}
        >
          <div className="px-3.5 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobilePane('mailboxes')}
              className="md:hidden p-1 rounded-lg text-slate-500"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <span className="font-mono text-xs font-semibold truncate text-slate-700 dark:text-slate-200">
              {selectedMb?.full_address || '未选择'}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-200/60 dark:divide-slate-800">
            {emails.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                <Inbox className="h-5 w-5 mx-auto mb-2 opacity-60" />
                暂无邮件
              </div>
            ) : (
              emails.map((em) => {
                const sender = extractSenderDisplay(em.sender);
                return (
                  <button
                    key={em.id}
                    type="button"
                    onClick={() => {
                      setSelectedEmailId(em.id);
                      setMobilePane('reader');
                    }}
                    className={`w-full text-left px-3.5 py-3 flex items-start gap-2.5 cursor-pointer ${
                      selectedEmailId === em.id
                        ? 'bg-white dark:bg-slate-800/90'
                        : 'hover:bg-white/70 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="h-7 w-7 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-xs font-bold flex items-center justify-center shrink-0">
                      {sender.initial}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {sender.name}
                        </span>
                        <span className="text-[11px] text-slate-400 shrink-0">
                          {formatRelativeTime(em.received_at)}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                        {em.subject || '(无主题)'}
                      </div>
                      {em.verification_code && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-[11px] font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                          <KeyRound className="h-3 w-3" />
                          {em.verification_code}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* 右栏：阅读器 */}
        <section
          className={`${
            mobilePane === 'reader' ? 'flex' : 'hidden md:flex'
          } flex-1 min-w-0 flex-col overflow-hidden`}
        >
          <EmailViewer
            email={emailDetailQuery.data ?? null}
            recipientAddress={selectedMb?.full_address}
            loading={emailDetailQuery.isLoading}
            onDelete={(em: EmailDetail) => {
              if (!selectedMb) return;
              delEmailMut.mutate({ mbId: selectedMb.id, emailId: em.id });
            }}
            onBackMobile={() => setMobilePane('emails')}
          />
        </section>
      </div>
    </div>
  );
}
