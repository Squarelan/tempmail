import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Clock,
  Inbox,
  Infinity as InfinityIcon,
  KeyRound,
  Mail,
  Pause,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  TimerReset,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  copyToClipboard,
  extractSenderDisplay,
  formatRelativeTime,
  getRemainingInfo,
} from '../lib/utils';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLiveEvents } from '../hooks/useLiveEvents';
import { CreateMailboxModal } from '../components/CreateMailboxModal';
import { EmailViewer } from '../components/EmailViewer';
import { CopyButton } from '../components/ui/CopyButton';
import type { EmailDetail, Mailbox } from '../types/api';

type MailboxFilter = 'all' | 'temporary' | 'permanent';

export function WorkspacePage() {
  const { account, publicSettings, refreshMe } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();

  const [mailboxSearch, setMailboxSearch] = useState('');
  const [mailboxFilter, setMailboxFilter] = useState<MailboxFilter>('all');
  const [selectedMailboxId, setSelectedMailboxId] = useState<string | null>(null);
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null);
  const [emailSearch, setEmailSearch] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [, setTick] = useState(0);
  const [mobilePane, setMobilePane] = useState<'mailboxes' | 'emails' | 'reader'>('mailboxes');

  const { connected: sseConnected } = useLiveEvents({
    enabled: autoRefresh,
    onEmail: (payload) => {
      qc.invalidateQueries({ queryKey: ['mailboxes'] });
      if (payload.mailbox_id) {
        qc.invalidateQueries({ queryKey: ['emails', payload.mailbox_id] });
      }
      const codeHint = payload.verification_code ? ` · 验证码 ${payload.verification_code}` : '';
      toast(`新邮件：${payload.subject || '(无主题)'}${codeHint}`, 'info');
    },
    onMailbox: () => {
      qc.invalidateQueries({ queryKey: ['mailboxes'] });
    },
  });

  useEffect(() => {
    const t = window.setInterval(() => setTick((v) => v + 1), 5000);
    return () => window.clearInterval(t);
  }, []);

  const domainsQuery = useQuery({
    queryKey: ['domains'],
    queryFn: api.domains,
    staleTime: 30_000,
  });

  const mailboxesQuery = useQuery({
    queryKey: ['mailboxes', mailboxFilter, mailboxSearch],
    queryFn: () =>
      api.listMailboxes({
        page: 1,
        size: 100,
        kind: mailboxFilter,
        q: mailboxSearch.trim(),
      }),
    refetchInterval: autoRefresh ? 15_000 : false,
  });

  const mailboxes = mailboxesQuery.data?.data ?? [];
  const selectedMailbox: Mailbox | null =
    mailboxes.find((m) => m.id === selectedMailboxId) ?? mailboxes[0] ?? null;

  useEffect(() => {
    if (!selectedMailboxId && mailboxes.length > 0) {
      setSelectedMailboxId(mailboxes[0].id);
    }
  }, [selectedMailboxId, mailboxes]);

  const emailsQuery = useQuery({
    queryKey: ['emails', selectedMailbox?.id, emailSearch],
    queryFn: () =>
      api.listEmails(selectedMailbox!.id, {
        page: 1,
        size: 50,
        q: emailSearch.trim(),
      }),
    enabled: Boolean(selectedMailbox?.id),
    refetchInterval: autoRefresh ? (sseConnected ? 30_000 : 6_000) : false,
  });

  const emails = emailsQuery.data?.data ?? [];

  const emailDetailQuery = useQuery({
    queryKey: ['email-detail', selectedMailbox?.id, selectedEmailId],
    queryFn: () => api.getEmail(selectedMailbox!.id, selectedEmailId!),
    enabled: Boolean(selectedMailbox?.id && selectedEmailId),
  });

  const quickCreateMutation = useMutation({
    mutationFn: () => api.createMailbox({}),
    onSuccess: async (res) => {
      await Promise.all([qc.invalidateQueries({ queryKey: ['mailboxes'] }), refreshMe()]);
      setSelectedMailboxId(res.mailbox.id);
      setSelectedEmailId(null);
      setMobilePane('emails');
      const copied = await copyToClipboard(res.mailbox.full_address);
      toast(
        copied ? `已生成并复制：${res.mailbox.full_address}` : `已生成邮箱：${res.mailbox.full_address}`,
        'success',
      );
    },
    onError: (err) => toast(err instanceof Error ? err.message : '快速生成失败', 'error'),
  });

  const deleteMailboxMutation = useMutation({
    mutationFn: (id: string) => api.deleteMailbox(id),
    onSuccess: async (_, deletedId) => {
      await Promise.all([qc.invalidateQueries({ queryKey: ['mailboxes'] }), refreshMe()]);
      if (selectedMailbox?.id === deletedId) {
        setSelectedMailboxId(null);
        setSelectedEmailId(null);
        setMobilePane('mailboxes');
      }
      toast('邮箱已删除', 'success');
    },
    onError: (err) => toast(err instanceof Error ? err.message : '删除失败', 'error'),
  });

  const renewMailboxMutation = useMutation({
    mutationFn: (id: string) => api.renewMailbox(id),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: ['mailboxes'] });
      toast(res.message || `已续期 ${publicSettings.mailbox_renew_minutes} 分钟`, 'success');
    },
    onError: (err) => toast(err instanceof Error ? err.message : '续期失败', 'error'),
  });

  const deleteEmailMutation = useMutation({
    mutationFn: ({ mailboxId, emailId }: { mailboxId: string; emailId: string }) =>
      api.deleteEmail(mailboxId, emailId),
    onSuccess: async (_, vars) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['emails', vars.mailboxId] }),
        qc.invalidateQueries({ queryKey: ['mailboxes'] }),
      ]);
      if (selectedEmailId === vars.emailId) {
        setSelectedEmailId(null);
        setMobilePane('emails');
      }
      toast('邮件已删除', 'success');
    },
    onError: (err) => toast(err instanceof Error ? err.message : '删除邮件失败', 'error'),
  });

  const selectedTtl = selectedMailbox
    ? getRemainingInfo(selectedMailbox.created_at, selectedMailbox.expires_at, selectedMailbox.is_permanent)
    : null;

  const handleSelectMailbox = (mb: Mailbox) => {
    setSelectedMailboxId(mb.id);
    setSelectedEmailId(null);
    setMobilePane('emails');
  };

  const handleSelectEmail = (emailId: string) => {
    setSelectedEmailId(emailId);
    setMobilePane('reader');
  };

  const handleDeleteEmail = (detail: EmailDetail) => {
    if (!selectedMailbox) return;
    deleteEmailMutation.mutate({ mailboxId: selectedMailbox.id, emailId: detail.id });
  };

  return (
    <div className="h-full max-w-[1680px] mx-auto w-full p-2.5 sm:p-4 flex flex-col gap-3 overflow-hidden">
      {/* 顶部紧凑玻璃 KPI + 快捷操作条 */}
      <div className="ds-card rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
            <h1 className="text-sm font-bold text-slate-900 dark:text-white">邮箱工作台</h1>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="px-2 py-0.5 rounded-lg bg-white/50 dark:bg-white/8 border border-white/50 dark:border-white/10">
              活跃邮箱 <strong className="font-mono">{account?.mailbox_count ?? mailboxes.length}</strong>
              {!account?.is_admin && account?.max_mailboxes_per_user ? `/${account.max_mailboxes_per_user}` : ''}
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-white/50 dark:bg-white/8 border border-white/50 dark:border-white/10">
              永久额度{' '}
              <strong className="font-mono">
                {account?.permanent_mailbox_count ?? 0}/{account?.is_admin ? '∞' : account?.permanent_mailbox_quota ?? 0}
              </strong>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => quickCreateMutation.mutate()}
            disabled={quickCreateMutation.isPending}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 shadow-sm shadow-indigo-600/25 cursor-pointer transition-colors"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{quickCreateMutation.isPending ? '生成中...' : '一键随机邮箱'}</span>
          </button>

          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-white/55 dark:bg-white/10 border border-white/60 dark:border-white/15 text-slate-800 dark:text-slate-100 hover:bg-white/80 dark:hover:bg-white/15 cursor-pointer transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>自定义</span>
          </button>

          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            title={
              autoRefresh
                ? sseConnected
                  ? 'SSE 实时推送已连接，点击暂停'
                  : '轮询收信中，点击暂停'
                : '已暂停实时收信，点击恢复'
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium border cursor-pointer transition-colors ${
              autoRefresh
                ? sseConnected
                  ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                  : 'border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                : 'border-white/50 dark:border-white/15 bg-white/40 dark:bg-white/8 text-slate-500'
            }`}
          >
            {autoRefresh ? (sseConnected ? <Wifi className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />) : <WifiOff className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{autoRefresh ? (sseConnected ? 'SSE 实时' : '轮询中') : '已暂停'}</span>
          </button>
        </div>
      </div>

      {/* 舒展三栏毛玻璃主体（无左侧 240px 栏，桌面端空间极大！） */}
      <div className="flex-1 min-h-0 flex gap-3 overflow-hidden">
        {/* 第 1 栏：我的邮箱列表 */}
        <section
          className={`${
            mobilePane === 'mailboxes' ? 'flex' : 'hidden md:flex'
          } ds-card rounded-2xl w-full md:w-80 lg:w-[340px] flex-col overflow-hidden shrink-0`}
        >
          <div className="p-3 space-y-2 border-b border-slate-900/8 dark:border-white/10 shrink-0">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={mailboxSearch}
                onChange={(e) => setMailboxSearch(e.target.value)}
                placeholder="筛选邮箱地址..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs ds-input"
              />
            </div>

            <div className="flex items-center gap-1 p-0.5 rounded-xl bg-slate-900/5 dark:bg-white/5 text-[11px] font-medium">
              {[
                { id: 'all' as const, label: '全部' },
                { id: 'temporary' as const, label: '临时' },
                { id: 'permanent' as const, label: '永久' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setMailboxFilter(f.id)}
                  className={`flex-1 py-1 rounded-lg transition-colors cursor-pointer ${
                    mailboxFilter === f.id
                      ? 'bg-white/85 dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-900/6 dark:divide-white/8">
            {mailboxesQuery.isLoading ? (
              <div className="p-6 text-center text-xs text-slate-500">加载邮箱列表中...</div>
            ) : mailboxes.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <div className="mx-auto h-11 w-11 rounded-2xl bg-white/50 dark:bg-white/8 flex items-center justify-center">
                  <Mail className="h-5 w-5 text-slate-400" />
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  点击上方「一键随机邮箱」立即生成地址收信
                </div>
              </div>
            ) : (
              mailboxes.map((mb) => {
                const selected = selectedMailbox?.id === mb.id;
                const ttl = getRemainingInfo(mb.created_at, mb.expires_at, mb.is_permanent);
                return (
                  <div
                    key={mb.id}
                    onClick={() => handleSelectMailbox(mb)}
                    className={`group px-3.5 py-3 cursor-pointer transition-colors ${
                      selected
                        ? 'bg-indigo-500/14 dark:bg-indigo-500/22 border-l-3 border-l-indigo-500'
                        : 'hover:bg-white/40 dark:hover:bg-white/6 border-l-3 border-l-transparent'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-mono text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {mb.full_address}
                        </div>
                        <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                          {mb.is_permanent ? (
                            <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-300 font-medium">
                              <InfinityIcon className="h-3 w-3" />
                              永久
                            </span>
                          ) : (
                            <span className={`inline-flex items-center gap-1 ${ttl.urgent ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''}`}>
                              <Clock className="h-3 w-3" />
                              {ttl.label}
                            </span>
                          )}
                          <span>·</span>
                          <span>{mb.email_count} 封邮件</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        {!mb.is_permanent && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              renewMailboxMutation.mutate(mb.id);
                            }}
                            className="p-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-indigo-600 hover:bg-indigo-500/15 cursor-pointer"
                            title={`一键续期 +${publicSettings.mailbox_renew_minutes} 分钟`}
                          >
                            <TimerReset className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <CopyButton text={mb.full_address} size="xs" stopPropagation toastText={`已复制 ${mb.full_address}`} />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (window.confirm(`确定删除邮箱 ${mb.full_address} 及其所有邮件？`)) {
                              deleteMailboxMutation.mutate(mb.id);
                            }
                          }}
                          className="p-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 hover:bg-rose-500/15 cursor-pointer"
                          title="删除邮箱"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {!mb.is_permanent && (
                      <div className="mt-2 h-1 w-full rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            ttl.urgent ? 'bg-rose-500' : 'bg-gradient-to-r from-indigo-500 to-sky-500'
                          }`}
                          style={{ width: `${ttl.percent}%` }}
                        />
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* 第 2 栏：收件列表 */}
        <section
          className={`${
            mobilePane === 'emails' ? 'flex' : 'hidden md:flex'
          } ds-card rounded-2xl w-full md:w-80 lg:w-[360px] flex-col overflow-hidden shrink-0`}
        >
          <div className="p-3 border-b border-slate-900/8 dark:border-white/10 space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobilePane('mailboxes')}
                  className="md:hidden p-1 rounded-lg text-slate-600 dark:text-slate-300"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {selectedMailbox ? selectedMailbox.full_address : '未选择邮箱'}
                </span>
              </div>
              {selectedMailbox && (
                <div className="flex items-center gap-1 shrink-0">
                  {!selectedMailbox.is_permanent && (
                    <button
                      type="button"
                      onClick={() => renewMailboxMutation.mutate(selectedMailbox.id)}
                      disabled={renewMailboxMutation.isPending}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-500/12 hover:bg-indigo-500/20 cursor-pointer"
                      title={`一键延长有效期 +${publicSettings.mailbox_renew_minutes} 分钟`}
                    >
                      <TimerReset className="h-3.5 w-3.5" />
                      <span>续期</span>
                    </button>
                  )}
                  <CopyButton text={selectedMailbox.full_address} size="xs" />
                  <button
                    type="button"
                    onClick={() => emailsQuery.refetch()}
                    className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-white/50 dark:hover:bg-white/10 cursor-pointer"
                    title="刷新收件箱"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${emailsQuery.isFetching ? 'animate-spin text-indigo-500' : ''}`} />
                  </button>
                </div>
              )}
            </div>

            {selectedMailbox && !selectedMailbox.is_permanent && selectedTtl?.urgent && !selectedTtl.expired && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-[11px] text-rose-800 dark:text-rose-200">
                <span>即将到期（剩余 {selectedTtl.label}）</span>
                <button
                  type="button"
                  onClick={() => renewMailboxMutation.mutate(selectedMailbox.id)}
                  className="px-2 py-0.5 rounded-lg font-semibold bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                >
                  +{publicSettings.mailbox_renew_minutes}m 续期
                </button>
              </div>
            )}

            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={emailSearch}
                onChange={(e) => setEmailSearch(e.target.value)}
                placeholder="按发件人或主题搜索邮件..."
                disabled={!selectedMailbox}
                className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs ds-input disabled:opacity-50"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-900/6 dark:divide-white/8">
            {!selectedMailbox ? (
              <div className="p-8 text-center text-xs text-slate-500">请在左侧选择或创建一个邮箱</div>
            ) : emailsQuery.isLoading ? (
              <div className="p-6 text-center text-xs text-slate-500">同步收件箱中...</div>
            ) : emails.length === 0 ? (
              <div className="p-8 text-center space-y-2.5">
                <div className="mx-auto h-11 w-11 rounded-2xl bg-white/50 dark:bg-white/8 flex items-center justify-center">
                  <Inbox className="h-5 w-5 text-slate-400" />
                </div>
                <p className="text-xs font-medium text-slate-700 dark:text-slate-200">等待新邮件到达</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  向 <span className="font-mono text-indigo-600 dark:text-indigo-300">{selectedMailbox.full_address}</span> 发信后自动推送
                </p>
              </div>
            ) : (
              emails.map((em) => {
                const active = selectedEmailId === em.id;
                const senderInfo = extractSenderDisplay(em.sender);
                return (
                  <button
                    key={em.id}
                    type="button"
                    onClick={() => handleSelectEmail(em.id)}
                    className={`w-full text-left px-3.5 py-3 transition-colors cursor-pointer flex items-start gap-3 ${
                      active
                        ? 'bg-white/75 dark:bg-white/12 shadow-xs'
                        : 'hover:bg-white/40 dark:hover:bg-white/6'
                    }`}
                  >
                    <div className="h-8 w-8 rounded-full bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {senderInfo.initial}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {senderInfo.name}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                          {formatRelativeTime(em.received_at)}
                        </span>
                      </div>
                      <div className="text-xs text-slate-700 dark:text-slate-200 truncate">
                        {em.subject || '(无主题)'}
                      </div>
                      {em.verification_code && (
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-500/15 border border-indigo-500/25 text-[11px] font-mono font-semibold text-indigo-700 dark:text-indigo-200">
                          <KeyRound className="h-3 w-3" />
                          <span>{em.verification_code}</span>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* 第 3 栏：邮件阅读器（DStatus 玻璃外框 + 高可读正文纸面） */}
        <section
          className={`${
            mobilePane === 'reader' ? 'flex' : 'hidden md:flex'
          } ds-card rounded-2xl flex-1 min-w-0 flex-col overflow-hidden`}
        >
          <EmailViewer
            email={emailDetailQuery.data ?? null}
            recipientAddress={selectedMailbox?.full_address}
            loading={emailDetailQuery.isLoading}
            onDelete={handleDeleteEmail}
            onBackMobile={() => setMobilePane('emails')}
          />
        </section>
      </div>

      <CreateMailboxModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        domains={domainsQuery.data ?? []}
        onCreated={(mb) => {
          qc.invalidateQueries({ queryKey: ['mailboxes'] });
          setSelectedMailboxId(mb.id);
          setSelectedEmailId(null);
          setMobilePane('emails');
        }}
      />
    </div>
  );
}
