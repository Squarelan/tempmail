import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Globe, Loader2 } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import type { DNSRecord, SubmitDomainResponse } from '../types/api';
import { CopyButton } from './ui/CopyButton';
import { Modal } from './ui/Modal';

interface SubmitDomainModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function SubmitDomainModal({ open, onClose, onSuccess }: SubmitDomainModalProps) {
  const { toast } = useToast();
  const [domainInput, setDomainInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<SubmitDomainResponse | null>(null);
  const [verified, setVerified] = useState(false);

  useEffect(() => {
    if (!open) {
      setDomainInput('');
      setResult(null);
      setVerified(false);
    }
  }, [open]);

  // 待验证状态自动轮询 MX 结果
  useEffect(() => {
    if (!open || !result || result.status !== 'pending' || verified) return;
    const domainId = result.domain.id;
    const timer = window.setInterval(async () => {
      try {
        const st = await api.domainStatus(domainId);
        if (st.status === 'active' || st.is_active) {
          setVerified(true);
          toast(`域名 ${st.domain} MX 验证已通过并激活！`, 'success');
          onSuccess();
          window.clearInterval(timer);
        }
      } catch {
        // 忽略偶发网络抖动
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [open, result, verified, toast, onSuccess]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = domainInput.trim();
    if (!cleaned) {
      toast('请输入域名或通配规则', 'warn');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.submitDomain(cleaned);
      setResult(res);
      if (res.status === 'active') {
        setVerified(true);
        toast(res.message || '域名已验证并激活', 'success');
        onSuccess();
      } else {
        toast('已加入待验证队列，请完成以下 DNS 配置', 'info');
        onSuccess();
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : '提交域名失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const dnsRecords: DNSRecord[] = result?.dns_required || result?.dns_records || [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="自助提交域名"
      subtitle="支持根域（example.com）、子域（mail.example.com）以及通配规则（*.example.com）"
      maxWidthClass="max-w-2xl"
      footer={
        result ? (
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
          >
            完成
          </button>
        ) : (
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
              form="submit-domain-form"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />}
              <span>{submitting ? '检测 MX 中...' : '提交并检测 MX'}</span>
            </button>
          </>
        )
      }
    >
      {!result ? (
        <form id="submit-domain-form" onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              域名或通配子域规则
            </label>
            <input
              type="text"
              value={domainInput}
              onChange={(e) => setDomainInput(e.target.value)}
              placeholder="例如 example.com 或 *.example.com"
              className="w-full px-3.5 py-2.5 rounded-xl text-sm font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              autoFocus
            />
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
            <p>• 若 MX 已生效，提交后将立即激活进入域名池。</p>
            <p>• 若尚未配置 DNS，将自动进入待验证队列并展示所需记录，后台每 30 秒自动探测。</p>
            <p>• 通配规则 <code>*.example.com</code> 接收任意子域邮件，不含根域本身。</p>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <div
            className={`flex items-start gap-3 p-3.5 rounded-xl border ${
              verified
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
            }`}
          >
            {verified ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
            ) : (
              <Clock className="h-5 w-5 text-amber-500 shrink-0 mt-0.5 animate-pulse" />
            )}
            <div className="text-xs space-y-1">
              <div className="font-semibold text-sm">
                {verified ? `域名 ${result.domain.domain} 已激活` : `等待 DNS 生效：${result.domain.domain}`}
              </div>
              <p>{result.message}</p>
              {result.mx_status && <p className="font-mono opacity-85">当前探测：{result.mx_status}</p>}
            </div>
          </div>

          {dnsRecords.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">类型</th>
                    <th className="px-3 py-2.5 font-semibold">主机记录</th>
                    <th className="px-3 py-2.5 font-semibold">记录值</th>
                    <th className="px-3 py-2.5 font-semibold">优先级</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {dnsRecords.map((rec, idx) => (
                    <tr key={idx} className="bg-white dark:bg-slate-900">
                      <td className="px-3 py-2.5 font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                        {rec.type}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1 font-mono">
                          <span>{rec.host}</span>
                          <CopyButton text={rec.host} size="xs" />
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1 font-mono break-all">
                          <span>{rec.value}</span>
                          <CopyButton text={rec.value} size="xs" />
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-500">{rec.priority ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
