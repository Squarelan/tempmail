import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  Globe,
  Inbox,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Monitor,
  Moon,
  Settings,
  Shield,
  Sun,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { NavPage, ThemeMode } from '../types/api';

interface AppShellProps {
  page: NavPage;
  onNavigate: (page: NavPage) => void;
  children: React.ReactNode;
}

interface NavItem {
  id: NavPage;
  label: string;
  icon: React.ReactNode;
}

const MAIN_NAV: NavItem[] = [
  { id: 'workspace', label: '邮箱工作台', icon: <Mail className="h-4 w-4" /> },
  { id: 'domains', label: '域名与 DNS', icon: <Globe className="h-4 w-4" /> },
  { id: 'api-docs', label: 'API 与密钥', icon: <BookOpen className="h-4 w-4" /> },
];

const ADMIN_NAV: NavItem[] = [
  { id: 'admin-overview', label: '系统概览', icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: 'admin-catchall', label: 'Catch-all 中心', icon: <Inbox className="h-4 w-4" /> },
  { id: 'admin-accounts', label: '账户管理', icon: <Users className="h-4 w-4" /> },
  { id: 'admin-domains', label: '域名运维', icon: <Shield className="h-4 w-4" /> },
  { id: 'admin-settings', label: '系统设置', icon: <Settings className="h-4 w-4" /> },
];

