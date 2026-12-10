import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { AnimatePresence, motion } from 'motion/react';
import { Clock, Maximize2, UserCheck, Users, X } from 'lucide-react';
import { DashboardData, RecentAttendee } from '../types/presensi';
import { EVENT_META, fetchDashboardData } from '../services/presensiApi';
import { resolvePublicAsset } from '../utils/device';
import { computeCountdown } from '../utils/geo';
import { BrandLogo } from './BrandLogo';

interface ProjectorDashboardProps {
  dashboard: DashboardData;
  onDashboardUpdate: (next: DashboardData) => void;
  onExitProjector: () => void;
}

/**
 * Animasi angka bergulir (odometer spring per digit) agar pertambahan jumlah
 * peserta tampil halus, hidup, dan tidak langsung cut.
 */
const AnimatedOdometerNumber: React.FC<{
  value: number;
  className?: string;
}> = ({ value, className = '' }) => {
  const prevValueRef = useRef<number>(value);
  const [pulseKey, setPulseKey] = useState(0);
  const direction = value >= prevValueRef.current ? 1 : -1;

  useEffect(() => {
    if (value !== prevValueRef.current) {
      if (value > prevValueRef.current) {
        setPulseKey((k) => k + 1);
      }
      prevValueRef.current = value;
    }
  }, [value]);

  const digits = String(Math.max(0, Math.round(value))).split('');

  return (
    <motion.div
      key={`pulse-${pulseKey}`}
      initial={pulseKey > 0 ? { scale: 1.055 } : false}
      animate={{ scale: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 20 }}
      className={`inline-flex items-center justify-center tabular-nums ${className}`}
      aria-label={String(value)}
    >
      {digits.map((digit, index) => {
        const placeKey = `place-${digits.length - index}`;
        return (
          <span
            key={placeKey}
            className="relative inline-flex items-center justify-center overflow-hidden"
            style={{ minWidth: '0.62em', height: '1.04em' }}
          >
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={`${placeKey}-${digit}`}
                initial={{
                  y: direction > 0 ? '68%' : '-68%',
                  opacity: 0,
                  scale: 0.82,
                  filter: 'blur(3px)',
                }}
                animate={{
                  y: '0%',
                  opacity: 1,
                  scale: 1,
                  filter: 'blur(0px)',
                }}
                exit={{
                  y: direction > 0 ? '-68%' : '68%',
                  opacity: 0,
                  scale: 0.82,
                  filter: 'blur(3px)',
                }}
                transition={{
                  type: 'spring',
                  stiffness: 260,
                  damping: 24,
                  mass: 0.85,
                }}
                className="inline-block leading-none"
              >
                {digit}
              </motion.span>
            </AnimatePresence>
          </span>
        );
      })}
    </motion.div>
  );
};

/**
 * Animasi transisi halus untuk angka kecil per departemen
 */
