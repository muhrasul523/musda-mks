import React from 'react';
import { motion } from 'motion/react';

export const SMOOTH_EASE = [0.22, 1, 0.36, 1] as const;

export const SmoothPageTransitionProps = {
  initial: { opacity: 0, y: 14, filter: 'blur(4px)' },
  animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
  exit: { opacity: 0, y: -10, filter: 'blur(4px)' },
  transition: { duration: 0.36, ease: SMOOTH_EASE },
};

/**
 * Animasi gelombang 3 titik lembut untuk tombol saat sedang memproses
 */
export const WaveDotsLoader: React.FC<{
  light?: boolean;
  size?: 'sm' | 'md';
}> = ({ light = true, size = 'sm' }) => {
  const dotClass = size === 'sm' ? 'w-1.5 h-1.5' : 'w-2 h-2';
  const colorClasses = light
    ? ['bg-white/95', 'bg-white/95', 'bg-white/95']
    : ['bg-[#10B981]', 'bg-[#0F7B8E]', 'bg-[#F97316]'];

  return (
    <span className="inline-flex items-center gap-1 shrink-0" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className={`${dotClass} rounded-full ${colorClasses[i]}`}
          animate={{
            y: [0, -4, 0],
            opacity: [0.45, 1, 0.45],
            scale: [0.85, 1.15, 0.85],
          }}
          transition={{
            duration: 0.78,
            repeat: Infinity,
            delay: i * 0.14,
            ease: 'easeInOut',
          }}
        />
      ))}
    </span>
  );
};

/**
 * Cincin orbital lembut untuk indikator loading konten/lokasi
 */
export const OrbitalPulseLoader: React.FC<{
  size?: 'sm' | 'md' | 'lg';
  label?: string;
}> = ({ size = 'md', label }) => {
  const boxSize =
    size === 'sm' ? 'w-5 h-5' : size === 'lg' ? 'w-11 h-11' : 'w-8 h-8';
  const dotSize =
    size === 'sm' ? 'w-1.5 h-1.5' : size === 'lg' ? 'w-3 h-3' : 'w-2.5 h-2.5';

  return (
    <div className="inline-flex flex-col items-center justify-center gap-2.5">
      <div className={`relative ${boxSize} flex items-center justify-center shrink-0`}>
        <motion.span
          className="absolute inset-0 rounded-full border-2 border-[#0F7B8E]/20 border-t-[#10B981] border-r-[#0F7B8E]"
          animate={{ rotate: 360 }}
          transition={{ duration: 1.05, repeat: Infinity, ease: 'linear' }}
        />
        <motion.span
          className="absolute inset-1 rounded-full border-2 border-transparent border-b-[#F97316]/85"
          animate={{ rotate: -360 }}
          transition={{ duration: 1.5, repeat: Infinity, ease: 'linear' }}
        />
        <motion.span
          className={`${dotSize} rounded-full bg-gradient-to-tr from-[#10B981] to-[#0F7B8E]`}
          animate={{ scale: [0.75, 1.15, 0.75], opacity: [0.6, 1, 0.6] }}
          transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
        />
      </div>
      {label ? (
        <motion.p
          initial={{ opacity: 0.5 }}
          animate={{ opacity: [0.6, 1, 0.6] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
          className="text-xs font-bold text-[#4C6B76]"
        >
          {label}
        </motion.p>
      ) : null}
    </div>
  );
};

/**
 * Garis progres shimmer lembut di tepi atas kartu saat sedang menyimpan/memeriksa
 */
export const ShimmerTopBar: React.FC<{ active: boolean }> = ({ active }) => {
  if (!active) return null;
  return (
    <div className="absolute top-0 left-0 right-0 h-1 overflow-hidden rounded-t-2xl bg-[#E3F0F4] pointer-events-none z-20">
      <motion.div
        className="h-full w-2/5 rounded-full bg-gradient-to-r from-[#10B981] via-[#0F7B8E] to-[#F97316]"
        initial={{ x: '-100%' }}
        animate={{ x: '260%' }}
        transition={{ duration: 1.25, repeat: Infinity, ease: 'easeInOut' }}
      />
    </div>
  );
};

/**
 * Skeleton shimmer tabel yang halus agar perpindahan filter sesi di Admin tidak patah/cut
 */
export const TableSkeletonLoader: React.FC<{ rows?: number; label?: string }> = ({
  rows = 5,
  label = 'Memuat daftar kehadiran...',
}) => (
  <motion.div
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.28, ease: SMOOTH_EASE }}
    className="py-5 space-y-4"
  >
    <div className="flex items-center justify-center gap-2.5 pb-1">
      <OrbitalPulseLoader size="sm" />
      <span className="text-xs font-bold text-[#567682]">{label}</span>
    </div>
    <div className="space-y-2.5">
      {Array.from({ length: rows }).map((_, idx) => (
        <motion.div
          key={idx}
          initial={{ opacity: 0.35 }}
          animate={{ opacity: [0.38, 0.78, 0.38] }}
          transition={{
            duration: 1.4,
            repeat: Infinity,
            delay: idx * 0.1,
            ease: 'easeInOut',
          }}
          className="rounded-xl bg-[#F2F8FA] border border-[#E2EFF3] px-4 py-3.5 grid grid-cols-12 gap-3 items-center"
        >
          <div className="col-span-4 space-y-2">
            <div className="h-3.5 w-3/4 rounded-md bg-[#D6E7EE]" />
            <div className="h-2.5 w-1/2 rounded-md bg-[#E3F0F4]" />
          </div>
          <div className="col-span-3">
            <div className="h-3 w-4/5 rounded-md bg-[#DDECF1]" />
          </div>
          <div className="col-span-3">
            <div className="h-3 w-2/3 rounded-md bg-[#DDECF1]" />
          </div>
          <div className="col-span-2 flex justify-end">
            <div className="h-6 w-20 rounded-lg bg-[#D4E7EE]" />
          </div>
        </motion.div>
      ))}
    </div>
  </motion.div>
);
