import { useState } from 'react';
import { Eye, EyeOff, KeyRound, Terminal } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { maskApiKey } from '../lib/utils';
import { CopyButton } from '../components/ui/CopyButton';

type LangTab = 'curl' | 'javascript' | 'python' | 'go';

export function ApiDocsPage() {
  const { apiKey } = useAuth();
  const [revealKey, setRevealKey] = useState(false);
  const [includeRealKey, setIncludeRealKey] = useState(false);
  const [lang, setLang] = useState<LangTab>('curl');

  const origin = window.location.origin;
  const tokenStr = includeRealKey && apiKey ? apiKey : '<YOUR_API_KEY>';

  const snippets: Record<LangTab, string> = {
    curl: `# 1. 一键创建临时邮箱（自动应用默认域名或随机域名）
curl -X POST "${origin}/api/mailboxes" \\
  -H "Authorization: Bearer ${tokenStr}" \\
  -H "Content-Type: application/json" \\
  -d '{}'

# 2. 在通配域名下按词库自动分配子域
curl -X POST "${origin}/api/mailboxes" \\
  -H "Authorization: Bearer ${tokenStr}" \\
  -H "Content-Type: application/json" \\
  -d '{"address":"verify","domain":"*.example.com","auto_subdomain":true,"subdomain_mode":"wordlist"}'

# 3. 查询收件箱邮件列表（响应含自动提取的 verification_code）
curl "${origin}/api/mailboxes/<MAILBOX_ID>/emails" \\
  -H "Authorization: Bearer ${tokenStr}"`,

    javascript: `const BASE = "${origin}";
const API_KEY = "${tokenStr}";

// 创建邮箱
const { mailbox } = await fetch(\`\${BASE}/api/mailboxes\`, {
  method: "POST",
  headers: {
    "Authorization": \`Bearer \${API_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ permanent: false }),
}).then(r => r.json());

console.log("Address:", mailbox.full_address);

// 轮询收件箱
const { data: emails } = await fetch(\`\${BASE}/api/mailboxes/\${mailbox.id}/emails\`, {
  headers: { "Authorization": \`Bearer \${API_KEY}\` },
}).then(r => r.json());
console.log(emails);`,

    python: `import requests

BASE = "${origin}"
HEADERS = {"Authorization": "Bearer ${tokenStr}"}

# 创建临时邮箱
resp = requests.post(f"{BASE}/api/mailboxes", json={}, headers=HEADERS, timeout=10)
resp.raise_for_status()
mailbox = resp.json()["mailbox"]
print("Created:", mailbox["full_address"])

# 获取邮件列表（含自动提取的验证码字段 verification_code）
emails = requests.get(
    f"{BASE}/api/mailboxes/{mailbox['id']}/emails",
    headers=HEADERS,
    timeout=10,
).json()["data"]
for m in emails:
    print(m["subject"], "-> code:", m.get("verification_code"))`,

    go: `req, _ := http.NewRequest("POST", "${origin}/api/mailboxes", strings.NewReader("{}"))
req.Header.Set("Authorization", "Bearer ${tokenStr}")
req.Header.Set("Content-Type", "application/json")

resp, err := http.DefaultClient.Do(req)
if err != nil {
    log.Fatal(err)
}
defer resp.Body.Close()`,
  };

  return (
    <div className="h-full overflow-y-auto p-5 sm:p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">API 与个人密钥</h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            所有受保护接口统一使用 <code className="text-indigo-600 dark:text-indigo-400">Authorization: Bearer &lt;token&gt;</code> 鉴权
          </p>
        </div>

        {/* 个人 API Key 卡片 */}
        <div className="rounded-2xl ds-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <KeyRound className="h-4 w-4 text-indigo-500" />
              <span>我的 API Key</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setRevealKey((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {revealKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                <span>{revealKey ? '隐藏' : '显示'}</span>
              </button>
              <CopyButton text={apiKey} label="复制 Key" />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 font-mono text-xs break-all text-slate-800 dark:text-slate-200">
            {revealKey ? apiKey : maskApiKey(apiKey)}
          </div>
        </div>

        {/* 代码示例 */}
        <div className="rounded-2xl ds-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5">
              <Terminal className="h-4 w-4 text-indigo-500 mr-1" />
              {(['curl', 'javascript', 'python', 'go'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setLang(t)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium uppercase cursor-pointer transition-colors ${
                    lang === t
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeRealKey}
                  onChange={(e) => setIncludeRealKey(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>填入我的真实 Key</span>
              </label>
              <CopyButton text={snippets[lang]} label="复制代码" />
            </div>
          </div>

          <pre className="p-4 text-xs leading-relaxed font-mono overflow-x-auto bg-slate-950 text-slate-100">
            {snippets[lang]}
          </pre>
        </div>

        {/* 端点速查 */}
        <div className="rounded-2xl ds-card overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-white">
            常用接口速查
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {[
              ['GET', '/public/settings', '获取公开站点设置与默认域名'],
              ['POST', '/public/register', '注册账号（需开启公开注册，受 IP 限速）'],
              ['GET', '/api/me', '查看当前用户信息、邮箱数与永久配额'],
              ['GET', '/api/domains', '获取可用域名池列表'],
              ['POST', '/api/domains/submit', '自助提交域名进入 MX 自动验证'],
              ['POST', '/api/mailboxes', '创建临时/永久/通配子域邮箱，或认领 Catch-all'],
              ['GET', '/api/mailboxes', '列出我的邮箱（含邮件计数）'],
              ['GET', '/api/mailboxes/:id/emails', '列出邮箱内邮件（含 verification_code）'],
              ['GET', '/api/mailboxes/:id/emails/:email_id', '读取单封邮件全文与原始 EML'],
            ].map(([method, path, desc]) => (
              <div key={path + method} className="px-4 py-2.5 flex flex-wrap items-center gap-3">
                <span
                  className={`px-2 py-0.5 rounded font-mono font-semibold text-[11px] ${
                    method === 'POST'
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  }`}
                >
                  {method}
                </span>
                <code className="font-mono text-slate-800 dark:text-slate-200">{path}</code>
                <span className="text-slate-500 dark:text-slate-400 sm:ml-auto">{desc}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