const AnimatedMiniCount: React.FC<{ value: number }> = ({ value }) => (
  <span className="relative inline-flex items-center justify-end overflow-hidden h-[1.2em] min-w-[1.6em] tabular-nums">
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span
        key={value}
        initial={{ y: '75%', opacity: 0 }}
        animate={{ y: '0%', opacity: 1 }}
        exit={{ y: '-75%', opacity: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
        className="inline-block leading-none"
      >
        {value}
      </motion.span>
    </AnimatePresence>
  </span>
);

export const ProjectorDashboard: React.FC<ProjectorDashboardProps> = ({
  dashboard,
  onDashboardUpdate,
  onExitProjector,
}) => {
  const { config } = dashboard;
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );
  const [fullscreenBlocked, setFullscreenBlocked] = useState(false);

  // Antrean 1 nama peserta yang baru saja hadir (tampil bergantian 2 detik lalu hilang)
  const [activeSpotlight, setActiveSpotlight] = useState<RecentAttendee | null>(null);
  const spotlightQueueRef = useRef<RecentAttendee[]>([]);
  const isShowingSpotlightRef = useRef<boolean>(false);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const seededSessionRef = useRef<string>('');
  const spotlightHoldTimerRef = useRef<number | null>(null);
  const spotlightGapTimerRef = useRef<number | null>(null);

  // Tentukan sesi/pleno yang dipilih admin untuk tampil di /layar
  const displayedSesiName = config.layar_sesi || config.sesi_aktif;

  const displayedRecap = useMemo(() => {
    const found = dashboard.rekap_sesi.find((s) => s.nama === displayedSesiName);
    if (found) return found;
    return (
      dashboard.rekap_sesi.find((s) => s.nama === config.sesi_aktif) || {
        nama: displayedSesiName,
        hadir_valid: dashboard.hadir_valid_sesi_aktif,
        luar_lokasi: dashboard.hadir_luar_lokasi_sesi_aktif,
        total_terdaftar: dashboard.total_terdaftar,
        persentase: dashboard.persentase_sesi_aktif,
        aktif: true,
      }
    );
  }, [
    dashboard.rekap_sesi,
    displayedSesiName,
    config.sesi_aktif,
    dashboard.hadir_valid_sesi_aktif,
    dashboard.hadir_luar_lokasi_sesi_aktif,
    dashboard.total_terdaftar,
    dashboard.persentase_sesi_aktif,
  ]);

  // Rekap kehadiran per departemen (singkatan) khusus untuk pleno yang dipilih di /layar
  const displayedDeptRecaps = useMemo(() => {
    const perSesi = dashboard.rekap_departemen_per_sesi?.[displayedSesiName];
    if (Array.isArray(perSesi) && perSesi.length > 0) {
      return perSesi;
    }
    return dashboard.rekap_departemen || [];
  }, [dashboard.rekap_departemen_per_sesi, dashboard.rekap_departemen, displayedSesiName]);

  const isDisplayedSessionActive = Boolean(
    displayedRecap.aktif || displayedSesiName === config.sesi_aktif
  );

  // Proses antrean spotlight satu per satu: masing-masing tampil tepat 2 detik lalu keluar halus
  const processSpotlightQueue = useCallback(() => {
    if (isShowingSpotlightRef.current) return;
    const next = spotlightQueueRef.current.shift();
    if (!next) return;

    isShowingSpotlightRef.current = true;
    setActiveSpotlight(next);

    spotlightHoldTimerRef.current = window.setTimeout(() => {
      setActiveSpotlight(null);
      spotlightGapTimerRef.current = window.setTimeout(() => {
        isShowingSpotlightRef.current = false;
        processSpotlightQueue();
      }, 280);
    }, 2000);
  }, []);

  // Bersihkan timer spotlight saat unmount
  useEffect(() => {
    return () => {
      if (spotlightHoldTimerRef.current !== null) {
        window.clearTimeout(spotlightHoldTimerRef.current);
      }
      if (spotlightGapTimerRef.current !== null) {
        window.clearTimeout(spotlightGapTimerRef.current);
      }
    };
  }, []);

  // Deteksi peserta yang baru saja daftar pada sesi yang tampil di layar
  useEffect(() => {
    const matching = (dashboard.recent_attendees || []).filter(
      (item) => item.sesi === displayedSesiName
    );

    if (seededSessionRef.current !== displayedSesiName) {
      // Seed awal saat pertama buka atau admin mengganti sesi layar
      seededSessionRef.current = displayedSesiName;
      seenIdsRef.current = new Set(matching.map((m) => m.id_presensi));
      spotlightQueueRef.current = [];
      if (spotlightHoldTimerRef.current !== null) {
        window.clearTimeout(spotlightHoldTimerRef.current);
      }
      if (spotlightGapTimerRef.current !== null) {
        window.clearTimeout(spotlightGapTimerRef.current);
      }
      isShowingSpotlightRef.current = false;
      setActiveSpotlight(null);
      return;
    }

    // Cari peserta yang belum pernah ditampilkan (urutkan dari yang lebih dulu masuk)
    const newlyArrived = matching
      .filter((item) => !seenIdsRef.current.has(item.id_presensi))
      .reverse();

    if (newlyArrived.length > 0) {
      newlyArrived.forEach((item) => {
        seenIdsRef.current.add(item.id_presensi);
        spotlightQueueRef.current.push(item);
      });
      processSpotlightQueue();
    }
  }, [dashboard.recent_attendees, displayedSesiName, processSpotlightQueue]);

  // Hitung sisa waktu sesi aktif setiap detik
  useEffect(() => {
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);

  const countdown = useMemo(
    () => computeCountdown(config.sesi_berakhir_iso, nowMs),
    [config.sesi_berakhir_iso, nowMs]
  );

  // Realtime polling setiap 1 detik (berantai non-overlapping agar stabil & responsif)
  useEffect(() => {
    let active = true;
    let timerId: number | null = null;

    const pollLoop = async () => {
      if (!active) return;
      try {
        const fresh = await fetchDashboardData();
        if (active) {
          onDashboardUpdate(fresh);
        }
      } catch {
        // Pertahankan data terakhir saat gangguan koneksi sementara
      } finally {
        if (active) {
          timerId = window.setTimeout(() => {
            void pollLoop();
          }, 1000);
        }
      }
    };

    timerId = window.setTimeout(() => {
      void pollLoop();
    }, 1000);

    return () => {
      active = false;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [onDashboardUpdate]);

  const requestEnterFullscreen = useCallback(async () => {
    if (typeof document === 'undefined' || document.fullscreenElement) {
      setIsFullscreen(true);
      setFullscreenBlocked(false);
      return;
    }
    try {
      const el = document.documentElement;
      if (el.requestFullscreen) {
        await el.requestFullscreen();
        setIsFullscreen(true);
        setFullscreenBlocked(false);
      }
    } catch {
      setFullscreenBlocked(true);
    }
  }, []);

  // Otomatis masuk fullscreen saat halaman /layar dibuka
  useEffect(() => {
    void requestEnterFullscreen();
  }, [requestEnterFullscreen]);

  // Sinkronisasi status fullscreen
  useEffect(() => {
    const handleFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (active) setFullscreenBlocked(false);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Tutup layar (keluar dari fullscreen jika aktif lalu kembali)
  const handleCloseLayar = useCallback(async () => {
    try {
      if (typeof document !== 'undefined' && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Abaikan jika sudah keluar fullscreen
    }
    onExitProjector();
  }, [onExitProjector]);

  // Dukungan tombol ESC untuk menutup tampilan layar
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void handleCloseLayar();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleCloseLayar]);

  const handleBackgroundClick = () => {
    if (fullscreenBlocked && !isFullscreen) {
      void requestEnterFullscreen();
    }
  };

  // URL default halaman presensi publik (bersih tanpa /layar & /admin)
  const defaultPublicUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://musda-dpd-mks.wadahdigital.my.id/';
    const u = new URL(window.location.href);
    u.pathname = u.pathname.replace(/\/(admin|layar)\/?$/i, '/');
    u.searchParams.delete('mode');
    u.searchParams.delete('p');
    u.hash = '';
    return u.toString();
  }, []);

  const displayedLinkText = useMemo(() => {
    const custom = (config.layar_link_text || '').trim();
    if (custom) return custom;
    return defaultPublicUrl.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  }, [config.layar_link_text, defaultPublicUrl]);

  const qrTargetUrl = useMemo(() => {
    const custom = (config.layar_link_text || '').trim();
    if (!custom) return defaultPublicUrl;
    if (/^https?:\/\//i.test(custom)) return custom;
    return `https://${custom}`;
  }, [config.layar_link_text, defaultPublicUrl]);

  const customBarcodeSrc = useMemo(() => {
    const raw = (config.layar_barcode_url || '').trim();
    if (!raw) return '';
    return resolvePublicAsset(raw);
  }, [config.layar_barcode_url]);

  const deptGridColsClass =
    displayedDeptRecaps.length <= 4
      ? 'grid-cols-2'
      : displayedDeptRecaps.length <= 6
        ? 'grid-cols-3'
        : 'grid-cols-4';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      onClick={handleBackgroundClick}
      className="fixed inset-0 z-50 h-screen w-screen overflow-hidden bg-white text-[#0F2C35] flex flex-col select-none"
    >
      {/* Garis Aksen Tipis Identitas Wahdah */}
      <div className="h-2 w-full bg-gradient-to-r from-[#10B981] via-[#0F7B8E] to-[#F97316] shrink-0" />

      {/* Kontainer Full-Screen 16:9 Landscape (Tanpa Scroll, Selalu Kiri-Kanan) */}
      <div className="flex-1 w-full h-full px-[2.4vw] py-[1.6vh] flex flex-col gap-[1.4vh] min-h-0">
        {/* 1. BARIS HEADER LANDSCAPE: LOGO + NAMA KEGIATAN + NAMA PLENO + WAKTU */}
        <header className="flex items-center justify-between gap-[1.8vw] pb-[1.3vh] border-b-2 border-[#E2EEF2] shrink-0">
          <div className="flex items-center gap-[1.2vw] min-w-0">
            <BrandLogo logoUrl={config.logo_url} alt={config.nama_kegiatan} size="lg" />
            <div className="min-w-0">
              <p className="text-[clamp(0.85rem,1.85vh,1.3rem)] font-extrabold tracking-[0.12em] uppercase text-[#0F7B8E] truncate">
                {EVENT_META.organization}
              </p>
              <h1 className="text-[clamp(1.4rem,3.45vh,2.55rem)] font-black tracking-tight text-[#0F2C35] leading-tight truncate">
                {config.nama_kegiatan}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-[1.1vw] shrink-0 max-w-[50%]">
            <div className="rounded-2xl bg-[#FFF7ED] border-2 border-[#FDBA74] px-[1.3vw] py-[0.85vh] text-right min-w-0">
              <p className="text-[clamp(0.72rem,1.45vh,1rem)] font-extrabold uppercase tracking-[0.14em] text-[#EA580C]">
                SESI / PLENO
              </p>
              <p className="text-[clamp(1.05rem,2.5vh,1.85rem)] font-black text-[#0F2C35] leading-snug line-clamp-2">
                {displayedRecap.nama}
              </p>
            </div>

            {isDisplayedSessionActive && !countdown.isExpired ? (
              <div className="rounded-2xl bg-[#F4FAFC] border-2 border-[#D4E7EE] px-[1.2vw] py-[0.85vh] text-right shrink-0">
                <p className="text-[clamp(0.72rem,1.45vh,1rem)] font-bold uppercase tracking-wider text-[#567682] flex items-center justify-end gap-1.5">
                  <Clock className="w-4 h-4 text-[#F97316] shrink-0" />
                  <span>Sisa Waktu</span>
                </p>
                <p
                  className={`tabular-nums text-[clamp(1.45rem,3.35vh,2.5rem)] font-black leading-none mt-1 ${
                    countdown.isCritical
                      ? 'text-red-600'
                      : countdown.isWarning
                        ? 'text-amber-600'
                        : 'text-[#0F7B8E]'
                  }`}
                >
                  {countdown.formatted}
                </p>
              </div>
            ) : null}
          </div>
        </header>

        {/* 2. BODY UTAMA 16:9 LANDSCAPE: KIRI = QR LEBIH BESAR & LINK | KANAN = ANGKA TOTAL SUPER BESAR + SPOTLIGHT 2 DETIK + SINGKATAN DEPARTEMEN */}
        <main className="flex-1 grid grid-cols-12 gap-[2.2vw] items-stretch min-h-0">
          {/* KIRI (5 KOLOM): BARCODE / QR CODE BESAR + ALAMAT LINK BESAR */}
          <section className="col-span-5 flex flex-col items-center justify-center text-center gap-[1.5vh] min-h-0">
            <div className="bg-white p-[1.4vh] rounded-3xl border-[3px] border-[#0F7B8E] shadow-sm inline-flex items-center justify-center">
              {customBarcodeSrc ? (
                <img
                  src={customBarcodeSrc}
                  alt="Barcode Daftar Hadir"
                  referrerPolicy="no-referrer"
                  className="w-[min(53vh,33.5vw)] h-[min(53vh,33.5vw)] object-contain"
                />
              ) : (
                <QRCodeSVG
                  value={qrTargetUrl}
                  size={520}
                  level="M"
                  bgColor="#FFFFFF"
                  fgColor="#0F2C35"
                  className="w-[min(53vh,33.5vw)] h-[min(53vh,33.5vw)]"
                />
              )}
            </div>

            <div className="w-full space-y-[0.7vh]">
              <p className="text-[clamp(0.85rem,1.85vh,1.3rem)] font-extrabold uppercase tracking-[0.14em] text-[#567682]">
                SCAN BARCODE ATAU BUKA LINK
              </p>
              <div className="rounded-2xl bg-[#F2FAFC] border-2 border-[#0F7B8E]/45 px-[1.2vw] py-[1.3vh]">
                <p className="text-[clamp(1.2rem,2.65vw,2.55rem)] font-black text-[#0F7B8E] tracking-tight break-all leading-tight">
                  {displayedLinkText}
                </p>
              </div>
            </div>
          </section>

          {/* KANAN (7 KOLOM): ANGKA TOTAL MONUMENTAL + PROGRES + SPOTLIGHT 2 DETIK DI ATAS | REKAP SINGKATAN DEPARTEMEN DI BAWAH */}
          <section className="col-span-7 flex flex-col justify-between gap-[1.3vh] min-h-0">
            {/* Kartu Utama Total Hadir (Angka Super Besar, Rata Tengah, Transisi Odometer Halus) */}
            <div className="flex-1 rounded-3xl bg-[#F7FBFC] border-2 border-[#D4E7EE] px-[2vw] py-[1.4vh] flex flex-col items-center justify-center text-center gap-[0.9vh] min-h-0">
              <div className="inline-flex items-center justify-center gap-2.5 text-[clamp(1.05rem,2.35vh,1.7rem)] font-extrabold uppercase tracking-[0.15em] text-[#0F7B8E]">
                <span className="w-3.5 h-3.5 rounded-full bg-emerald-500 animate-live-dot" />
                <Users className="w-6 h-6 shrink-0" />
                <span>TOTAL PESERTA HADIR</span>
              </div>

              <div className="w-full flex flex-col items-center justify-center">
                <AnimatedOdometerNumber
                  value={displayedRecap.hadir_valid}
                  className="text-[clamp(8.5rem,29.5vh,20rem)] font-black leading-[0.82] tracking-tight text-[#0F2C35] text-center"
                />
                <p className="tabular-nums text-[clamp(1.35rem,3.1vh,2.35rem)] font-extrabold text-[#567682] mt-[0.8vh]">
                  dari <span className="text-[#0F2C35]">{displayedRecap.total_terdaftar}</span>{' '}
                  Peserta{' '}
                  <span className="text-[#B5CED7] mx-2" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-emerald-700 font-black">
                    {displayedRecap.persentase.toFixed(1)}%
                  </span>
                </p>
              </div>

              {/* Garis Progres */}
              <div className="w-full max-w-[94%] h-[1.9vh] min-h-[13px] rounded-full bg-[#E1EEF2] overflow-hidden p-0.5 mt-[0.2vh]">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-[#10B981] via-[#0F7B8E] to-[#F97316]"
                  animate={{ width: `${Math.min(100, displayedRecap.persentase)}%` }}
                  transition={{ type: 'spring', stiffness: 120, damping: 20 }}
                />
              </div>

              {/* Spotlight 1 Nama Peserta yang Baru Saja Hadir (Tampil 2 Detik, Bergantian 1-per-1) */}
              <div className="w-full max-w-[94%] h-[6.4vh] min-h-[50px] flex items-center justify-center overflow-hidden">
                <AnimatePresence mode="wait">
                  {activeSpotlight ? (
                    <motion.div
                      key={activeSpotlight.id_presensi}
                      initial={{ opacity: 0, y: 18, scale: 0.94 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -16, scale: 0.96 }}
                      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                      className="inline-flex items-center justify-center gap-3 max-w-full px-5 py-2 rounded-2xl bg-emerald-50 border-2 border-emerald-300 shadow-sm"
                    >
                      <UserCheck className="w-6 h-6 text-emerald-600 shrink-0" />
                      <span className="text-[clamp(1.05rem,2.35vh,1.7rem)] font-black text-[#0F2C35] tracking-wide truncate">
                        {activeSpotlight.nama_lengkap}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-lg bg-[#0F7B8E] text-white text-[clamp(0.82rem,1.7vh,1.2rem)] font-extrabold tracking-wider shrink-0">
                        {activeSpotlight.singkatan}
                      </span>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>
            </div>

            {/* Rekap Per Departemen (Singkatan & Angka Lebih Besar & Mudah Dibaca) */}
            {displayedDeptRecaps.length > 0 ? (
              <div className="rounded-2xl bg-white border-2 border-[#E2EEF2] px-[1.4vw] py-[1.2vh] space-y-[0.85vh] shrink-0">
                <p className="text-[clamp(0.8rem,1.65vh,1.15rem)] font-extrabold uppercase tracking-[0.14em] text-[#567682]">
                  KEHADIRAN PER DEPARTEMEN
                </p>
                <div className={`grid ${deptGridColsClass} gap-[0.85vw]`}>
                  {displayedDeptRecaps.map((dept) => (
                    <motion.div
                      layout
                      key={dept.departemen}
                      initial={{ opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                      className="rounded-xl bg-[#F7FBFC] border border-[#DCEBF0] px-[0.95vw] py-[0.8vh] flex items-center justify-between gap-2 min-w-0"
                    >
                      <span className="text-[clamp(0.88rem,1.95vh,1.38rem)] font-extrabold text-[#0F7B8E] tracking-wide truncate">
                        {dept.singkatan}
                      </span>
                      <span className="text-[clamp(1.35rem,2.95vh,2.15rem)] font-black text-[#0F2C35] shrink-0">
                        <AnimatedMiniCount value={dept.hadir} />
                      </span>
                    </motion.div>
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        </main>
      </div>

      {/* Tombol Fullscreen Kecil di Kiri Bawah (Hanya muncul jika browser menahan auto-fullscreen) */}
      {fullscreenBlocked && !isFullscreen ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void requestEnterFullscreen();
          }}
          className="fixed bottom-3 left-3 z-50 min-h-[36px] px-3 py-1.5 rounded-xl bg-[#0F7B8E] hover:bg-[#0B6677] text-white text-xs font-bold shadow-lg flex items-center gap-1.5 cursor-pointer transition"
        >
          <Maximize2 className="w-3.5 h-3.5 shrink-0" />
          <span>Klik Layar Penuh</span>
        </button>
      ) : null}

      {/* Tombol Close di Pojok Kanan Bawah (Selain tombol ESC) */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void handleCloseLayar();
        }}
        title="Tutup Layar (Esc)"
        aria-label="Tutup Layar"
        className="fixed bottom-3 right-3 z-50 min-h-[36px] px-3 py-1.5 rounded-xl bg-white/95 hover:bg-red-50 border border-[#CBE0E7] hover:border-red-300 text-[#4C6B76] hover:text-red-700 text-xs font-bold shadow-md flex items-center gap-1.5 cursor-pointer transition opacity-75 hover:opacity-100"
      >
        <X className="w-3.5 h-3.5 shrink-0" />
        <span>Tutup (Esc)</span>
      </button>
    </motion.div>
  );
};
