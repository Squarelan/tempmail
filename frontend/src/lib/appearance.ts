import type { PublicSettings, ThemeMode } from '../types/api';

export interface AppearancePreset {
  id: string;
  label: string;
  brandColor: string;
  surfaceColor: string;
  surfaceColorDark: string;
}

export const APPEARANCE_PRESETS: AppearancePreset[] = [
  { id: 'vercel-black',       label: '极简纯黑', brandColor: '#3b82f6', surfaceColor: '#ffffff', surfaceColorDark: '#0a0a0a' },
  { id: 'graphite-gray',      label: '石墨深灰', brandColor: '#8b949e', surfaceColor: '#f4f4f5', surfaceColorDark: '#171717' },
  { id: 'classic-blue-black', label: '经典蓝黑', brandColor: '#3b82f6', surfaceColor: '#f8fafc', surfaceColorDark: '#0f172a' },
  { id: 'warm-black',         label: '暖黑',     brandColor: '#f59e0b', surfaceColor: '#faf7f2', surfaceColorDark: '#1a1210' },
  { id: 'cool-black',         label: '冷黑',     brandColor: '#06b6d4', surfaceColor: '#f3f8fb', surfaceColorDark: '#0b1820' },
];

export interface AppearanceSettings {
  mode: ThemeMode;
  preset: string;
  glass: boolean;
  glassBlur: number;         // 0 ~ 32 (px)
  glassLightOpacity: number; // 0.05 ~ 1.00
  glassDarkOpacity: number;  // 0.05 ~ 1.00
  glassSaturation: number;   // 80 ~ 200 (%)
  wallpaperEnabled: boolean;
  wallpaperUrl: string;
  wallpaperBrightness: number; // 20 ~ 100 (%)
  wallpaperBlur: number;       // 0 ~ 24 (px)
}

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  mode: 'system',
  preset: 'vercel-black',
  glass: true,
  glassBlur: 8,
  glassLightOpacity: 0.18,
  glassDarkOpacity: 0.20,
  glassSaturation: 100,
  wallpaperEnabled: false,
  wallpaperUrl: '',
  wallpaperBrightness: 75,
  wallpaperBlur: 5,
};

const STORAGE_KEY = 'tm_appearance_v2';
const LEGACY_THEME_KEY = 'tm_theme';

// ===== 精确色值与 Lab 亮度推导（由表面色自动推导对比度合理的页面背景色） =====
function normHex(hex: string): string {
  const t = String(hex || '').trim();
  if (!/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(t)) return '';
  if (t.length === 4) return ('#' + t[1] + t[1] + t[2] + t[2] + t[3] + t[3]).toLowerCase();
  return t.toLowerCase();
}

function hexToRgb(hex: string): [number, number, number] | null {
  const t = normHex(hex);
  if (!t) return null;
  return [parseInt(t.slice(1, 3), 16), parseInt(t.slice(3, 5), 16), parseInt(t.slice(5, 7), 16)];
}

function rgbToHex(rgb: [number, number, number]): string {
  return (
    '#' +
    rgb
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
  );
}

function rgbStr(rgb: [number, number, number]): string {
  return rgb.map((v) => Math.round(v)).join(', ');
}

function rgbToHsl([r0, g0, b0]: [number, number, number]) {
  const r = r0 / 255;
  const g = g0 / 255;
  const b = b0 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
}

function hue2rgb(p: number, q: number, t0: number): number {
  let t = t0;
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

function hslToRgb({ h, s, l }: { h: number; s: number; l: number }): [number, number, number] {
  const hh = (((h % 360) + 360) % 360) / 360;
  const ss = Math.max(0, Math.min(100, s)) / 100;
  const ll = Math.max(0, Math.min(100, l)) / 100;
  if (ss === 0) return [ll * 255, ll * 255, ll * 255];
  const q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss;
  const p = 2 * ll - q;
  return [hue2rgb(p, q, hh + 1 / 3) * 255, hue2rgb(p, q, hh) * 255, hue2rgb(p, q, hh - 1 / 3) * 255];
}

function clampSurface(hex: string, kind: 'light' | 'dark'): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return '';
  const lim = kind === 'light' ? { minL: 92, maxL: 100, maxS: 55 } : { minL: 4, maxL: 18, maxS: 50 };
  const hsl = rgbToHsl(rgb);
  hsl.l = Math.min(Math.max(hsl.l, lim.minL), lim.maxL);
  hsl.s = Math.min(hsl.s, lim.maxS);
  return rgbToHex(hslToRgb(hsl));
}

function labL(rgb: [number, number, number]): number {
  const lin = (v: number) => {
    const r = v / 255;
    return r <= 0.04045 ? r / 12.92 : Math.pow((r + 0.055) / 1.055, 2.4);
  };
  const y = 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
}

function mixRgb(a: [number, number, number], b: [number, number, number], w: number): [number, number, number] {
  const s = Math.max(0, Math.min(1, w));
  return [a[0] * s + b[0] * (1 - s), a[1] * s + b[1] * (1 - s), a[2] * s + b[2] * (1 - s)];
}

