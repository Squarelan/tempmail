import type { ThemeMode } from '../types/api';

export interface AppearancePreset {
  id: string;
  label: string;
  accent: string;
  lightRgb: string;
  darkRgb: string;
  swatchLight: string;
  swatchDark: string;
}

export const APPEARANCE_PRESETS: AppearancePreset[] = [
  {
    id: 'classic-blue-black',
    label: '经典蓝黑',
    accent: '#4f46e5',
    lightRgb: '255, 255, 255',
    darkRgb: '15, 23, 42',
    swatchLight: '#eef2ff',
    swatchDark: '#0f172a',
  },
  {
    id: 'pure-black',
    label: '极简纯黑',
    accent: '#3b82f6',
    lightRgb: '255, 255, 255',
    darkRgb: '10, 10, 12',
    swatchLight: '#ffffff',
    swatchDark: '#0a0a0c',
  },
  {
    id: 'graphite-gray',
    label: '石墨深灰',
    accent: '#6366f1',
    lightRgb: '248, 250, 252',
    darkRgb: '24, 24, 28',
    swatchLight: '#f4f4f5',
    swatchDark: '#18181c',
  },
  {
    id: 'warm-black',
    label: '琥珀暖黑',
    accent: '#d97706',
    lightRgb: '255, 251, 245',
    darkRgb: '28, 20, 16',
    swatchLight: '#faf7f2',
    swatchDark: '#1c1410',
  },
  {
    id: 'cool-black',
    label: '冰川冷黑',
    accent: '#0891b2',
    lightRgb: '244, 250, 253',
    darkRgb: '11, 24, 34',
    swatchLight: '#f0f9ff',
    swatchDark: '#0b1822',
  },
];

export interface AppearanceSettings {
  mode: ThemeMode;
  preset: string;
  glass: boolean;
  glassLightOpacity: number; // 0.05 ~ 0.95
  glassDarkOpacity: number;  // 0.05 ~ 0.95
  glassBlur: number;         // 0 ~ 32 (px)
  glassSaturation: number;   // 80 ~ 200 (%)
  wallpaperEnabled: boolean;
  wallpaperUrl: string;
  wallpaperBrightness: number; // 20 ~ 100 (%)
  wallpaperBlur: number;       // 0 ~ 24 (px)
}

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  mode: 'system',
  preset: 'classic-blue-black',
  glass: true,
  glassLightOpacity: 0.18,
  glassDarkOpacity: 0.20,
  glassBlur: 12,
  glassSaturation: 140,
  wallpaperEnabled: false,
  wallpaperUrl: '',
  wallpaperBrightness: 75,
  wallpaperBlur: 5,
};

const STORAGE_KEY = 'tm_appearance_v1';
const LEGACY_THEME_KEY = 'tm_theme';

function clamp(n: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalizeAppearance(raw: unknown): AppearanceSettings {
  const base = { ...DEFAULT_APPEARANCE };
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;

  if (r.mode === 'light' || r.mode === 'dark' || r.mode === 'system') {
    base.mode = r.mode;
  }
  if (typeof r.preset === 'string' && APPEARANCE_PRESETS.some((p) => p.id === r.preset)) {
    base.preset = r.preset;
  }
  if (typeof r.glass === 'boolean') {
    base.glass = r.glass;
  }
  if (r.glassLightOpacity !== undefined) {
    const v = Number(r.glassLightOpacity);
    base.glassLightOpacity = clamp(v > 1 ? v / 100 : v, 0.05, 0.95, DEFAULT_APPEARANCE.glassLightOpacity);
  }
  if (r.glassDarkOpacity !== undefined) {
    const v = Number(r.glassDarkOpacity);
    base.glassDarkOpacity = clamp(v > 1 ? v / 100 : v, 0.05, 0.95, DEFAULT_APPEARANCE.glassDarkOpacity);
  }
  if (r.glassBlur !== undefined) {
    base.glassBlur = Math.round(clamp(Number(r.glassBlur), 0, 32, DEFAULT_APPEARANCE.glassBlur));
  }
  if (r.glassSaturation !== undefined) {
    base.glassSaturation = Math.round(clamp(Number(r.glassSaturation), 80, 200, DEFAULT_APPEARANCE.glassSaturation));
  }
  if (typeof r.wallpaperEnabled === 'boolean') {
    base.wallpaperEnabled = r.wallpaperEnabled;
  }
  if (typeof r.wallpaperUrl === 'string') {
    base.wallpaperUrl = r.wallpaperUrl.trim();
  }
  if (r.wallpaperBrightness !== undefined) {
    base.wallpaperBrightness = Math.round(clamp(Number(r.wallpaperBrightness), 20, 100, DEFAULT_APPEARANCE.wallpaperBrightness));
  }
  if (r.wallpaperBlur !== undefined) {
    base.wallpaperBlur = Math.round(clamp(Number(r.wallpaperBlur), 0, 24, DEFAULT_APPEARANCE.wallpaperBlur));
  }

  return base;
}

export function loadAppearance(): AppearanceSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalizeAppearance(JSON.parse(raw));
  } catch {
    // ignore storage errors
  }
  try {
    const legacy = localStorage.getItem(LEGACY_THEME_KEY);
    if (legacy === 'light' || legacy === 'dark' || legacy === 'system') {
      return { ...DEFAULT_APPEARANCE, mode: legacy };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_APPEARANCE };
}

