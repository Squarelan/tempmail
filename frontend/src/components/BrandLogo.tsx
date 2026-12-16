import { useState } from 'react';

interface BrandLogoProps {
  logoUrl?: string;
  logoText?: string;
  title?: string;
  size?: 'sm' | 'lg';
  className?: string;
}

/**
 * 统一品牌矢量图标组件：
 * - 若配置了 site_logo_url 且加载成功，显示自定义图片；
 * - 若管理员自定义了非默认文字（非空且非 "TM"），显示精致文字徽标；
 * - 默认渲染与浏览器 Favicon 一致的高清矢量信封图标（带玻璃高光边框）。
 */
export function BrandLogo({
  logoUrl,
  logoText,
  title = 'TempMail',
  size = 'sm',
  className = '',
}: BrandLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const isLarge = size === 'lg';
  const boxCls = isLarge
    ? 'h-13 w-13 rounded-2xl shadow-lg shadow-indigo-500/25'
    : 'h-8 w-8 rounded-[9px] shadow-sm shadow-indigo-500/25';

  if (logoUrl && !imgFailed) {
    return (
      <img
        src={logoUrl}
        alt={title}
        onError={() => setImgFailed(true)}
        className={`${boxCls} object-cover border border-white/40 dark:border-white/15 shrink-0 ${className}`}
      />
    );
  }

  const trimmed = (logoText ?? '').trim();
  const isCustomText = trimmed.length > 0 && trimmed.toUpperCase() !== 'TM';

  return (
    <div
      className={`${boxCls} bg-gradient-to-br from-indigo-500 via-blue-500 to-sky-500 text-white flex items-center justify-center ring-1 ring-inset ring-white/25 shrink-0 select-none ${className}`}
      aria-hidden="true"
    >
      {isCustomText ? (
        <span className={`font-bold tracking-tight leading-none ${isLarge ? 'text-lg' : 'text-xs'}`}>
          {trimmed.slice(0, 2)}
        </span>
      ) : (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className={isLarge ? 'h-7 w-7' : 'h-[18px] w-[18px]'}
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect
            x="2.75"
            y="4.75"
            width="18.5"
            height="14.5"
            rx="3"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path
            d="M4 6.5L11.08 11.81C11.63 12.22 12.37 12.22 12.92 11.81L20 6.5"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </div>
  );
}
