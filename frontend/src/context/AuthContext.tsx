import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getStoredApiKey, setStoredApiKey } from '../lib/api';
import {
  appearanceFromPublicSettings,
  applyAppearanceToDOM,
  clearLocalAppearance,
  DEFAULT_APPEARANCE,
  hasLocalAppearanceOverride,
  loadLocalAppearance,
  saveLocalAppearance,
  type AppearanceSettings,
} from '../lib/appearance';
import type { MeAccount, PublicSettings, ThemeMode } from '../types/api';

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
  appearance: AppearanceSettings;
  defaultAppearance: AppearanceSettings;
  setTheme: (mode: ThemeMode) => void;
  updateAppearance: (patch: Partial<AppearanceSettings>) => void;
  resetAppearance: () => void;
  login: (key: string) => Promise<MeAccount>;
  logout: () => void;
  refreshMe: () => Promise<void>;
  refreshPublicSettings: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [apiKey, setApiKey] = useState<string>(() => getStoredApiKey());
  const [account, setAccount] = useState<MeAccount | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [publicSettings, setPublicSettings] = useState<PublicSettings>(DEFAULT_PUBLIC);
  const [defaultAppearance, setDefaultAppearance] = useState<AppearanceSettings>(DEFAULT_APPEARANCE);
  const [appearance, setAppearance] = useState<AppearanceSettings>(() => loadLocalAppearance(DEFAULT_APPEARANCE));
  const [effectiveDark, setEffectiveDark] = useState<boolean>(() => applyAppearanceToDOM(loadLocalAppearance(DEFAULT_APPEARANCE)));

  useEffect(() => {
    setEffectiveDark(applyAppearanceToDOM(appearance));
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (appearance.mode === 'system') {
        setEffectiveDark(applyAppearanceToDOM(appearance));
      }
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [appearance]);

  const updateAppearance = useCallback((patch: Partial<AppearanceSettings>) => {
    setAppearance((prev) => {
      const next = { ...prev, ...patch };
      saveLocalAppearance(next);
      return next;
    });
  }, []);

  const resetAppearance = useCallback(() => {
    clearLocalAppearance();
    setAppearance({ ...defaultAppearance });
  }, [defaultAppearance]);

  const setTheme = useCallback(
    (mode: ThemeMode) => {
      updateAppearance({ mode });
    },
    [updateAppearance],
  );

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

      // 从服务端同步全站默认外观（若访客尚未在本地自定义，则直接应用全站默认外观与壁纸）
      const srvAppearance = appearanceFromPublicSettings(merged);
      setDefaultAppearance(srvAppearance);
      if (!hasLocalAppearanceOverride()) {
        setAppearance(srvAppearance);
      }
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
        theme: appearance.mode,
        effectiveDark,
        appearance,
        defaultAppearance,
        setTheme,
        updateAppearance,
        resetAppearance,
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
