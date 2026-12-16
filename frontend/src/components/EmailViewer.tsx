import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Code2,
  Download,
  Eye,
  FileText,
  ImageOff,
  KeyRound,
  MailOpen,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { buildSafeEmailSrcDoc } from '../lib/sanitize';
import {
  downloadTextFile,
  extractCodeClientFallback,
  formatBytes,
  formatDateTime,
} from '../lib/utils';
import { useAuth } from '../context/AuthContext';
import type { EmailDetail } from '../types/api';
import { CopyButton } from './ui/CopyButton';

interface EmailViewerProps {
  email: EmailDetail | null;
  recipientAddress?: string;
  loading?: boolean;
  onDelete?: (email: EmailDetail) => void;
  onBackMobile?: () => void;
}

type ViewTab = 'html' | 'text' | 'raw';

export function EmailViewer({
  email,
  recipientAddress,
  loading = false,
  onDelete,
  onBackMobile,
}: EmailViewerProps) {
  const { effectiveDark } = useAuth();
  const [tab, setTab] = useState<ViewTab>('html');
  const [allowRemoteImages, setAllowRemoteImages] = useState(false);

  const hasHtml = Boolean(email?.body_html?.trim());
  const effectiveTab: ViewTab = tab === 'html' && !hasHtml ? 'text' : tab;

  const { srcDoc, hasBlockedImages } = useMemo(() => {
    if (!email?.body_html) return { srcDoc: '', hasBlockedImages: false };
    return buildSafeEmailSrcDoc(email.body_html, {
      allowRemoteImages,
      darkMode: effectiveDark,
    });
  }, [email?.body_html, allowRemoteImages, effectiveDark]);

  const verificationCode = useMemo(() => {
    if (!email) return '';
    return email.verification_code || extractCodeClientFallback(email.subject, email.body_text);
  }, [email]);

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center text-sm text-slate-400 dark:text-slate-500">
        正在加载邮件内容...
      </div>
    );
  }

  if (!email) {
    return (
      <div className="h-full flex flex-col items-center justify-center px-6 text-center text-slate-400 dark:text-slate-500">
        <div className="h-14 w-14 rounded-2xl bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center mb-3">
          <MailOpen className="h-6 w-6 text-slate-400" />
        </div>
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">选择一封邮件开始阅读</p>
        <p className="mt-1 text-xs">系统会自动识别验证码，并在严格无同源沙箱中安全渲染 HTML 正文</p>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      {/* 顶部工具栏 */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-900/8 dark:border-white/10 shrink-0">
        <div className="flex items-center gap-2">
          {onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              className="md:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="返回列表"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs">
            {hasHtml && (
              <button
                type="button"
                onClick={() => setTab('html')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                  effectiveTab === 'html'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>HTML</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTab('text')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                effectiveTab === 'text'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>纯文本</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('raw')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                effectiveTab === 'raw'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>EML 源码</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {email.raw_message && (
            <button
              type="button"
              onClick={() => downloadTextFile(`email-${email.id.slice(0, 8)}.eml`, email.raw_message || '', 'message/rfc822')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="下载原始 EML 文件"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">下载 EML</span>
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(email)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">删除</span>
            </button>
          )}
        </div>
      </div>

      {/* 邮件头信息 */}
      <div className="px-5 py-4 border-b border-slate-900/8 dark:border-white/10 space-y-3 shrink-0">
        <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white leading-snug break-words">
          {email.subject || '(无主题)'}
        </h2>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span className="break-all">
            发件人：<strong className="text-slate-800 dark:text-slate-200 font-medium">{email.sender || '—'}</strong>
          </span>
          {recipientAddress && (
            <span className="break-all">
              收件人：<span className="font-mono text-slate-700 dark:text-slate-300">{recipientAddress}</span>
            </span>
          )}
          <span>{formatDateTime(email.received_at)}</span>
          <span>{formatBytes(email.size_bytes)}</span>
        </div>

        {/* 自动识别验证码快捷条 */}
        {verificationCode && (
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-indigo-50/90 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800/70">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <KeyRound className="h-4 w-4" />
              </div>
              <div>
                <div className="text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                  已自动提取验证码
                </div>
                <div className="font-mono text-lg font-bold tracking-widest text-indigo-950 dark:text-white">
                  {verificationCode}
                </div>
              </div>
            </div>
            <CopyButton
              text={verificationCode}
              label="复制验证码"
              toastText={`验证码 ${verificationCode} 已复制`}
              className="bg-indigo-600 !text-white hover:!bg-indigo-700"
            />
          </div>
        )}

        {/* 远程图片拦截安全提示条 */}
        {effectiveTab === 'html' && hasBlockedImages && !allowRemoteImages && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300">
            <div className="flex items-center gap-2">
              <ImageOff className="h-3.5 w-3.5 shrink-0" />
              <span>已默认拦截外部图片以防止追踪您的 IP 地址</span>
            </div>
            <button
              type="button"
              onClick={() => setAllowRemoteImages(true)}
              className="px-2.5 py-1 rounded-md font-medium bg-amber-200/70 dark:bg-amber-900/60 hover:bg-amber-200 dark:hover:bg-amber-800 cursor-pointer shrink-0"
            >
              显示远程图片
            </button>
          </div>
        )}
      </div>

      {/* 邮件正文内容（高可读独立底板，避免花底透色） */}
      <div className="flex-1 min-h-0 overflow-auto bg-white/95 dark:bg-slate-950/85">
        {effectiveTab === 'html' ? (
          <div className="h-full flex flex-col">
            <div className="px-4 py-1.5 bg-slate-100/85 dark:bg-slate-900/90 border-b border-slate-200/70 dark:border-slate-800 flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              <span>安全隔离沙箱渲染（已禁用脚本、表单及同源权限）</span>
            </div>
            <iframe
              key={`${email.id}-${allowRemoteImages ? 'img' : 'noimg'}`}
              title="邮件 HTML 安全预览"
              sandbox="allow-popups allow-popups-to-escape-sandbox"
              srcDoc={srcDoc}
              className="w-full flex-1 border-0 bg-white"
            />
          </div>
        ) : effectiveTab === 'text' ? (
          <pre className="p-5 text-sm leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words font-sans">
            {email.body_text || '(纯文本正文为空)'}
          </pre>
        ) : (
          <pre className="p-5 text-xs leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-all font-mono">
            {email.raw_message || '(无原始邮件内容)'}
          </pre>
        )}
      </div>
    </div>
  );
}
