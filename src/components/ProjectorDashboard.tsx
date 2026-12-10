import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Clock, Maximize2, Users, X } from 'lucide-react';
import { DashboardData } from '../types/presensi';
import { EVENT_META, fetchDashboardData } from '../services/presensiApi';
import { resolvePublicAsset } from '../utils/device';
import { computeCountdown } from '../utils/geo';
import { BrandLogo } from './BrandLogo';

interface ProjectorDashboardProps {
  dashboard: DashboardData;
  onDashboardUpdate: (next: DashboardData) => void;
  onExitProjector: () => void;
}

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

  const isDisplayedSessionActive = displayedSesiName === config.sesi_aktif;

  // Hitung sisa waktu sesi aktif
  useEffect(() => {
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);

  const countdown = useMemo(
    () => computeCountdown(config.sesi_berakhir_iso, nowMs),
    [config.sesi_berakhir_iso, nowMs]
  );

  // Auto-polling data kehadiran setiap 8 detik
  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const fresh = await fetchDashboardData();
        if (active) {
          onDashboardUpdate(fresh);
        }
      } catch {
        // Pertahankan data terakhir saat gangguan koneksi sementara
      }
    };

    const interval = window.setInterval(() => {
      void poll();
    }, 8000);

    return () => {
      active = false;
      window.clearInterval(interval);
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
    <div
      onClick={handleBackgroundClick}
      className="fixed inset-0 z-50 h-screen w-screen overflow-hidden bg-white text-[#0F2C35] flex flex-col select-none"
    >
      {/* Garis Aksen Tipis Identitas Wahdah */}
      <div className="h-2 w-full bg-gradient-to-r from-[#10B981] via-[#0F7B8E] to-[#F97316] shrink-0" />

      {/* Kontainer Full-Screen 16:9 Landscape (Tanpa Scroll, Selalu Kiri-Kanan) */}
      <div className="flex-1 w-full h-full px-[3vw] py-[2.4vh] flex flex-col gap-[2vh] min-h-0">
        {/* 1. BARIS HEADER LANDSCAPE: LOGO + NAMA KEGIATAN + NAMA PLENO + WAKTU */}
        <header className="flex items-center justify-between gap-[2vw] pb-[1.8vh] border-b-2 border-[#E2EEF2] shrink-0">
          <div className="flex items-center gap-[1.4vw] min-w-0">
            <BrandLogo logoUrl={config.logo_url} alt={config.nama_kegiatan} size="md" />
            <div className="min-w-0">
              <p className="text-[clamp(0.65rem,1.25vh,0.85rem)] font-extrabold tracking-[0.14em] uppercase text-[#0F7B8E] truncate">
                {EVENT_META.organization}
              </p>
              <h1 className="text-[clamp(1.05rem,2.6vh,1.75rem)] font-black tracking-tight text-[#0F2C35] leading-tight truncate">
                {config.nama_kegiatan}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-[1.4vw] shrink-0 max-w-[48%]">
            <div className="rounded-xl bg-[#FFF7ED] border-2 border-[#FDBA74] px-[1.4vw] py-[1vh] text-right min-w-0">
              <p className="text-[clamp(0.55rem,1.1vh,0.72rem)] font-extrabold uppercase tracking-[0.14em] text-[#EA580C]">
                SESI / PLENO
              </p>
              <p className="text-[clamp(0.8rem,1.8vh,1.2rem)] font-black text-[#0F2C35] leading-snug line-clamp-2">
                {displayedRecap.nama}
              </p>
            </div>

            {isDisplayedSessionActive ? (
              <div className="rounded-xl bg-[#F4FAFC] border-2 border-[#D4E7EE] px-[1.2vw] py-[1vh] text-right shrink-0">
                <p className="text-[clamp(0.55rem,1.1vh,0.72rem)] font-bold uppercase tracking-wider text-[#567682] flex items-center justify-end gap-1">
                  <Clock className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
                  <span>{countdown.isExpired ? 'Selesai' : 'Sisa Waktu'}</span>
                </p>
                <p
                  className={`tabular-nums text-[clamp(1.1rem,2.6vh,1.8rem)] font-black leading-none mt-1 ${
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

        {/* 2. BODY UTAMA 16:9 LANDSCAPE: KIRI = QR & LINK | KANAN = ANGKA TOTAL BESAR + REKAP SINGKATAN DEPARTEMEN */}
        <main className="flex-1 grid grid-cols-12 gap-[2.8vw] items-stretch min-h-0">
          {/* KIRI (5 KOLOM): BARCODE / QR CODE BESAR + ALAMAT LINK */}
          <section className="col-span-5 flex flex-col items-center justify-center text-center gap-[2.2vh] min-h-0">
            <div className="bg-white p-[1.8vh] rounded-3xl border-[3px] border-[#0F7B8E] shadow-sm inline-flex items-center justify-center">
              {customBarcodeSrc ? (
                <img
                  src={customBarcodeSrc}
                  alt="Barcode Daftar Hadir"
                  referrerPolicy="no-referrer"
                  className="w-[min(46vh,29vw)] h-[min(46vh,29vw)] object-contain"
                />
              ) : (
                <QRCodeSVG
                  value={qrTargetUrl}
                  size={360}
                  level="M"
                  bgColor="#FFFFFF"
                  fgColor="#0F2C35"
                  className="w-[min(46vh,29vw)] h-[min(46vh,29vw)]"
                />
              )}
            </div>

            <div className="w-full space-y-[0.8vh]">
              <p className="text-[clamp(0.65rem,1.3vh,0.85rem)] font-extrabold uppercase tracking-[0.14em] text-[#567682]">
                SCAN BARCODE ATAU BUKA LINK
              </p>
              <div className="rounded-2xl bg-[#F2FAFC] border-2 border-[#0F7B8E]/40 px-[1.4vw] py-[1.4vh]">
                <p className="text-[clamp(1rem,2.4vw,2rem)] font-black text-[#0F7B8E] tracking-tight break-all leading-tight">
                  {displayedLinkText}
                </p>
              </div>
            </div>
          </section>

          {/* KANAN (7 KOLOM): ANGKA TOTAL BESAR DI ATAS + REKAP SINGKATAN DEPARTEMEN KECIL DI BAWAH */}
          <section className="col-span-7 flex flex-col justify-between gap-[2vh] min-h-0">
            {/* Kartu Utama Total Hadir (Angka Sangat Besar & Rata Tengah) */}
            <div className="flex-1 rounded-3xl bg-[#F7FBFC] border-2 border-[#D4E7EE] px-[2.4vw] py-[2.2vh] flex flex-col items-center justify-center text-center gap-[1.4vh] min-h-0">
              <div className="inline-flex items-center justify-center gap-2 text-[clamp(0.8rem,1.7vh,1.1rem)] font-extrabold uppercase tracking-[0.16em] text-[#0F7B8E]">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-live-dot" />
                <Users className="w-5 h-5 shrink-0" />
                <span>TOTAL PESERTA HADIR</span>
              </div>

              <div className="w-full flex flex-col items-center justify-center">
                <span className="tabular-nums text-[clamp(5.5rem,21vh,13.5rem)] font-black leading-[0.86] tracking-tight text-[#0F2C35] text-center">
                  {displayedRecap.hadir_valid}
                </span>
                <p className="tabular-nums text-[clamp(1.05rem,2.4vh,1.7rem)] font-extrabold text-[#567682] mt-[1.2vh]">
                  dari <span className="text-[#0F2C35]">{displayedRecap.total_terdaftar}</span>{' '}
                  Peserta{' '}
                  <span className="text-[#B5CED7] mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-emerald-700 font-black">
                    {displayedRecap.persentase.toFixed(1)}%
                  </span>
                </p>
              </div>

              <div className="w-full max-w-[92%] h-[1.8vh] min-h-[12px] rounded-full bg-[#E1EEF2] overflow-hidden p-0.5 mt-[0.4vh]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#10B981] via-[#0F7B8E] to-[#F97316] transition-all duration-700"
                  style={{ width: `${Math.min(100, displayedRecap.persentase)}%` }}
                />
              </div>
            </div>

            {/* Rekap Per Departemen (Singkatan Saja, Ukuran Kecil & Rapi) */}
            {displayedDeptRecaps.length > 0 ? (
              <div className="rounded-2xl bg-white border-2 border-[#E2EEF2] px-[1.6vw] py-[1.6vh] space-y-[1.2vh] shrink-0">
                <p className="text-[clamp(0.6rem,1.2vh,0.78rem)] font-extrabold uppercase tracking-[0.14em] text-[#567682]">
                  KEHADIRAN PER DEPARTEMEN
                </p>
                <div className={`grid ${deptGridColsClass} gap-[0.9vw]`}>
                  {displayedDeptRecaps.map((dept) => (
                    <div
                      key={dept.departemen}
                      className="rounded-xl bg-[#F7FBFC] border border-[#DCEBF0] px-[0.9vw] py-[0.9vh] flex items-center justify-between gap-2 min-w-0"
                    >
                      <span className="text-[clamp(0.65rem,1.35vh,0.88rem)] font-extrabold text-[#0F7B8E] tracking-wide truncate">
                        {dept.singkatan}
                      </span>
                      <span className="tabular-nums text-[clamp(0.95rem,2.1vh,1.35rem)] font-black text-[#0F2C35] shrink-0">
                        {dept.hadir}
                      </span>
                    </div>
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
    </div>
  );
};
