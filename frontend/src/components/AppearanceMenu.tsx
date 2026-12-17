import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Image as ImageIcon,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { APPEARANCE_PRESETS, isAppearanceModified } from '../lib/appearance';
import type { ThemeMode } from '../types/api';

export function AppearanceMenu() {
  const { appearance, defaultAppearance, effectiveDark, updateAppearance, resetAppearance } = useAuth();
  const [open, setOpen] = useState(false);
  const [showGlassDetail, setShowGlassDetail] = useState(false);
  const [showWallpaperInput, setShowWallpaperInput] = useState(false);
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

  const triggerIcon =
    appearance.mode === 'system' ? (
      <Monitor className="h-4 w-4" />
    ) : effectiveDark ? (
      <Moon className="h-4 w-4" />
    ) : (
      <Sun className="h-4 w-4" />
    );

  const modified = isAppearanceModified(appearance, defaultAppearance);
  const curOpacity = effectiveDark ? appearance.glassDarkOpacity : appearance.glassLightOpacity;

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        title="外观与毛玻璃设置"
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors hover:bg-[var(--hover-bg-color)]"
        style={{
          color: 'color-mix(in srgb, var(--accent-color) 54%, var(--secondary-text-color))',
        }}
      >
        {triggerIcon}
        <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="ds-menu absolute right-0 mt-1.5 w-[256px] max-w-[calc(100vw-2rem)] p-2 animate-fade-in z-50">
          {/* 1. 明暗模式（1:1 三行单选） */}
          <div className="space-y-0.5" role="group" aria-label="主题模式">
            {(
              [
                { id: 'light' as ThemeMode, label: '日间模式', icon: <Sun className="h-4 w-4 opacity-80" /> },
                { id: 'dark' as ThemeMode, label: '夜间模式', icon: <Moon className="h-4 w-4 opacity-80" /> },
                { id: 'system' as ThemeMode, label: '系统适配', icon: <Monitor className="h-4 w-4 opacity-80" /> },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                role="menuitemradio"
                aria-checked={appearance.mode === m.id}
                onClick={() => updateAppearance({ mode: m.id })}
                className="ds-menu-item"
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            ))}
          </div>

          <div className="my-1.5 h-px" style={{ backgroundColor: 'var(--divider-color)' }} />

          {/* 2. 5 套三竖条方形色块预设 */}
          <div className="px-2.5 py-1.5">
            <div className="flex items-center gap-1.5 mb-2 text-xs ds-text-muted">
              <Palette className="h-3.5 w-3.5" />
              <span>主题配色</span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap" role="radiogroup" aria-label="主题配色预设">
              {APPEARANCE_PRESETS.map((p) => {
                const c1 = effectiveDark ? p.surfaceColorDark : p.surfaceColor;
                const c2 = effectiveDark ? '#000000' : '#f1f5f9';
                const c3 = p.brandColor;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={appearance.preset === p.id}
                    aria-label={p.label}
                    title={p.label}
                    onClick={() => updateAppearance({ preset: p.id })}
                    className="ds-swatch"
                  >
                    <span style={{ backgroundColor: c1 }} />
                    <span style={{ backgroundColor: c2 }} />
                    <span style={{ backgroundColor: c3 }} />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="my-1.5 h-px" style={{ backgroundColor: 'var(--divider-color)' }} />

          {/* 3. 毛玻璃开关 + 实时透明度 / 模糊微调 */}
          <div className="px-2.5 py-1.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs ds-text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" />
                <span>毛玻璃</span>
              </span>
              <div className="flex items-center gap-2">
                {appearance.glass && (
                  <button
                    type="button"
                    onClick={() => setShowGlassDetail((v) => !v)}
                    className="inline-flex items-center gap-0.5 text-[11px] ds-text-subtle hover:ds-text cursor-pointer"
                    title="调节透明度与模糊度"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    <span className="font-mono">{Math.round(curOpacity * 100)}%</span>
                  </button>
                )}
                <button
                  type="button"
                  role="switch"
                  aria-checked={appearance.glass}
                  aria-label="切换毛玻璃效果"
                  onClick={() => updateAppearance({ glass: !appearance.glass })}
                  className="ds-switch"
                />
              </div>
            </div>

            {appearance.glass && showGlassDetail && (
              <div className="pt-1.5 space-y-2 border-t" style={{ borderColor: 'var(--divider-color)' }}>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] ds-text-muted">
                    <span>{effectiveDark ? '深色透明度' : '浅色透明度'}</span>
                    <span className="font-mono ds-text">{Math.round(curOpacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={95}
                    step={1}
                    value={Math.round(curOpacity * 100)}
                    onChange={(e) =>
                      updateAppearance(
                        effectiveDark
                          ? { glassDarkOpacity: Number(e.target.value) / 100 }
                          : { glassLightOpacity: Number(e.target.value) / 100 },
                      )
                    }
                    className="w-full ds-range"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] ds-text-muted">
                    <span>模糊度</span>
                    <span className="font-mono ds-text">{appearance.glassBlur}px</span>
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

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] ds-text-muted">
                    <span>饱和度</span>
                    <span className="font-mono ds-text">{appearance.glassSaturation}%</span>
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
              </div>
            )}
          </div>

          {/* 4. 壁纸开关与自定义地址 */}
          <div className="px-2.5 py-1.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs ds-text-muted">
              <button
                type="button"
                onClick={() => setShowWallpaperInput((v) => !v)}
                className="inline-flex items-center gap-1.5 hover:ds-text cursor-pointer"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>背景壁纸</span>
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={appearance.wallpaperEnabled}
                aria-label="切换背景壁纸"
                onClick={() => {
                  const next = !appearance.wallpaperEnabled;
                  updateAppearance({ wallpaperEnabled: next });
                  if (next && !appearance.wallpaperUrl) setShowWallpaperInput(true);
                }}
                className="ds-switch"
              />
            </div>

            {(showWallpaperInput || (appearance.wallpaperEnabled && !appearance.wallpaperUrl)) && (
              <div className="pt-1.5 space-y-2 border-t" style={{ borderColor: 'var(--divider-color)' }}>
                <input
                  type="url"
                  value={appearance.wallpaperUrl}
                  onChange={(e) => updateAppearance({ wallpaperUrl: e.target.value })}
                  placeholder="输入壁纸图片 URL (https://...)"
                  className="w-full px-2.5 py-1.5 rounded-md text-[11px] font-mono ds-input"
                />
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] ds-text-subtle">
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
                    <div className="flex justify-between text-[10px] ds-text-subtle">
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

          {modified && (
            <>
              <div className="my-1.5 h-px" style={{ backgroundColor: 'var(--divider-color)' }} />
              <button
                type="button"
                onClick={resetAppearance}
                className="w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] ds-text-subtle hover:ds-text hover:bg-[var(--hover-bg-color)] cursor-pointer transition-colors"
              >
                <RotateCcw className="h-3 w-3" />
                <span>恢复默认外观</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