export function AppShell({ page, onNavigate, children }: AppShellProps) {
  const { account, publicSettings, theme, setTheme, logout } = useAuth();
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const [rightMenuOpen, setRightMenuOpen] = useState(false);

  const adminRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (adminRef.current && !adminRef.current.contains(target)) {
        setAdminMenuOpen(false);
      }
      if (rightRef.current && !rightRef.current.contains(target)) {
        setRightMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const cycleTheme = () => {
    const order: ThemeMode[] = ['system', 'light', 'dark'];
    setTheme(order[(order.indexOf(theme) + 1) % order.length]);
  };

  const themeIcon =
    theme === 'dark' ? (
      <Moon className="h-4 w-4" />
    ) : theme === 'light' ? (
      <Sun className="h-4 w-4" />
    ) : (
      <Monitor className="h-4 w-4" />
    );

  const themeLabel = theme === 'dark' ? '深色' : theme === 'light' ? '浅色' : '系统';
  const isAdminPage = page.startsWith('admin-');

  const go = (id: NavPage) => {
    onNavigate(id);
    setAdminMenuOpen(false);
    setRightMenuOpen(false);
  };

  return (
    <div className="flex flex-col h-screen overflow-hidden">
      {/* ===== DStatus 统一顶部 3.5rem 毛玻璃导航栏（含 iOS Safe Area） ===== */}
      <header
        className="ds-nav-bg sticky top-0 z-30 shrink-0"
        style={{
          paddingTop: 'env(safe-area-inset-top)',
          height: 'calc(3.5rem + env(safe-area-inset-top))',
        }}
      >
        <div className="h-14 max-w-[1680px] mx-auto px-3 sm:px-5 flex items-center justify-between gap-3">
          {/* 左侧：品牌标识（绝不换行） */}
          <button
            type="button"
            onClick={() => go('workspace')}
            className="flex items-center gap-2.5 min-w-0 shrink-0 cursor-pointer group"
          >
            {publicSettings.site_logo_url ? (
              <img
                src={publicSettings.site_logo_url}
                alt={publicSettings.site_title}
                className="h-8 w-8 rounded-xl object-cover shadow-sm border border-white/40 dark:border-white/15 shrink-0"
              />
            ) : (
              <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-indigo-500 to-sky-500 text-white font-bold text-xs flex items-center justify-center shadow-sm shadow-indigo-500/25 shrink-0">
                {publicSettings.site_logo.slice(0, 2)}
              </div>
            )}
            <div className="text-left min-w-0">
              <div className="font-bold text-sm tracking-tight text-slate-900 dark:text-white leading-tight truncate">
                {publicSettings.site_title}
              </div>
              <div className="hidden xl:block text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                {publicSettings.site_subtitle}
              </div>
            </div>
          </button>

          {/* 中间：桌面端横向导航胶囊 */}
          <nav className="hidden md:flex items-center gap-1">
            {MAIN_NAV.map((item) => {
              const active = page === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => go(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                    active
                      ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/25'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-white/45 dark:hover:bg-white/10'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}

            {/* 管理员子菜单下拉（.ds-menu） */}
            {account?.is_admin && (
              <div className="relative" ref={adminRef}>
                <button
                  type="button"
                  onClick={() => setAdminMenuOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                    isAdminPage
                      ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/25'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-white/45 dark:hover:bg-white/10'
                  }`}
                >
                  <Shield className="h-4 w-4" />
                  <span>管理中心</span>
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${adminMenuOpen ? 'rotate-180' : ''}`} />
                </button>

                {adminMenuOpen && (
                  <div className="ds-menu absolute left-0 mt-2 w-48 rounded-2xl p-1.5 animate-fade-in z-50">
                    {ADMIN_NAV.map((item) => {
                      const active = page === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => go(item.id)}
                          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/10'
                          }`}
                        >
                          {item.icon}
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </nav>

          {/* 右侧：主题切换 + 用户菜单 / 移动端折叠下拉菜单（.ds-menu） */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={cycleTheme}
              title={`切换主题（当前：${themeLabel}）`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white/45 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              {themeIcon}
              <span className="hidden sm:inline">{themeLabel}</span>
            </button>

            <div className="relative" ref={rightRef}>
              <button
                type="button"
                onClick={() => setRightMenuOpen((v) => !v)}
                className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-800 dark:text-slate-100 bg-white/40 dark:bg-white/10 border border-white/50 dark:border-white/15 hover:bg-white/60 dark:hover:bg-white/15 transition-colors cursor-pointer"
                aria-label="打开菜单"
              >
                <span className="hidden sm:inline max-w-[110px] truncate font-semibold">
                  {account?.username}
                </span>
                {account?.is_admin && (
                  <span className="hidden sm:inline px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 text-amber-800 dark:text-amber-300">
                    ADMIN
                  </span>
                )}
                <Menu className="h-4 w-4 md:hidden" />
                <ChevronDown className="h-3.5 w-3.5 hidden md:block opacity-70" />
              </button>

              {rightMenuOpen && (
                <div className="ds-menu absolute right-0 mt-2 w-56 rounded-2xl p-1.5 animate-fade-in z-50">
                  <div className="px-3 py-2 border-b border-slate-900/10 dark:border-white/10 mb-1">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {account?.username}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {account?.is_admin ? '系统管理员' : '普通用户'}
                    </div>
                  </div>

                  {/* 移动端收纳全部主导航与管理菜单 */}
                  <div className="md:hidden space-y-0.5 pb-1 mb-1 border-b border-slate-900/10 dark:border-white/10">
                    {MAIN_NAV.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => go(item.id)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer ${
                          page === item.id
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/10'
                        }`}
                      >
                        {item.icon}
                        <span>{item.label}</span>
                      </button>
                    ))}
                    {account?.is_admin && (
                      <>
                        <div className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          管理中心
                        </div>
                        {ADMIN_NAV.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => go(item.id)}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer ${
                              page === item.id
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/10'
                            }`}
                          >
                            {item.icon}
                            <span>{item.label}</span>
                          </button>
                        ))}
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setRightMenuOpen(false);
                      logout();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>退出登录</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* 全局公告毛玻璃提示条 */}
      {publicSettings.announcement && (
        <div className="px-4 py-1.5 bg-indigo-500/12 dark:bg-indigo-500/18 border-b border-indigo-500/20 text-xs text-indigo-950 dark:text-indigo-200 shrink-0">
          <div className="max-w-[1680px] mx-auto flex items-center gap-2">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-indigo-500 shrink-0" />
            <span className="truncate">{publicSettings.announcement}</span>
          </div>
        </div>
      )}

      {/* 主内容区域 */}
      <main className="flex-1 min-h-0 overflow-hidden">{children}</main>

      {/* DStatus 统一轻量毛玻璃底栏 */}
      <footer className="ds-footer shrink-0 px-4 py-1.5 text-[11px] text-slate-600 dark:text-slate-400">
        <div className="max-w-[1680px] mx-auto flex items-center justify-between gap-2">
          <span className="truncate font-medium">
            {publicSettings.site_title} · DStatus Glass Console
          </span>
          <span className="hidden sm:inline opacity-80">
            LMTP + SSE 实时收信 · 零信任邮件沙箱
          </span>
        </div>
      </footer>
    </div>
  );
}
