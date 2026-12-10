import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { DEFAULT_EVENT_LOGO } from '../services/presensiApi';
import { resolvePublicAsset } from '../utils/device';

interface ScrambleSplashLoaderProps {
  logoUrl?: string;
  onDecodeComplete?: () => void;
  stillLoadingData?: boolean;
}

const LINE_1_TARGET = 'Musda V';
const LINE_2_TARGET = 'DPD Wahdah Islamiyah Makassar';
const SCRAMBLE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function buildScrambledLine(target: string, revealedCount: number): string {
  let out = '';
  for (let i = 0; i < target.length; i += 1) {
    const ch = target[i];
    if (ch === ' ') {
      out += ' ';
    } else if (i < revealedCount) {
      out += ch;
    } else {
      const randIdx = Math.floor(Math.random() * SCRAMBLE_CHARS.length);
      out += SCRAMBLE_CHARS[randIdx];
    }
  }
  return out;
}

export const ScrambleSplashLoader: React.FC<ScrambleSplashLoaderProps> = ({
  logoUrl,
  onDecodeComplete,
  stillLoadingData = false,
}) => {
  const [line1, setLine1] = useState<string>(() => buildScrambledLine(LINE_1_TARGET, 0));
  const [line2, setLine2] = useState<string>(() => buildScrambledLine(LINE_2_TARGET, 0));
  const [progressPct, setProgressPct] = useState<number>(6);
  const [decoded, setDecoded] = useState<boolean>(false);

  const logoSrc = resolvePublicAsset(logoUrl || DEFAULT_EVENT_LOGO);

  useEffect(() => {
    const totalChars = LINE_1_TARGET.length + LINE_2_TARGET.length;
    const totalDurationMs = 1350;
    const startTime = performance.now();
    let rafId = 0;
    let lastTick = 0;
    let finished = false;
    let doneTimer = 0;

    const step = (now: number) => {
      if (finished) return;
      const elapsed = now - startTime;
      const ratio = Math.min(1, elapsed / totalDurationMs);
      const revealedTotal = Math.floor(ratio * totalChars);

      // Throttle visual character scramble to ~34ms so glyphs read cleanly
      if (now - lastTick >= 34 || ratio >= 1) {
        lastTick = now;
        const r1 = Math.min(LINE_1_TARGET.length, revealedTotal);
        const r2 = Math.max(0, revealedTotal - LINE_1_TARGET.length);

        setLine1(
          r1 >= LINE_1_TARGET.length
            ? LINE_1_TARGET
            : buildScrambledLine(LINE_1_TARGET, r1)
        );
        setLine2(
          r2 >= LINE_2_TARGET.length
            ? LINE_2_TARGET
            : buildScrambledLine(LINE_2_TARGET, r2)
        );
        setProgressPct(Math.max(8, Math.round(ratio * 100)));
      }

      if (ratio >= 1) {
        finished = true;
        setLine1(LINE_1_TARGET);
        setLine2(LINE_2_TARGET);
        setProgressPct(100);
        setDecoded(true);
        doneTimer = window.setTimeout(() => {
          onDecodeComplete?.();
        }, 320);
        return;
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);

    return () => {
      finished = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(doneTimer);
    };
  }, [onDecodeComplete]);

  return (
    <motion.div
      key="wahdah-scramble-splash"
      initial={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
      exit={{ opacity: 0, scale: 1.03, filter: 'blur(6px)' }}
      transition={{ duration: 0.52, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 z-[100] bg-white flex flex-col items-center justify-center px-6 text-center select-none overflow-hidden"
    >
      {/* Garis aksen identitas di bagian paling atas */}
      <div className="fixed top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-[#10B981] via-[#0F7B8E] to-[#F97316]" />

      {/* Cahaya latar lembut */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, rgba(15, 123, 142, 0.08) 0%, rgba(16, 185, 129, 0.04) 32%, rgba(255, 255, 255, 0) 68%)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center max-w-md w-full space-y-6">
        {/* Logo Wahdah Islamiyah dengan cincin halus */}
        <motion.div
          initial={{ opacity: 0, scale: 0.86, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="relative flex items-center justify-center"
        >
          <motion.div
            animate={{ scale: [1, 1.08, 1], opacity: [0.32, 0.65, 0.32] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute w-32 h-32 rounded-full bg-gradient-to-tr from-[#10B981]/25 via-[#0F7B8E]/20 to-[#F97316]/20 blur-md"
          />
          <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-3xl bg-white border border-[#D4E7EE] shadow-xl shadow-teal-900/10 p-3 flex items-center justify-center">
            <img
              src={logoSrc}
              alt="Logo Wahdah Islamiyah"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
        </motion.div>

        {/* Teks Scramble-Decode */}
        <div className="space-y-1.5 min-h-[72px] flex flex-col items-center justify-center">
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight musda-title-gradient leading-tight tabular-nums">
            {line1}
          </h1>
          <p className="text-xs sm:text-sm font-extrabold tracking-[0.06em] uppercase text-[#0F2C35] leading-snug tabular-nums">
            {line2}
          </p>
        </div>

        {/* Bilah progres tipis halus */}
        <div className="w-52 sm:w-60 space-y-2">
          <div className="w-full h-1.5 rounded-full bg-[#E5F1F5] overflow-hidden">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-[#10B981] via-[#0F7B8E] to-[#F97316]"
              animate={{ width: `${progressPct}%` }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
            />
          </div>
          <p className="text-[11px] font-semibold text-[#607F8A] h-4">
            {decoded && stillLoadingData ? 'Menyiapkan halaman...' : '\u00A0'}
          </p>
        </div>
      </div>
    </motion.div>
  );
};
