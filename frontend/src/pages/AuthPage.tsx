import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  UserPlus,
} from 'lucide-react';
import { api } from '../lib/api';
import { downloadTextFile } from '../lib/utils';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { CopyButton } from '../components/ui/CopyButton';
import type { ThemeMode } from '../types/api';

export function AuthPage() {
  const { publicSettings, theme, setTheme, login } = useAuth();
  const { toast } = useToast();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [usernameInput, setUsernameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [registered, setRegistered] = useState<{ username: string; apiKey: string } | null>(null);
  const [savedChecked, setSavedChecked] = useState(false);

  const cycleTheme = () => {
    const order: ThemeMode[] = ['system', 'light', 'dark'];
    setTheme(order[(order.indexOf(theme) + 1) % order.length]);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKeyInput.trim()) {
      toast('请输入 API Key', 'warn');
      return;
    }
    setSubmitting(true);
    try {
      await login(apiKeyInput);
      toast('登录成功', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'API Key 无效', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const u = usernameInput.trim();
    if (!/^[a-zA-Z0-9_-]{2,64}$/.test(u)) {
      toast('用户名须为 2-64 位字母、数字、下划线或连字符', 'warn');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.register(u, emailInput.trim());
      setRegistered({ username: res.username, apiKey: res.api_key });
      setSavedChecked(false);
      toast('账号注册成功，请立即妥善保存 API Key', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : '注册失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const enterAfterRegister = async () => {
    if (!registered) return;
    setSubmitting(true);
    try {
      await login(registered.apiKey);
    } catch (err) {
      toast(err instanceof Error ? err.message : '自动登录失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* DStatus 同款顶部毛玻璃栏 */}
      <header
        className="ds-nav-bg sticky top-0 z-20"
        style={{
          paddingTop: 'env(safe-area-inset-top)',
          height: 'calc(3.5rem + env(safe-area-inset-top))',
        }}
      >
        <div className="h-14 max-w-6xl mx-auto px-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {publicSettings.site_logo_url ? (
              <img
                src={publicSettings.site_logo_url}
                alt={publicSettings.site_title}
                className="h-8 w-8 rounded-xl object-cover shadow-sm border border-white/40 dark:border-white/15"
              />
            ) : (
              <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-indigo-500 to-sky-500 text-white font-bold text-xs flex items-center justify-center shadow-sm">
                {publicSettings.site_logo.slice(0, 2)}
              </div>
            )}
            <span className="font-bold text-sm text-slate-900 dark:text-white">{publicSettings.site_title}</span>
          </div>

          <button
            type="button"
            onClick={cycleTheme}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 bg-white/35 dark:bg-white/10 border border-white/50 dark:border-white/15 hover:bg-white/55 dark:hover:bg-white/15 cursor-pointer"
          >
            {theme === 'dark' ? <Moon className="h-3.5 w-3.5" /> : theme === 'light' ? <Sun className="h-3.5 w-3.5" /> : <Monitor className="h-3.5 w-3.5" />}
            <span>{theme === 'dark' ? '深色' : theme === 'light' ? '浅色' : '系统'}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md space-y-5">
          <div className="text-center space-y-2">
            {publicSettings.site_logo_url ? (
              <img
                src={publicSettings.site_logo_url}
                alt={publicSettings.site_title}
                className="mx-auto h-13 w-13 rounded-2xl object-cover shadow-lg border border-white/50 dark:border-white/15"
              />
            ) : (
              <div className="mx-auto h-13 w-13 rounded-2xl bg-gradient-to-br from-indigo-500 to-sky-500 text-white font-bold text-lg flex items-center justify-center shadow-lg shadow-indigo-500/25">
                {publicSettings.site_logo.slice(0, 2)}
              </div>
            )}
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {publicSettings.site_title}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">{publicSettings.site_subtitle}</p>
          </div>

          {/* DStatus 通透毛玻璃卡片 */}
          <div className="ds-card rounded-2xl p-6">
            {registered ? (
              <div className="space-y-4 animate-fade-in">
                <div className="flex items-center gap-2.5 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <span className="font-semibold text-base">注册成功，请保存您的 API Key</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  账号 <strong className="text-slate-900 dark:text-white">{registered.username}</strong> 已创建。该密钥是唯一登录凭证，丢失后需联系管理员重置。
                </p>

                <div className="p-3 rounded-xl ds-input space-y-2">
                  <div className="text-[11px] font-medium text-slate-400">API KEY</div>
                  <div className="font-mono text-xs break-all text-indigo-600 dark:text-indigo-400 select-all">
                    {registered.apiKey}
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <CopyButton text={registered.apiKey} label="复制密钥" className="bg-white/60 dark:bg-slate-800/80 border border-white/50 dark:border-white/10" />
                    <button
                      type="button"
                      onClick={() =>
                        downloadTextFile(
                          `tempmail-${registered.username}-key.txt`,
                          `TempMail Credentials\nUsername: ${registered.username}\nAPI Key: ${registered.apiKey}\n`,
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-white/60 dark:bg-slate-800/80 border border-white/50 dark:border-white/10 hover:bg-white/80 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>下载凭证</span>
                    </button>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={savedChecked}
                    onChange={(e) => setSavedChecked(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                  <span>我已妥善保存此 API Key</span>
                </label>

                <button
                  type="button"
                  disabled={!savedChecked || submitting}
                  onClick={enterAfterRegister}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-45 cursor-pointer transition-colors"
                >
                  <span>进入邮箱工作台</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <>
                {publicSettings.registration_open && (
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-900/5 dark:bg-white/5 mb-5 text-xs font-medium">
                    <button
                      type="button"
                      onClick={() => setMode('login')}
                      className={`py-2 rounded-lg transition-all cursor-pointer ${
                        mode === 'login'
                          ? 'bg-white/85 dark:bg-slate-800/90 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      API Key 登录
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('register')}
                      className={`py-2 rounded-lg transition-all cursor-pointer ${
                        mode === 'register'
                          ? 'bg-white/85 dark:bg-slate-800/90 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      注册新账号
                    </button>
                  </div>
                )}

                {mode === 'login' ? (
                  <form onSubmit={handleLogin} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                        API Key
                      </label>
                      <div className="relative">
                        <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <input
                          type={showKey ? 'text' : 'password'}
                          value={apiKeyInput}
                          onChange={(e) => setApiKeyInput(e.target.value)}
                          placeholder="粘贴您的 tm_... 密钥"
                          className="w-full pl-10 pr-10 py-2.5 rounded-xl text-sm font-mono ds-input"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => setShowKey((s) => !s)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          aria-label={showKey ? '隐藏密钥' : '显示密钥'}
                        >
                          {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 shadow-md shadow-indigo-600/25 cursor-pointer transition-colors"
                    >
                      <Lock className="h-4 w-4" />
                      <span>{submitting ? '验证中...' : '登录工作台'}</span>
                    </button>

                    {(publicSettings.oauth_github_enabled || publicSettings.oauth_linuxdo_enabled) && (
                      <div className="pt-2 space-y-2.5">
                        <div className="relative flex items-center justify-center">
                          <div className="border-t border-slate-900/10 dark:border-white/10 w-full" />
                          <span className="px-2.5 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                            或使用第三方账号快捷登录
                          </span>
                          <div className="border-t border-slate-900/10 dark:border-white/10 w-full" />
                        </div>
                        <div className="grid grid-cols-1 gap-2">
                          {publicSettings.oauth_github_enabled && (
                            <a
                              href="/public/oauth/github/start"
                              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold border border-white/60 dark:border-white/15 bg-white/50 dark:bg-white/8 text-slate-800 dark:text-slate-100 hover:bg-white/75 dark:hover:bg-white/14 transition-colors"
                            >
                              <span>使用 GitHub 登录</span>
                            </a>
                          )}
                          {publicSettings.oauth_linuxdo_enabled && (
                            <a
                              href="/public/oauth/linuxdo/start"
                              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold border border-indigo-400/40 dark:border-indigo-400/30 bg-indigo-500/12 dark:bg-indigo-500/20 text-indigo-800 dark:text-indigo-200 hover:bg-indigo-500/20 dark:hover:bg-indigo-500/30 transition-colors"
                            >
                              <span>使用 Linux DO Connect 登录</span>
                            </a>
                          )}
                        </div>
                      </div>
                    )}
                  </form>
                ) : (
                  <form onSubmit={handleRegister} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                        用户名
                      </label>
                      <input
                        type="text"
                        value={usernameInput}
                        onChange={(e) => setUsernameInput(e.target.value)}
                        placeholder="2-64 位字母、数字、下划线或连字符"
                        className="w-full px-3.5 py-2.5 rounded-xl text-sm ds-input"
                        autoFocus
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                        联系邮箱（可选）
                      </label>
                      <input
                        type="email"
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder="name@example.com（便于找回联系）"
                        className="w-full px-3.5 py-2.5 rounded-xl text-sm ds-input"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 shadow-md shadow-indigo-600/25 cursor-pointer transition-colors"
                    >
                      <UserPlus className="h-4 w-4" />
                      <span>{submitting ? '注册中...' : '创建账号并生成密钥'}</span>
                    </button>
                  </form>
                )}
              </>
            )}
          </div>

          <div className="flex items-center justify-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>Bearer Token 鉴权 · 邮件沙箱严格隔离 · 实时过期自动清理</span>
          </div>
        </div>
      </div>

      <footer className="ds-footer px-4 py-2 text-center text-[11px] text-slate-600 dark:text-slate-400">
        {publicSettings.site_title} · Unified DStatus Glass Console
      </footer>
    </div>
  );
}
