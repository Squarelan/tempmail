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
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { APPEARANCE_PRESETS } from '../lib/appearance';
import { AppearanceMenu } from './AppearanceMenu';
import { BrandLogo } from './BrandLogo';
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
  { id: 'workspace', label: '工作台', icon: <Mail className="h-4 w-4" /> },
  { id: 'domains', label: '域名与 DNS', icon: <Globe className="h-4 w-4" /> },
  { id: 'api-docs', label: 'API 文档', icon: <BookOpen className="h-4 w-4" /> },
];

const ADMIN_NAV: NavItem[] = [
  { id: 'admin-overview', label: '系统概览', icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: 'admin-catchall', label: 'Catch-all 中心', icon: <Inbox className="h-4 w-4" /> },
  { id: 'admin-accounts', label: '账户管理', icon: <Users className="h-4 w-4" /> },
  { id: 'admin-domains', label: '域名池运维', icon: <Globe className="h-4 w-4" /> },
  { id: 'admin-settings', label: '系统设置', icon: <Settings className="h-4 w-4" /> },
];

export function AppShell({ page, onNavigate, children }: AppShellProps) {
  const { account, publicSettings, appearance, effectiveDark, updateAppearance, logout } = useAuth();
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const adminRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (adminRef.current && !adminRef.current.contains(target)) {
        setAdminMenuOpen(false);
      }
      if (userRef.current && !userRef.current.contains(target)) {
        setUserMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAdminMenuOpen(false);
        setUserMenuOpen(false);
        setMobileSheetOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const isAdminPage = page.startsWith('admin-');

  const go = (id: NavPage) => {
    onNavigate(id);
    setAdminMenuOpen(false);
    setUserMenuOpen(false);
    setMobileSheetOpen(false);
  };

  return (
    <div className="relative h-screen w-full overflow-hidden">
      {/* ===== 1:1 固定悬浮毛玻璃顶栏（.ds-nav-bg 独立兄弟层，绝不阻断 .ds-menu 的 backdrop-filter） ===== */}
      <header
        className="ds-nav"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div className="ds-nav-bg" aria-hidden="true" />
        <div className="relative z-10 h-14 md:h-16 max-w-[1680px] mx-auto px-3 sm:px-6 flex items-center justify-between gap-3">
          {/* 左侧：品牌标识 */}
          <button
            type="button"
            onClick={() => go('workspace')}
            className="flex items-center gap-2.5 min-w-0 shrink-0 cursor-pointer"
          >
            <BrandLogo
              logoUrl={publicSettings.site_logo_url}
              logoText={publicSettings.site_logo}
              title={publicSettings.site_title}
              size="sm"
            />
            <div className="text-left min-w-0">
              <div className="font-semibold text-[15px] tracking-tight ds-text leading-tight truncate">
                {publicSettings.site_title}
              </div>
              <div className="hidden xl:block text-[11px] ds-text-subtle truncate max-w-[220px]">
                {publicSettings.site_subtitle}
              </div>
            </div>
          </button>

          {/* 中间：桌面端导航 */}
          <nav className="hidden md:flex items-center gap-1">
            {MAIN_NAV.map((item) => {
              const active = page === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => go(item.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium transition-colors cursor-pointer"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--accent-light-color)',
                          color: 'var(--accent-color)',
                        }
                      : { color: 'var(--secondary-text-color)' }
                  }
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}

            {account?.is_admin && (
              <div className="relative" ref={adminRef}>
                <button
                  type="button"
                  onClick={() => setAdminMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium transition-colors cursor-pointer"
                  style={
                    isAdminPage
                      ? {
                          backgroundColor: 'var(--accent-light-color)',
                          color: 'var(--accent-color)',
                        }
                      : { color: 'var(--secondary-text-color)' }
                  }
                >
                  <Shield className="h-4 w-4" />
                  <span>管理中心</span>
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${adminMenuOpen ? 'rotate-180' : ''}`} />
                </button>

                {adminMenuOpen && (
                  <div className="ds-menu absolute left-0 mt-1.5 w-48 p-1.5 animate-fade-in z-50">
                    {ADMIN_NAV.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        data-active={page === item.id}
                        onClick={() => go(item.id)}
                        className="ds-menu-item"
                      >
                        {item.icon}
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </nav>

          {/* 右侧：外观下拉 + 用户菜单（桌面） / 汉堡抽屉（移动） */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="hidden md:flex items-center gap-1.5">
              <AppearanceMenu />

              <div className="relative" ref={userRef}>
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium ds-btn-glass cursor-pointer"
                  aria-label="账户菜单"
                >
                  <span className="max-w-[110px] truncate font-medium ds-text">{account?.username}</span>
                  {account?.is_admin && (
                    <span
                      className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                      style={{
                        backgroundColor: 'var(--accent-light-color)',
                        color: 'var(--accent-color)',
                      }}
                    >
                      ADMIN
                    </span>
                  )}
                  <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                </button>

                {userMenuOpen && (
                  <div className="ds-menu absolute right-0 mt-1.5 w-48 p-1.5 animate-fade-in z-50">
                    <div className="px-2.5 py-2 border-b mb-1" style={{ borderColor: 'var(--divider-color)' }}>
                      <div className="text-xs font-semibold ds-text truncate">{account?.username}</div>
                      <div className="text-[11px] ds-text-subtle">
                        {account?.is_admin ? '系统管理员' : '普通用户'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        logout();
                      }}
                      className="ds-menu-item text-rose-500 hover:text-rose-500"
                    >
                      <LogOut className="h-4 w-4" />
                      <span>退出登录</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* 移动端右上角 40×40 折叠按钮（1:1 唤起底部 .ds-nav-sheet） */}
            <button
              type="button"
              onClick={() => setMobileSheetOpen(true)}
              className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg ds-text hover:bg-[var(--hover-bg-color)] cursor-pointer"
              aria-label="打开菜单"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* 可选全局公告条（悬浮于顶栏正下方） */}
      {publicSettings.announcement && (
        <div
          className="fixed left-0 right-0 z-30 border-b px-4 py-1.5 top-14 md:top-16"
          style={{
            backgroundColor: 'var(--accent-light-color)',
            borderColor: 'var(--divider-color)',
          }}
        >
          <div className="max-w-[1680px] mx-auto flex items-center gap-2 text-xs ds-text">
            <span
              className="inline-block h-1.5 w-1.5 rounded-full shrink-0"
              style={{ backgroundColor: 'var(--accent-color)' }}
            />
            <span className="truncate">{publicSettings.announcement}</span>
          </div>
        </div>
      )}

      {/* 主内容区域占满整屏，滚动时卡片直接从固定顶栏与底栏下方滑过产生真毛玻璃透视 */}
      <main className="h-full w-full overflow-hidden">{children}</main>

      {/* 1:1 固定悬浮毛玻璃底栏 */}
      <footer className="ds-footer fixed bottom-0 left-0 right-0 z-30 px-4 py-1.5 text-[11px] hidden sm:flex items-center justify-between">
        <span>{publicSettings.site_title} · 临时邮箱平台</span>
        <span className="font-mono">
          {publicSettings.smtp_hostname ? `MX · ${publicSettings.smtp_hostname}` : 'SMTP 仅收信隔离架构'}
        </span>
      </footer>

      {/* 1:1 移动端底部弹出抽屉 (.ds-nav-sheet) */}
      {mobileSheetOpen && (
        <div className="ds-sheet-backdrop md:hidden" onClick={() => setMobileSheetOpen(false)}>
          <div className="ds-nav-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b" style={{ borderColor: 'var(--divider-color)' }}>
              <div className="flex items-center gap-2.5 min-w-0">
                <BrandLogo
                  logoUrl={publicSettings.site_logo_url}
                  logoText={publicSettings.site_logo}
                  title={publicSettings.site_title}
                  size="sm"
                />
                <span className="font-semibold text-[15px] ds-text truncate">{publicSettings.site_title}</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center ds-text-muted hover:bg-[var(--hover-bg-color)] cursor-pointer"
                aria-label="关闭菜单"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div
              className="overflow-y-auto px-3 py-2 space-y-3"
              style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
            >
              {/* 导航 */}
              <div>
                <div className="px-2.5 py-1 text-[11px] font-semibold ds-text-subtle">导航</div>
                {MAIN_NAV.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    data-active={page === item.id}
                    onClick={() => go(item.id)}
                    className="ds-menu-item min-h-[42px]"
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>

              {account?.is_admin && (
                <div>
                  <div className="px-2.5 py-1 text-[11px] font-semibold ds-text-subtle">管理中心</div>
                  {ADMIN_NAV.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      data-active={page === item.id}
                      onClick={() => go(item.id)}
                      className="ds-menu-item min-h-[42px]"
                    >
                      {item.icon}
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* 外观与毛玻璃 */}
              <div className="pt-1 border-t space-y-2.5" style={{ borderColor: 'var(--divider-color)' }}>
                <div className="px-2.5 text-[11px] font-semibold ds-text-subtle">外观与毛玻璃</div>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg ds-pill-track">
                  {(
                    [
                      { id: 'light' as ThemeMode, label: '日间', icon: <Sun className="h-3.5 w-3.5" /> },
                      { id: 'dark' as ThemeMode, label: '夜间', icon: <Moon className="h-3.5 w-3.5" /> },
                      { id: 'system' as ThemeMode, label: '系统', icon: <Monitor className="h-3.5 w-3.5" /> },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => updateAppearance({ mode: m.id })}
                      className={`h-9 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        appearance.mode === m.id ? 'ds-pill-active' : 'ds-text-muted'
                      }`}
                    >
                      {m.icon}
                      <span>{m.label}</span>
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between px-2.5 py-1">
                  <div className="flex items-center gap-2">
                    {APPEARANCE_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        aria-checked={appearance.preset === p.id}
                        title={p.label}
                        onClick={() => updateAppearance({ preset: p.id })}
                        className="ds-swatch"
                        style={{ width: '1.65rem', height: '1.65rem' }}
                      >
                        <span style={{ backgroundColor: effectiveDark ? p.surfaceColorDark : p.surfaceColor }} />
                        <span style={{ backgroundColor: effectiveDark ? '#000000' : '#f1f5f9' }} />
                        <span style={{ backgroundColor: p.brandColor }} />
                      </button>
                    ))}
                  </div>
                  <div className="inline-flex items-center gap-2 text-xs ds-text-muted">
                    <Sparkles className="h-3.5 w-3.5" />
                    <button
                      type="button"
                      role="switch"
                      aria-checked={appearance.glass}
                      onClick={() => updateAppearance({ glass: !appearance.glass })}
                      className="ds-switch"
                    />
                  </div>
                </div>
              </div>

              {/* 账号与退出 */}
              <div className="pt-2 border-t flex items-center justify-between px-2.5" style={{ borderColor: 'var(--divider-color)' }}>
                <div className="text-xs ds-text-muted truncate">
                  {account?.username} · {account?.is_admin ? '管理员' : '普通用户'}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileSheetOpen(false);
                    logout();
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-rose-500 hover:bg-[var(--hover-bg-color)] cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>退出</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