export function deriveSurfaceVars(surfaceLight: string, surfaceDark: string): Record<string, string> {
  const out: Record<string, string> = {};
  const sl = clampSurface(surfaceLight, 'light');
  const rl = hexToRgb(sl);
  if (sl && rl) {
    out['--ds-surface'] = sl;
    out['--ds-surface-rgb'] = rgbStr(rl);
    out['--ds-bg-light'] = rgbToHex(mixRgb([15, 23, 42], rl, 0.03));
  }
  const rd = hexToRgb(clampSurface(surfaceDark, 'dark'));
  if (!rl && !rd) return out;
  const o: [number, number, number] = rd || mixRgb(rl!, [10, 10, 10], 0.26);
  const l: [number, number, number] = rd ? mixRgb(rd, [0, 0, 0], 0.7) : [0, 0, 0];
  const u: [number, number, number] = labL(o) - labL(l) >= 1.5 ? l : [0, 0, 0];
  out['--ds-surface-dark'] = rgbToHex(o);
  out['--ds-surface-dark-rgb'] = rgbStr(o);
  out['--ds-bg-dark'] = rgbToHex(u);
  out['--ds-bg-dark-rgb'] = rgbStr(u);
  return out;
}

function clamp(n: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalizeAppearance(raw: unknown, fallback: AppearanceSettings = DEFAULT_APPEARANCE): AppearanceSettings {
  const base: AppearanceSettings = { ...fallback };
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;

  if (r.mode === 'light' || r.mode === 'dark' || r.mode === 'system') base.mode = r.mode;
  if (typeof r.preset === 'string' && APPEARANCE_PRESETS.some((p) => p.id === r.preset)) base.preset = r.preset;
  if (typeof r.glass === 'boolean') base.glass = r.glass;
  if (r.glassBlur !== undefined) base.glassBlur = Math.round(clamp(Number(r.glassBlur), 0, 32, fallback.glassBlur));
  if (r.glassLightOpacity !== undefined) {
    const v = Number(r.glassLightOpacity);
    base.glassLightOpacity = Number(clamp(v > 1 ? v / 100 : v, 0.05, 1, fallback.glassLightOpacity).toFixed(2));
  }
  if (r.glassDarkOpacity !== undefined) {
    const v = Number(r.glassDarkOpacity);
    base.glassDarkOpacity = Number(clamp(v > 1 ? v / 100 : v, 0.05, 1, fallback.glassDarkOpacity).toFixed(2));
  }
  if (r.glassSaturation !== undefined) {
    base.glassSaturation = Math.round(clamp(Number(r.glassSaturation), 80, 200, fallback.glassSaturation));
  }
  if (typeof r.wallpaperEnabled === 'boolean') base.wallpaperEnabled = r.wallpaperEnabled;
  if (typeof r.wallpaperUrl === 'string') base.wallpaperUrl = r.wallpaperUrl.trim();
  if (r.wallpaperBrightness !== undefined) {
    base.wallpaperBrightness = Math.round(clamp(Number(r.wallpaperBrightness), 20, 100, fallback.wallpaperBrightness));
  }
  if (r.wallpaperBlur !== undefined) {
    base.wallpaperBlur = Math.round(clamp(Number(r.wallpaperBlur), 0, 24, fallback.wallpaperBlur));
  }
  return base;
}

export function appearanceFromPublicSettings(pub: Partial<PublicSettings>): AppearanceSettings {
  return normalizeAppearance(
    {
      preset: pub.ui_theme_preset,
      glass: typeof pub.ui_glass_enabled === 'boolean' ? pub.ui_glass_enabled : undefined,
      glassBlur: pub.ui_glass_blur !== '' && pub.ui_glass_blur !== undefined ? Number(pub.ui_glass_blur) : undefined,
      glassLightOpacity:
        pub.ui_glass_light_opacity !== '' && pub.ui_glass_light_opacity !== undefined
          ? Number(pub.ui_glass_light_opacity)
          : undefined,
      glassDarkOpacity:
        pub.ui_glass_dark_opacity !== '' && pub.ui_glass_dark_opacity !== undefined
          ? Number(pub.ui_glass_dark_opacity)
          : undefined,
      glassSaturation:
        pub.ui_glass_saturation !== '' && pub.ui_glass_saturation !== undefined
          ? Number(pub.ui_glass_saturation)
          : undefined,
      wallpaperEnabled: typeof pub.ui_wallpaper_enabled === 'boolean' ? pub.ui_wallpaper_enabled : undefined,
      wallpaperUrl: pub.ui_wallpaper_url,
      wallpaperBrightness:
        pub.ui_wallpaper_brightness !== '' && pub.ui_wallpaper_brightness !== undefined
          ? Number(pub.ui_wallpaper_brightness)
          : undefined,
      wallpaperBlur:
        pub.ui_wallpaper_blur !== '' && pub.ui_wallpaper_blur !== undefined ? Number(pub.ui_wallpaper_blur) : undefined,
    },
    DEFAULT_APPEARANCE,
  );
}

export function hasLocalAppearanceOverride(): boolean {
  try {
    return Boolean(localStorage.getItem(STORAGE_KEY));
  } catch {
    return false;
  }
}

export function loadLocalAppearance(fallback: AppearanceSettings = DEFAULT_APPEARANCE): AppearanceSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalizeAppearance(JSON.parse(raw), fallback);
  } catch {
    // ignore
  }
  try {
    const legacy = localStorage.getItem(LEGACY_THEME_KEY);
    if (legacy === 'light' || legacy === 'dark' || legacy === 'system') {
      return { ...fallback, mode: legacy };
    }
  } catch {
    // ignore
  }
  return { ...fallback };
}