export function saveAppearance(s: AppearanceSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    localStorage.setItem(LEGACY_THEME_KEY, s.mode);
  } catch {
    // ignore
  }
}

export function isAppearanceModified(s: AppearanceSettings): boolean {
  return (
    s.mode !== DEFAULT_APPEARANCE.mode ||
    s.preset !== DEFAULT_APPEARANCE.preset ||
    s.glass !== DEFAULT_APPEARANCE.glass ||
    Math.abs(s.glassLightOpacity - DEFAULT_APPEARANCE.glassLightOpacity) > 0.001 ||
    Math.abs(s.glassDarkOpacity - DEFAULT_APPEARANCE.glassDarkOpacity) > 0.001 ||
    s.glassBlur !== DEFAULT_APPEARANCE.glassBlur ||
    s.glassSaturation !== DEFAULT_APPEARANCE.glassSaturation ||
    s.wallpaperEnabled !== DEFAULT_APPEARANCE.wallpaperEnabled ||
    s.wallpaperUrl !== DEFAULT_APPEARANCE.wallpaperUrl ||
    s.wallpaperBrightness !== DEFAULT_APPEARANCE.wallpaperBrightness ||
    s.wallpaperBlur !== DEFAULT_APPEARANCE.wallpaperBlur
  );
}

export function resolveEffectiveDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

function isSafeWallpaperUrl(url: string): boolean {
  return /^https?:\/\/[^\s"'()<>]+$/i.test(url.trim());
}

export function applyAppearanceToDOM(s: AppearanceSettings): boolean {
  const dark = resolveEffectiveDark(s.mode);
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  root.classList.toggle('ds-no-glass', !s.glass);
  root.style.colorScheme = dark ? 'dark' : 'light';

  const preset = APPEARANCE_PRESETS.find((p) => p.id === s.preset) ?? APPEARANCE_PRESETS[0];
  const surfaceRgb = dark ? preset.darkRgb : preset.lightRgb;
  const activeAlpha = s.glass ? (dark ? s.glassDarkOpacity : s.glassLightOpacity) : 0.96;
  const navAlpha = s.glass ? Math.min(0.92, activeAlpha) : 0.96;
  const cardAlpha = s.glass ? activeAlpha : 0.96;
  const menuAlpha = s.glass ? Math.min(0.92, Math.max(activeAlpha + 0.36, 0.56)) : 0.98;
  const subAlpha = s.glass ? Math.max(0.08, Math.min(0.85, activeAlpha * 0.9)) : 0.92;
  const inputAlpha = s.glass ? Math.max(0.14, Math.min(0.88, activeAlpha + 0.14)) : 0.96;

  root.style.setProperty('--ds-surface-rgb', surfaceRgb);
  root.style.setProperty('--ds-accent', preset.accent);
  root.style.setProperty('--ds-nav-alpha', navAlpha.toFixed(2));
  root.style.setProperty('--ds-card-alpha', cardAlpha.toFixed(2));
  root.style.setProperty('--ds-menu-alpha', menuAlpha.toFixed(2));
  root.style.setProperty('--ds-sub-alpha', subAlpha.toFixed(2));
  root.style.setProperty('--ds-input-alpha', inputAlpha.toFixed(2));
  root.style.setProperty('--ds-blur-val', `${s.glass ? s.glassBlur : 0}px`);
  root.style.setProperty('--ds-menu-blur-val', `${s.glass ? Math.max(s.glassBlur, 16) : 0}px`);
  root.style.setProperty('--ds-sat-val', `${s.glass ? s.glassSaturation : 100}%`);

  // 自定义壁纸层管理
  let wpEl = document.getElementById('ds-wallpaper-layer');
  const useWallpaper = s.wallpaperEnabled && isSafeWallpaperUrl(s.wallpaperUrl);
  root.classList.toggle('ds-has-wallpaper', useWallpaper);
  if (useWallpaper) {
    if (!wpEl) {
      wpEl = document.createElement('div');
      wpEl.id = 'ds-wallpaper-layer';
      document.body.prepend(wpEl);
    }
    wpEl.style.backgroundImage = `url("${s.wallpaperUrl.replace(/"/g, '%22')}")`;
    wpEl.style.filter = `brightness(${s.wallpaperBrightness}%) blur(${s.wallpaperBlur}px)`;
  } else if (wpEl) {
    wpEl.remove();
  }

  return dark;
}
