import React, { useEffect, useState } from 'react';
import { DEFAULT_EVENT_LOGO } from '../services/presensiApi';
import { resolvePublicAsset } from '../utils/device';

interface BrandLogoProps {
  logoUrl?: string;
  alt?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  logoUrl,
  alt = 'Logo Wahdah Islamiyah Makassar',
  size = 'md',
}) => {
  const effectiveSrc = resolvePublicAsset(
    logoUrl && logoUrl.trim().length > 0 ? logoUrl.trim() : DEFAULT_EVENT_LOGO
  );
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [effectiveSrc]);

  const dimClass =
    size === 'sm'
      ? 'w-11 h-11 rounded-xl p-1'
      : size === 'lg'
        ? 'w-16 h-16 sm:w-[70px] sm:h-[70px] rounded-2xl p-1.5'
        : 'w-13 h-13 sm:w-14 sm:h-14 rounded-2xl p-1.5';

  if (effectiveSrc && !imgError) {
    return (
      <div
        className={`${dimClass} shrink-0 overflow-hidden bg-white border border-[#D7E7EC] shadow-sm flex items-center justify-center`}
      >
        <img
          src={effectiveSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`${dimClass} shrink-0 bg-[#F2F9FB] border border-[#CBE0E7] flex items-center justify-center`}
      aria-label={alt}
    >
      <svg viewBox="0 0 64 64" fill="none" className="w-[78%] h-[78%]" aria-hidden="true">
        <defs>
          <linearGradient id="logoRingGrad" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="55%" stopColor="#0F7B8E" />
            <stop offset="100%" stopColor="#F97316" />
          </linearGradient>
        </defs>
        <circle
          cx="32"
          cy="32"
          r="23"
          stroke="url(#logoRingGrad)"
          strokeWidth="3.8"
          strokeDasharray="110 34"
          strokeLinecap="round"
        />
        <path
          d="M22 33L29 40L43 24"
          stroke="url(#logoRingGrad)"
          strokeWidth="4.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};
