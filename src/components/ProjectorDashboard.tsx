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
      // Browser memblokir auto-fullscreen tanpa interaksi klik; sediakan klik satu kali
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

  // Jika browser memblokir auto-fullscreen saat URL /layar dibuka langsung,
  // klik pertama di mana saja (kecuali tombol close) langsung masuk fullscreen.
  const handleBackgroundClick = () => {
    if (fullscreenBlocked && !isFullscreen) {
      void requestEnterFullscreen();
    }
  };

  // URL default halaman presensi publik (bersih tanpa /layar & /admin)
  const defaultPublicUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://wahdahmakassar.or.id/';
    const u = new URL(window.location.href);
    u.pathname = u.pathname.replace(/\/(admin|layar)\/?$/i, '/');
    u.searchParams.delete('mode');
    u.searchParams.delete('p');
    u.hash = '';
    return u.toString();
  }, []);

  // Alamat link yang ditampilkan di bawah barcode (dari pengaturan admin atau default)
  const displayedLinkText = useMemo(() => {
    const custom = (config.layar_link_text || '').trim();
    if (custom) return custom;
    return defaultPublicUrl.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  }, [config.layar_link_text, defaultPublicUrl]);

  // Target URL untuk QR Code otomatis
  const qrTargetUrl = useMemo(() => {
    const custom = (config.layar_link_text || '').trim();
    if (!custom) return defaultPublicUrl;
    if (/^https?:\/\//i.test(custom)) return custom;
    return `https://${custom}`;
  }, [config.layar_link_text, defaultPublicUrl]);

  // Custom barcode gambar dari admin (jika ada)
  const customBarcodeSrc = useMemo(() => {
    const raw = (config.layar_barcode_url || '').trim();
    if (!raw) return '';
    return resolvePublicAsset(raw);
  }, [config.layar_barcode_url]);

  const remainingToRegister = Math.max(
    0,
    displayedRecap.total_terdaftar - displayedRecap.hadir_valid
  );

  return (
    <div
      onClick={handleBackgroundClick}
      className="fixed inset-0 z-50 bg-white text-[#0F2C35] flex flex-col justify-between overflow-y-auto select-none"
    >
      {/* Garis Aksen Atas Tipis Identitas Wahdah & Musda V */}
      <div className="h-2 w-full bg-gradient-to-r from-[#10B981] via-[#0F7B8E] to-[#F97316] shrink-0" />

      {/* Kontainer Utama Bersih & Fokus */}
      <div className="flex-1 w-full max-w-6xl mx-auto px-5 py-5 sm:px-8 sm:py-6 lg:px-10 lg:py-7 flex flex-col justify-between gap-5">
        {/* 1. HEADER: LOGO WAHDAH + NAMA KEGIATAN + NAMA PLENO */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b-2 border-[#E2EEF2]">
          <div className="flex items-center gap-4 min-w-0">
            <BrandLogo logoUrl={config.logo_url} alt={config.nama_kegiatan} size="lg" />
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs sm:text-sm font-extrabold tracking-[0.14em] uppercase text-[#0F7B8E] truncate">
                {EVENT_META.organization}
              </p>
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-[#0F2C35] leading-tight">
                {config.nama_kegiatan}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isDisplayedSessionActive ? (
              <div className="px-4 py-2 rounded-xl bg-[#F4FAFC] border-2 border-[#D4E7EE] text-right">
                <p className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-[#567682] flex items-center justify-end gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
                  <span>{countdown.isExpired ? 'Waktu Selesai' : 'Sisa Waktu'}</span>
                </p>
                <p
                  className={`tabular-nums text-xl sm:text-2xl lg:text-3xl font-black leading-none mt-1 ${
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

        {/* PITA NAMA PLENO YANG DITAMPILKAN */}
        <div className="rounded-2xl bg-[#FFF7ED] border-2 border-[#FDBA74] px-5 py-3.5 sm:px-6 sm:py-4 text-center">
          <p className="text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.18em] text-[#EA580C]">
            DAFTAR HADIR SESI / PLENO
          </p>
          <h2 className="text-lg sm:text-2xl lg:text-3xl font-black text-[#0F2C35] leading-snug mt-1">
            {displayedRecap.nama}
          </h2>
          {displayedRecap.waktu ? (
            <p className="text-xs sm:text-sm font-bold text-[#0F7B8E] mt-1 tabular-nums">
              Jadwal Rundown: {displayedRecap.waktu} WITA
            </p>
          ) : null}
        </div>

        {/* 2. AREA FOKUS UTAMA: BARCODE + ALAMAT LINK & JUMLAH PESERTA */}
        <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center py-1">
          {/* KOLOM KIRI: BARCODE / QR BESAR + ALAMAT LINK */}
          <section className="lg:col-span-7 flex flex-col items-center justify-center text-center gap-4">
            <div className="bg-white p-4 sm:p-5 rounded-3xl border-[3px] border-[#0F7B8E] shadow-sm inline-flex items-center justify-center">
              {customBarcodeSrc ? (
                <img
                  src={customBarcodeSrc}
                  alt="Barcode Daftar Hadir"
                  referrerPolicy="no-referrer"
                  className="w-56 h-56 sm:w-72 sm:h-72 lg:w-80 lg:h-80 object-contain"
                />
              ) : (
                <QRCodeSVG
                  value={qrTargetUrl}
                  size={300}
                  level="M"
                  bgColor="#FFFFFF"
                  fgColor="#0F2C35"
                  className="w-56 h-56 sm:w-72 sm:h-72 lg:w-80 lg:h-80"
                />
              )}
            </div>

            <div className="w-full max-w-xl space-y-1.5">
              <p className="text-xs sm:text-sm font-extrabold uppercase tracking-[0.14em] text-[#567682]">
                SCAN BARCODE ATAU BUKA ALAMAT LINK
              </p>
              <div className="rounded-2xl bg-[#F2FAFC] border-2 border-[#0F7B8E]/35 px-5 py-3.5">
                <p className="text-xl sm:text-2xl lg:text-3xl font-black text-[#0F7B8E] tracking-tight break-all leading-snug">
                  {displayedLinkText}
                </p>
              </div>
            </div>
          </section>

          {/* KOLOM KANAN: JUMLAH PESERTA HADIR PLENO TERPILIH */}
          <section className="lg:col-span-5 flex flex-col justify-center">
            <div className="rounded-3xl bg-[#F7FBFC] border-2 border-[#D4E7EE] p-6 sm:p-7 lg:p-8 text-center space-y-5">
              <div className="inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-extrabold uppercase tracking-[0.14em] text-[#0F7B8E]">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-live-dot" />
                <Users className="w-4 h-4 shrink-0" />
                <span>JUMLAH PESERTA HADIR</span>
              </div>

              <div className="space-y-1">
                <p className="tabular-nums text-7xl sm:text-8xl lg:text-[96px] font-black leading-none tracking-tight text-[#0F2C35]">
                  {displayedRecap.hadir_valid}
                </p>
                <p className="tabular-nums text-lg sm:text-xl font-extrabold text-[#567682]">
                  dari <span className="text-[#0F2C35]">{displayedRecap.total_terdaftar}</span>{' '}
                  Peserta Terdaftar
                </p>
              </div>

              {/* Persentase & Progress Bar Jelas */}
              <div className="space-y-2.5 pt-2 border-t border-[#DCEBF0]">
                <div className="flex items-center justify-between text-sm sm:text-base font-extrabold">
                  <span className="text-[#4C6B76]">Persentase Kehadiran</span>
                  <span className="tabular-nums text-emerald-700 text-xl sm:text-2xl">
                    {displayedRecap.persentase.toFixed(1)}%
                  </span>
                </div>
                <div className="w-full h-4 rounded-full bg-[#E1EEF2] overflow-hidden p-0.5">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#10B981] via-[#0F7B8E] to-[#F97316] transition-all duration-700"
                    style={{ width: `${Math.min(100, displayedRecap.persentase)}%` }}
                  />
                </div>
                <p className="text-xs sm:text-sm font-semibold text-[#567682] tabular-nums">
                  Belum mengisi daftar hadir:{' '}
                  <strong className="text-[#0F2C35]">{remainingToRegister}</strong> peserta
                </p>
              </div>
            </div>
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
          className="fixed bottom-4 left-4 z-50 min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0F7B8E] hover:bg-[#0B6677] text-white text-xs font-bold shadow-lg flex items-center gap-2 cursor-pointer transition"
        >
          <Maximize2 className="w-4 h-4 shrink-0" />
          <span>Klik untuk Layar Penuh</span>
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
        className="fixed bottom-4 right-4 z-50 min-h-[42px] px-3.5 py-2 rounded-xl bg-white/95 hover:bg-red-50 border border-[#CBE0E7] hover:border-red-300 text-[#4C6B76] hover:text-red-700 text-xs font-bold shadow-md flex items-center gap-1.5 cursor-pointer transition opacity-80 hover:opacity-100"
      >
        <X className="w-4 h-4 shrink-0" />
        <span>Tutup (Esc)</span>
      </button>
    </div>
  );
};
