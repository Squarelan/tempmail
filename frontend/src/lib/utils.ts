export function isWildcardDomain(domain: string): boolean {
  return domain.trim().toLowerCase().startsWith('*.');
}

export function getWildcardBaseDomain(domain: string): string {
  return domain.trim().toLowerCase().replace(/^\*\./, '');
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return '—';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '—';
  const diffSec = Math.floor((Date.now() - t) / 1000);
  if (diffSec < 10) return '刚刚';
  if (diffSec < 60) return `${diffSec} 秒前`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小时前`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay} 天前`;
  return formatDateTime(iso);
}

export function getRemainingInfo(createdAt: string, expiresAt?: string | null, isPermanent?: boolean): {
  label: string;
  percent: number;
  urgent: boolean;
  expired: boolean;
} {
  if (isPermanent || !expiresAt) {
    return { label: '永久有效', percent: 100, urgent: false, expired: false };
  }
  const now = Date.now();
  const exp = new Date(expiresAt).getTime();
  const created = new Date(createdAt).getTime();
  const remMs = exp - now;
  if (remMs <= 0) {
    return { label: '已过期', percent: 0, urgent: true, expired: true };
  }
  const totalMs = Math.max(exp - created, 60_000);
  const percent = Math.max(2, Math.min(100, Math.round((remMs / totalMs) * 100)));
  const mins = Math.floor(remMs / 60_000);
  const secs = Math.floor((remMs % 60_000) / 1000);
  const label = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
  return { label, percent, urgent: remMs < 5 * 60_000, expired: false };
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function maskApiKey(key: string): string {
  if (!key || key.length <= 12) return '••••••••';
  return `${key.slice(0, 8)}••••••••${key.slice(-4)}`;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }
}

export function extractSenderDisplay(sender: string): { name: string; initial: string } {
  const cleaned = (sender || '未知发件人').trim();
  const match = cleaned.match(/^"?([^"<]+)"?\s*</);
  const name = (match ? match[1] : cleaned).trim() || cleaned;
  const initial = name.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, '').slice(0, 1).toUpperCase() || '?';
  return { name, initial };
}

export function extractCodeClientFallback(subject?: string, bodyText?: string): string {
  const source = `${subject || ''}\n${bodyText || ''}`;
  const kw = source.match(
    /(?:验证码|校验码|动态码|安全码|verification\s*code|security\s*code|passcode|otp|code\s*(?:is|:))\s*[:：#\-]?\s*([0-9]{4,8})\b/i,
  );
  return kw ? kw[1] : '';
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
