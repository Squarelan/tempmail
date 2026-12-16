import { useEffect, useMemo, useState } from 'react';
import { Infinity as InfinityIcon, Shuffle, Sparkles } from 'lucide-react';
import { api } from '../lib/api';
import { getWildcardBaseDomain, isWildcardDomain } from '../lib/utils';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { CreateMailboxPayload, Domain, Mailbox } from '../types/api';
import { Modal } from './ui/Modal';

interface CreateMailboxModalProps {
  open: boolean;
  onClose: () => void;
  domains: Domain[];
  onCreated: (mailbox: Mailbox) => void;
}

type WildcardSubMode = 'random' | 'wordlist' | 'custom';

export function CreateMailboxModal({ open, onClose, domains, onCreated }: CreateMailboxModalProps) {
  const { account, publicSettings, refreshMe } = useAuth();
  const { toast } = useToast();

  const activeDomains = useMemo(() => domains.filter((d) => d.is_active), [domains]);

  const [address, setAddress] = useState('');
  const [selectedDomain, setSelectedDomain] = useState('');
  const [permanent, setPermanent] = useState(false);
  const [wildcardMode, setWildcardMode] = useState<WildcardSubMode>('random');
  const [customSubdomain, setCustomSubdomain] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAddress('');
    setPermanent(false);
    setWildcardMode('random');
    setCustomSubdomain('');
    const def = publicSettings.default_domain?.trim().toLowerCase();
    if (def && activeDomains.some((d) => d.domain === def)) {
      setSelectedDomain(def);
    } else if (activeDomains.length > 0) {
      setSelectedDomain(activeDomains[0].domain);
    } else {
      setSelectedDomain('');
    }
  }, [open, activeDomains, publicSettings.default_domain]);

  const isWildcard = isWildcardDomain(selectedDomain);
  const wildcardBase = isWildcard ? getWildcardBaseDomain(selectedDomain) : '';

  const previewAddress = useMemo(() => {
    const local = address.trim().toLowerCase() || '<随机前缀>';
    if (!selectedDomain) return `${local}@<自动分配域名>`;
    if (!isWildcard) return `${local}@${selectedDomain}`;
    if (wildcardMode === 'custom') {
      const raw = customSubdomain.trim().toLowerCase().replace(/^\.+|\.+$/g, '');
      const fullHost = raw
        ? raw.endsWith(`.${wildcardBase}`)
          ? raw
          : `${raw}.${wildcardBase}`
        : `inbox.${wildcardBase}`;
      return `${local}@${fullHost}`;
    }
    if (wildcardMode === 'wordlist') {
      return `${local}@<词库子域>.${wildcardBase}`;
    }
    return `${local}@<随机子域>.${wildcardBase}`;
  }, [address, selectedDomain, isWildcard, wildcardMode, customSubdomain, wildcardBase]);

  const canCreatePermanent =
    Boolean(account?.is_admin) ||
    (account ? account.permanent_mailbox_count < account.permanent_mailbox_quota : false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload: CreateMailboxPayload = {
        permanent,
      };
      if (address.trim()) {
        payload.address = address.trim().toLowerCase();
      }
      if (selectedDomain) {
        if (isWildcard) {
          if (wildcardMode === 'custom') {
            const raw = customSubdomain.trim().toLowerCase().replace(/^\.+|\.+$/g, '');
            if (!raw) {
              toast('请输入自定义子域名称', 'warn');
              setSubmitting(false);
              return;
            }
            payload.domain = raw.endsWith(`.${wildcardBase}`) ? raw : `${raw}.${wildcardBase}`;
          } else {
            payload.domain = selectedDomain;
            payload.auto_subdomain = true;
            payload.subdomain_mode = wildcardMode;
          }
        } else {
          payload.domain = selectedDomain;
        }
      }

      const res = await api.createMailbox(payload);
      await refreshMe();
      toast(
        res.claimed ? `已认领 Catch-all 邮箱：${res.mailbox.full_address}` : `已创建邮箱：${res.mailbox.full_address}`,
        'success',
      );
      onCreated(res.mailbox);
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : '创建邮箱失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="创建新邮箱"
      subtitle="支持自定义前缀、通配子域自动生成与永久邮箱"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            取消
          </button>
          <button
            type="submit"
            form="create-mailbox-form"
            disabled={submitting || activeDomains.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
            <span>{submitting ? '创建中...' : '立即创建'}</span>
          </button>
        </>
      }
    >
      <form id="create-mailbox-form" onSubmit={handleSubmit} className="space-y-4">
        {/* 实时地址预览 */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">将创建的邮箱地址</div>
          <div className="font-mono text-sm font-semibold text-indigo-600 dark:text-indigo-400 break-all">
            {previewAddress}
          </div>
        </div>

        {/* 本地前缀 */}
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            邮箱前缀（留空自动随机生成）
          </label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="例如 hello_2026（仅支持小写字母、数字、-、_）"
            className="w-full px-3.5 py-2 rounded-xl text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 font-mono"
          />
        </div>

        {/* 域名选择 */}
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            收件域名
          </label>
          {activeDomains.length === 0 ? (
            <div className="text-xs text-rose-500 py-2">当前暂无可用域名，请先在「域名与 DNS」中接入。</div>
          ) : (
            <select
              value={selectedDomain}
              onChange={(e) => setSelectedDomain(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 font-mono"
            >
              {activeDomains.map((d) => (
                <option key={d.id} value={d.domain}>
                  {d.domain} {isWildcardDomain(d.domain) ? '（通配子域）' : ''}
                  {d.domain === publicSettings.default_domain ? ' ★ 默认' : ''}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* 通配子域生成模式 */}
        {isWildcard && (
          <div className="p-3.5 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200/60 dark:border-indigo-900/50 space-y-3">
            <div className="text-xs font-medium text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
              <Shuffle className="h-3.5 w-3.5" />
              <span>通配子域分配方式</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'random' as const, label: '完全随机', desc: '8 位随机子域' },
                { id: 'wordlist' as const, label: '词库随机', desc: '常见业务子域' },
                { id: 'custom' as const, label: '自定义', desc: '手动指定子域' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setWildcardMode(opt.id)}
                  className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                    wildcardMode === opt.id
                      ? 'border-indigo-500 bg-white dark:bg-slate-900 ring-1 ring-indigo-500'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-white/70 dark:hover:bg-slate-900/50'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{opt.label}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{opt.desc}</div>
                </button>
              ))}
            </div>

            {wildcardMode === 'custom' && (
              <div>
                <input
                  type="text"
                  value={customSubdomain}
                  onChange={(e) => setCustomSubdomain(e.target.value)}
                  placeholder={`输入子域标签如 inbox（将自动拼为 inbox.${wildcardBase}）`}
                  className="w-full px-3 py-2 rounded-xl text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>
            )}
          </div>
        )}

        {/* 永久邮箱开关 */}
        <label
          className={`flex items-start gap-3 p-3.5 rounded-xl border transition-colors ${
            canCreatePermanent
              ? 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer'
              : 'border-slate-200/60 dark:border-slate-800 opacity-60 cursor-not-allowed'
          }`}
        >
          <input
            type="checkbox"
            checked={permanent}
            disabled={!canCreatePermanent}
            onChange={(e) => setPermanent(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <div className="flex-1 text-xs">
            <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <InfinityIcon className="h-3.5 w-3.5 text-indigo-500" />
              <span>设为永久邮箱（不自动过期）</span>
            </div>
            <p className="mt-0.5 text-slate-500 dark:text-slate-400">
              {account?.is_admin
                ? '管理员永久邮箱无数量限制'
                : `当前永久额度：${account?.permanent_mailbox_count ?? 0} / ${account?.permanent_mailbox_quota ?? 0}`}
            </p>
          </div>
        </label>
      </form>
    </Modal>
  );
}
