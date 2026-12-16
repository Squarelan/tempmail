import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyToClipboard } from '../../lib/utils';
import { useToast } from '../../context/ToastContext';

interface CopyButtonProps {
  text: string;
  label?: string;
  toastText?: string;
  className?: string;
  size?: 'xs' | 'sm';
  stopPropagation?: boolean;
}

export function CopyButton({
  text,
  label,
  toastText = '已复制到剪贴板',
  className = '',
  size = 'sm',
  stopPropagation = false,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();

  const handleCopy = async (e: React.MouseEvent) => {
    if (stopPropagation) e.stopPropagation();
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopied(true);
      toast(toastText, 'success');
      window.setTimeout(() => setCopied(false), 1600);
    } else {
      toast('复制失败，请手动复制', 'error');
    }
  };

  const iconCls = size === 'xs' ? 'h-3.5 w-3.5' : 'h-4 w-4';

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={label || '复制'}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg transition-colors cursor-pointer ${
        copied
          ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50'
          : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
      } ${label ? 'px-2.5 py-1 text-xs font-medium' : 'p-1.5'} ${className}`}
    >
      {copied ? <Check className={iconCls} /> : <Copy className={iconCls} />}
      {label && <span>{copied ? '已复制' : label}</span>}
    </button>
  );
}
