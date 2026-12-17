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
 * - 默认渲染与主题 --accent-color 联动的高清矢量信封图标。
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
  const boxCls = isLarge ? 'h-12 w-12 rounded-xl' : 'h-7 w-7 rounded-lg';

  if (logoUrl && !imgFailed) {
    return (
      <img
        src={logoUrl}
        alt={title}
        onError={() => setImgFailed(true)}
        className={`${boxCls} object-cover border shrink-0 ${className}`}
        style={{ borderColor: 'var(--border-color)' }}
      />
    );
  }

  const trimmed = (logoText ?? '').trim();
  const isCustomText = trimmed.length > 0 && trimmed.toUpperCase() !== 'TM';

  return (
    <div
      className={`${boxCls} text-white flex items-center justify-center shrink-0 select-none ${className}`}
      style={{ backgroundColor: 'var(--accent-color)' }}
      aria-hidden="true"
    >
      {isCustomText ? (
        <span className={`font-bold tracking-tight leading-none ${isLarge ? 'text-base' : 'text-[11px]'}`}>
          {trimmed.slice(0, 2)}
        </span>
      ) : (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className={isLarge ? 'h-6 w-6' : 'h-4 w-4'}
          xmlns="http://www.w3.org/2000/svg"
        >
          <rect
            x="2.75"
            y="4.75"
            width="18.5"
            height="14.5"
            rx="3"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M4 6.5L11.08 11.81C11.63 12.22 12.37 12.22 12.92 11.81L20 6.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </div>
  );
}
