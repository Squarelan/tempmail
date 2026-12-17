import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Image as ImageIcon,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { APPEARANCE_PRESETS, isAppearanceModified } from '../lib/appearance';
import type { ThemeMode } from '../types/api';

interface AppearanceMenuProps {
  compact?: boolean;
}

export function AppearanceMenu({ compact = false }: AppearanceMenuProps) {
  const { appearance, effectiveDark, updateAppearance, resetAppearance } = useAuth();
  const [open, setOpen] = useState(false);
  const [showWallpaper, setShowWallpaper] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const modeIcon =
    appearance.mode === 'dark' ? (
      <Moon className="h-4 w-4" />
    ) : appearance.mode === 'light' ? (
      <Sun className="h-4 w-4" />
    ) : (
      <Monitor className="h-4 w-4" />
    );

  const modeLabel =
    appearance.mode === 'dark' ? '深色' : appearance.mode === 'light' ? '浅色' : '系统';

  const modified = isAppearanceModified(appearance);
  const activeOpacityPct = Math.round(
    (effectiveDark ? appearance.glassDarkOpacity : appearance.glassLightOpacity) * 100,
  );

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-800 dark:text-slate-100 ds-btn-glass cursor-pointer"
        title="外观与毛玻璃设置"
      >
        {modeIcon}
        {!compact && <span className="hidden sm:inline">{modeLabel}</span>}
        <ChevronDown className={`h-3.5 w-3.5 opacity-70 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="ds-menu absolute right-0 mt-2 w-[300px] sm:w-[320px] rounded-2xl p-3.5 space-y-3.5 animate-fade-in z-50 text-xs">
          {/* 头部 */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
              <Palette className="h-3.5 w-3.5 text-indigo-500" />
              <span>外观与毛玻璃设置</span>
            </div>
            {modified && (
              <button
                type="button"
                onClick={resetAppearance}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>恢复默认</span>
              </button>
            )}
          </div>

          {/* 1. 明暗模式 */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl ds-pill-track">
            {(
              [
                { id: 'light' as ThemeMode, label: '浅色', icon: <Sun className="h-3.5 w-3.5" /> },
                { id: 'dark' as ThemeMode, label: '深色', icon: <Moon className="h-3.5 w-3.5" /> },
                { id: 'system' as ThemeMode, label: '系统', icon: <Monitor className="h-3.5 w-3.5" /> },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => updateAppearance({ mode: m.id })}
                className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                  appearance.mode === m.id
                    ? 'ds-pill-active text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            ))}
          </div>

          {/* 2. 主题配色预设 */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">主题预设</div>
            <div className="grid grid-cols-5 gap-1.5">
              {APPEARANCE_PRESETS.map((p) => {
                const active = appearance.preset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => updateAppearance({ preset: p.id })}
                    title={p.label}
                    className={`flex flex-col items-center gap-1 p-1.5 rounded-xl border transition-all cursor-pointer ${
                      active
                        ? 'border-indigo-500 bg-indigo-500/12 dark:bg-indigo-500/20'
                        : 'border-transparent hover:bg-slate-900/5 dark:hover:bg-white/8'
                    }`}
                  >
                    <span
                      className="h-5 w-5 rounded-full border border-white/60 dark:border-white/25 shadow-xs relative overflow-hidden"
                      style={{
                        background: `linear-gradient(135deg, ${effectiveDark ? p.swatchDark : p.swatchLight} 45%, ${p.accent} 45%)`,
                      }}
                    />
                    <span className="text-[10px] text-slate-700 dark:text-slate-200 truncate w-full text-center">
                      {p.label.slice(0, 2)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. 毛玻璃效果实时滑块 */}
          <div className="p-2.5 rounded-xl ds-subcard space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                <span>毛玻璃效果</span>
              </div>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {appearance.glass ? '已开启' : '已关闭'}
                </span>
                <input
                  type="checkbox"
                  checked={appearance.glass}
                  onChange={(e) => updateAppearance({ glass: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                />
              </label>
            </div>

            {appearance.glass && (
              <div className="space-y-2.5 pt-1 border-t border-slate-900/8 dark:border-white/10">
                {/* 浅色透明度 */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={!effectiveDark ? 'font-semibold text-indigo-600 dark:text-indigo-300' : 'text-slate-500 dark:text-slate-400'}>
                      浅色透明度{!effectiveDark ? '（当前）' : ''}
                    </span>
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                      {Math.round(appearance.glassLightOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={95}
                    step={1}
                    value={Math.round(appearance.glassLightOpacity * 100)}
                    onChange={(e) => updateAppearance({ glassLightOpacity: Number(e.target.value) / 100 })}
                    className="w-full ds-range"
                  />
                </div>

                {/* 深色透明度 */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={effectiveDark ? 'font-semibold text-indigo-600 dark:text-indigo-300' : 'text-slate-500 dark:text-slate-400'}>
                      深色透明度{effectiveDark ? '（当前）' : ''}
                    </span>
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                      {Math.round(appearance.glassDarkOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={95}
                    step={1}
                    value={Math.round(appearance.glassDarkOpacity * 100)}
                    onChange={(e) => updateAppearance({ glassDarkOpacity: Number(e.target.value) / 100 })}
                    className="w-full ds-range"
                  />
                </div>

                {/* 模糊度 Blur */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-600 dark:text-slate-300">模糊度（Blur）</span>
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                      {appearance.glassBlur}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={32}
                    step={1}
                    value={appearance.glassBlur}
                    onChange={(e) => updateAppearance({ glassBlur: Number(e.target.value) })}
                    className="w-full ds-range"
                  />
                </div>

                {/* 饱和度 Saturation */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-600 dark:text-slate-300">色彩饱和度</span>
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                      {appearance.glassSaturation}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={80}
                    max={200}
                    step={5}
                    value={appearance.glassSaturation}
                    onChange={(e) => updateAppearance({ glassSaturation: Number(e.target.value) })}
                    className="w-full ds-range"
                  />
                </div>

                {/* 快捷透明度档位 */}
                <div className="flex items-center gap-1 pt-0.5">
                  {[
                    { label: '极致通透', pct: 12 },
                    { label: '默认 18/20', pct: effectiveDark ? 20 : 18 },
                    { label: '平衡', pct: 35 },
                    { label: '厚磨砂', pct: 60 },
                  ].map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      onClick={() =>
                        updateAppearance(
                          effectiveDark
                            ? { glassDarkOpacity: q.pct / 100 }
                            : { glassLightOpacity: q.pct / 100 },
                        )
                      }
                      className={`flex-1 py-1 rounded-lg text-[10px] font-medium border transition-colors cursor-pointer ${
                        activeOpacityPct === q.pct
                          ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                          : 'border-slate-900/8 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-white/40 dark:hover:bg-white/10'
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 4. 自定义壁纸（可折叠） */}
          <div className="p-2.5 rounded-xl ds-subcard space-y-2">
            <button
              type="button"
              onClick={() => setShowWallpaper((v) => !v)}
              className="w-full flex items-center justify-between text-left cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                <ImageIcon className="h-3.5 w-3.5 text-sky-500" />
                <span>自定义背景壁纸</span>
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {appearance.wallpaperEnabled && appearance.wallpaperUrl ? '已启用' : showWallpaper ? '收起' : '展开'}
              </span>
            </button>

            {showWallpaper && (
              <div className="space-y-2.5 pt-1.5 border-t border-slate-900/8 dark:border-white/10">
                <label className="flex items-center justify-between text-[11px] cursor-pointer">
                  <span className="text-slate-600 dark:text-slate-300">启用自定义图片背景</span>
                  <input
                    type="checkbox"
                    checked={appearance.wallpaperEnabled}
                    onChange={(e) => updateAppearance({ wallpaperEnabled: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                  />
                </label>
                <input
                  type="url"
                  value={appearance.wallpaperUrl}
                  onChange={(e) => updateAppearance({ wallpaperUrl: e.target.value })}
                  placeholder="https://example.com/wallpaper.jpg"
                  className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-mono ds-input"
                />
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-slate-500 dark:text-slate-400">
                      <span>亮度</span>
                      <span className="font-mono">{appearance.wallpaperBrightness}%</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={100}
                      value={appearance.wallpaperBrightness}
                      onChange={(e) => updateAppearance({ wallpaperBrightness: Number(e.target.value) })}
                      className="w-full ds-range"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-slate-500 dark:text-slate-400">
                      <span>模糊</span>
                      <span className="font-mono">{appearance.wallpaperBlur}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={24}
                      value={appearance.wallpaperBlur}
                      onChange={(e) => updateAppearance({ wallpaperBlur: Number(e.target.value) })}
                      className="w-full ds-range"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
