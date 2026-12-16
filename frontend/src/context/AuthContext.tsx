import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getStoredApiKey, setStoredApiKey } from '../lib/api';
import type { MeAccount, PublicSettings, ThemeMode } from '../types/api';

const THEME_STORAGE = 'tm_theme';

const DEFAULT_PUBLIC: PublicSettings = {
  registration_open: false,
  site_title: 'TempMail',
  site_logo: 'TM',
  site_logo_url: '',
  site_subtitle: '临时邮箱服务 · 安全隔离 · 按需分配',
  default_domain: '',
  smtp_server_ip: '',
  smtp_hostname: '',
  announcement: '',
  mailbox_renew_minutes: 30,
  mailbox_max_ttl_minutes: 1440,
  apikey_login_enabled: true,
  oauth_github_enabled: false,
  oauth_linuxdo_enabled: false,
};

interface AuthContextValue {
  apiKey: string;
  account: MeAccount | null;
  loading: boolean;
  publicSettings: PublicSettings;
  theme: ThemeMode;
  effectiveDark: boolean;
  setTheme: (mode: ThemeMode) => void;
  login: (key: string) => Promise<MeAccount>;
  logout: () => void;
  refreshMe: () => Promise<void>;
  refreshPublicSettings: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function resolveDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [apiKey, setApiKey] = useState<string>(() => getStoredApiKey());
  const [account, setAccount] = useState<MeAccount | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [publicSettings, setPublicSettings] = useState<PublicSettings>(DEFAULT_PUBLIC);
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem(THEME_STORAGE);
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'system';
  });
  const [effectiveDark, setEffectiveDark] = useState<boolean>(() => resolveDark(theme));

  const applyThemeDom = useCallback((mode: ThemeMode) => {
    const dark = resolveDark(mode);
    setEffectiveDark(dark);
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  }, []);

  useEffect(() => {
    applyThemeDom(theme);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (theme === 'system') applyThemeDom('system');
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [theme, applyThemeDom]);

  const setTheme = useCallback((mode: ThemeMode) => {
    localStorage.setItem(THEME_STORAGE, mode);
    setThemeState(mode);
  }, []);

  const refreshPublicSettings = useCallback(async () => {
    try {
      const pub = await api.publicSettings();
      const merged = {
        ...DEFAULT_PUBLIC,
        ...pub,
        site_title: pub.site_title?.trim() || DEFAULT_PUBLIC.site_title,
        site_logo: pub.site_logo?.trim() || DEFAULT_PUBLIC.site_logo,
        site_subtitle: pub.site_subtitle?.trim() || DEFAULT_PUBLIC.site_subtitle,
      };
      setPublicSettings(merged);
      document.title = `${merged.site_title} — 临时邮箱工作台`;
    } catch {
      // 保持默认值
    }
  }, []);

  const refreshMe = useCallback(async () => {
    const key = getStoredApiKey();
    if (!key) {
      setAccount(null);
      return;
    }
    try {
      const me = await api.me(key);
      setAccount(me);
    } catch {
      setStoredApiKey('');
      setApiKey('');
      setAccount(null);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      // 处理 OAuth 回调哈希中的一次性兑换码（不暴露永久 API Key）
      const hash = window.location.hash || '';
      const oauthMatch = hash.match(/oauth_code=([^&]+)/);
      if (oauthMatch?.[1]) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        try {
          const res = await api.exchangeOAuthCode(decodeURIComponent(oauthMatch[1]));
          if (res.api_key) {
            setStoredApiKey(res.api_key);
            setApiKey(res.api_key);
          }
        } catch {
          // 兑换失败则落回登录页
        }
      }

      await Promise.all([refreshPublicSettings(), refreshMe()]);
      if (mounted) setLoading(false);
    })();
    return () => {
      mounted = false;
    };
  }, [refreshPublicSettings, refreshMe]);

  const login = useCallback(async (rawKey: string) => {
    const trimmed = rawKey.trim();
    const me = await api.me(trimmed);
    setStoredApiKey(trimmed);
    setApiKey(trimmed);
    setAccount(me);
    return me;
  }, []);

  const logout = useCallback(() => {
    setStoredApiKey('');
    setApiKey('');
    setAccount(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        apiKey,
        account,
        loading,
        publicSettings,
        theme,
        effectiveDark,
        setTheme,
        login,
        logout,
        refreshMe,
        refreshPublicSettings,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