export function saveLocalAppearance(s: AppearanceSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    localStorage.setItem(LEGACY_THEME_KEY, s.mode);
  } catch {
    // ignore
  }
}

export function clearLocalAppearance(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(LEGACY_THEME_KEY);
  } catch {
    // ignore
  }
}

export function isAppearanceModified(s: AppearanceSettings, baseline: AppearanceSettings = DEFAULT_APPEARANCE): boolean {
  return (
    s.mode !== baseline.mode ||
    s.preset !== baseline.preset ||
    s.glass !== baseline.glass ||
    s.glassBlur !== baseline.glassBlur ||
    Math.abs(s.glassLightOpacity - baseline.glassLightOpacity) > 0.001 ||
    Math.abs(s.glassDarkOpacity - baseline.glassDarkOpacity) > 0.001 ||
    s.glassSaturation !== baseline.glassSaturation ||
    s.wallpaperEnabled !== baseline.wallpaperEnabled ||
    s.wallpaperUrl !== baseline.wallpaperUrl ||
    s.wallpaperBrightness !== baseline.wallpaperBrightness ||
    s.wallpaperBlur !== baseline.wallpaperBlur
  );
}

export function resolveEffectiveDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

function isSafeWallpaperUrl(url: string): boolean {
  const trimmed = url.trim();
  return /^https?:\/\/[^\s"'()<>]+$/i.test(trimmed) || /^\/[^\s"'()<>]+$/i.test(trimmed);
}

export function applyAppearanceToDOM(s: AppearanceSettings): boolean {
  const dark = resolveEffectiveDark(s.mode);
  const html = document.documentElement;
  html.classList.toggle('dark', dark);
  html.setAttribute('data-glass', s.glass ? 'on' : 'off');
  html.style.colorScheme = dark ? 'dark' : 'light';

  const preset = APPEARANCE_PRESETS.find((p) => p.id === s.preset) ?? APPEARANCE_PRESETS[0];
  const derived = deriveSurfaceVars(preset.surfaceColor, preset.surfaceColorDark);
  const root = html.style;

  root.setProperty('--ds-accent', preset.brandColor);
  root.setProperty('--accent-color', preset.brandColor);
  const ar = hexToRgb(preset.brandColor) || [59, 130, 246];
  root.setProperty('--accent-rgb', rgbStr(ar));
  root.setProperty('--accent-light-color', `rgba(${ar[0]}, ${ar[1]}, ${ar[2]}, ${dark ? 0.16 : 0.12})`);

  Object.entries(derived).forEach(([k, v]) => root.setProperty(k, v));

  root.setProperty('--glass-blur', `${Math.max(0, s.glassBlur)}px`);
  root.setProperty('--glass-saturation', `${Math.max(80, s.glassSaturation)}%`);
  root.setProperty('--glass-light-opacity', String(s.glassLightOpacity));
  root.setProperty('--glass-dark-opacity', String(s.glassDarkOpacity));

  const useWallpaper = s.wallpaperEnabled && isSafeWallpaperUrl(s.wallpaperUrl);
  if (useWallpaper) {
    html.setAttribute('data-wallpaper', 'image');
    const safeUrl = s.wallpaperUrl.trim().replace(/["\\]/g, '\\$&');
    root.setProperty('--wallpaper-image', `url("${safeUrl}")`);
    const br = (Math.max(20, Math.min(100, s.wallpaperBrightness)) / 100).toFixed(2);
    const wb = Math.max(0, Math.min(24, s.wallpaperBlur));
    root.setProperty('--wallpaper-filter', `brightness(${br}) blur(${wb}px)`);
  } else {
    html.removeAttribute('data-wallpaper');
    root.removeProperty('--wallpaper-image');
    root.removeProperty('--wallpaper-filter');
  }

  const mc = document.getElementById('metaThemeColor') as HTMLMetaElement | null;
  if (mc) {
    mc.content = dark ? derived['--ds-bg-dark'] || '#000000' : derived['--ds-bg-light'] || '#f8f8f9';
  }

  return dark;
}
