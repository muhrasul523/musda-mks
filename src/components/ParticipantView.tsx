import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Expand,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import {
  AttendanceReceipt,
  DashboardData,
  GpsState,
  Participant,
  ParticipantSessionRecord,
} from '../types/presensi';
import {
  checkParticipant,
  DEFAULT_EVENT_FLYER,
  DEMO_SAMPLE_WA_NUMBERS,
  EVENT_META,
  isGasConfigured,
  submitPresensi,
} from '../services/presensiApi';
import {
  calculateHaversineMeters,
  computeCountdown,
  formatDateTimeId,
  formatDistanceId,
  normalizeWhatsApp,
  reverseGeocodeIndonesia,
} from '../utils/geo';
import {
  getAllSavedReceipts,
  getOrCreateDeviceId,
  getSavedParticipant,
  resolvePublicAsset,
  saveParticipantLocal,
  saveReceiptLocal,
} from '../utils/device';
import { BrandLogo } from './BrandLogo';
import { CircularProgressRing } from './CircularProgressRing';
import { AttendanceReceiptCard } from './AttendanceReceiptCard';

interface ParticipantViewProps {
  dashboard: DashboardData;
  onDashboardUpdate: (next: DashboardData) => void;
  cacheVersion: number;
}

export const ParticipantView: React.FC<ParticipantViewProps> = ({
  dashboard,
  onDashboardUpdate,
  cacheVersion,
}) => {
  const { config } = dashboard;
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);
  const demoMode = !isGasConfigured();
  const flyerSrc = useMemo(() => resolvePublicAsset(DEFAULT_EVENT_FLYER), []);
  const [flyerModalOpen, setFlyerModalOpen] = useState(false);

  // Sesi yang dipilih peserta (default otomatis mengikuti sesi aktif sekarang)
  const [selectedSesi, setSelectedSesi] = useState<string>(config.sesi_aktif);

  useEffect(() => {
    setSelectedSesi(config.sesi_aktif);
  }, [config.sesi_aktif]);

  // Countdown tick setiap 1 detik
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const countdown = useMemo(
    () => computeCountdown(config.sesi_berakhir_iso, nowMs),
    [config.sesi_berakhir_iso, nowMs]
  );

  // State Identitas Peserta (Registrasi Awal: WA + Nama Lengkap + Pilih Departemen)
  const [waInput, setWaInput] = useState('');
  const [namaInput, setNamaInput] = useState('');
  const [departemenInput, setDepartemenInput] = useState('');
  const [lockedParticipant, setLockedParticipant] = useState<Participant | null>(null);
  const [verifiedParticipant, setVerifiedParticipant] = useState<Participant | null>(null);
  const [checkingWa, setCheckingWa] = useState(false);
  const [waNotice, setWaNotice] = useState<{ type: 'info' | 'error'; text: string } | null>(null);
  const [personalHistory, setPersonalHistory] = useState<ParticipantSessionRecord[]>([]);

  // State Presensi & Bukti Hadir
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isDuplicateReceipt, setIsDuplicateReceipt] = useState(false);

  // Sinkronkan identitas tersimpan & riwayat kehadiran pribadi dari HP + backend
  useEffect(() => {
    const saved = getSavedParticipant();
    const localReceipts = getAllSavedReceipts();

    if (saved) {
      setLockedParticipant(saved);
      setVerifiedParticipant(saved);
      setWaInput(saved.nomor_wa);
      setNamaInput(saved.nama_lengkap);
      setDepartemenInput(saved.departemen);

      const initialHistory: ParticipantSessionRecord[] = config.daftar_sesi.map((s) => {
        const rec = localReceipts[s] || null;
        return {
          sesi: s,
          status: rec ? rec.status : 'BELUM HADIR',
          timestamp: rec?.timestamp,
          receipt: rec,
        };
      });
      setPersonalHistory(initialHistory);

      void checkParticipant(saved.nomor_wa, deviceId, config.sesi_aktif)
        .then((res) => {
          if (res.ok && res.riwayat_peserta) {
            setPersonalHistory(res.riwayat_peserta);
            res.riwayat_peserta.forEach((item) => {
              if (item.receipt) saveReceiptLocal(item.receipt);
            });
          }
        })
        .catch(() => {
          // Gunakan catatan lokal jika koneksi sedang lambat
        });
    } else {
      setLockedParticipant(null);
      setVerifiedParticipant(null);
      setWaInput('');
      setNamaInput('');
      setDepartemenInput('');
      setPersonalHistory([]);
    }

    setIsDuplicateReceipt(false);
    setWaNotice(null);
    setSubmitError(null);
  }, [config.daftar_sesi, config.sesi_aktif, deviceId, cacheVersion]);

  // Bukti kehadiran untuk sesi yang sedang dipilih
  const activeSessionReceipt: AttendanceReceipt | null = useMemo(() => {
    const match = personalHistory.find((h) => h.sesi === selectedSesi);
    return match?.receipt || null;
  }, [personalHistory, selectedSesi]);

  // State Lokasi Peserta
  const [gps, setGps] = useState<GpsState>({
    status: 'idle',
    latitude: null,
    longitude: null,
    accuracy: null,
    distanceMeters: null,
    region: null,
    regionLoading: false,
    errorMessage: null,
    isSimulated: false,
    updatedAt: null,
  });

  const applyCoordinates = useCallback(
    async (lat: number, lng: number, accuracy: number, isSimulated = false) => {
      const dist = calculateHaversineMeters(lat, lng, config.target_lat, config.target_lng);
      setGps({
        status: 'ready',
        latitude: lat,
        longitude: lng,
        accuracy: Math.round(accuracy),
        distanceMeters: dist,
        region: null,
        regionLoading: true,
        errorMessage: null,
        isSimulated,
        updatedAt: new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      });

      const region = await reverseGeocodeIndonesia(lat, lng);
      setGps((prev) => ({
        ...prev,
        region,
        regionLoading: false,
      }));
    },
    [config.target_lat, config.target_lng]
  );

  const requestLocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGps((prev) => ({
        ...prev,
        status: 'error',
        errorMessage: 'HP ini belum mengaktifkan layanan lokasi.',
      }));
      return;
    }

    setGps((prev) => ({
      ...prev,
      status: 'loading',
      errorMessage: null,
    }));

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void applyCoordinates(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.accuracy || 15,
          false
        );
      },
      (err) => {
        let msg = 'Lokasi belum terbaca. Pastikan izin lokasi pada HP Anda aktif.';
        if (err.code === err.PERMISSION_DENIED) {
          msg =
            'Izin lokasi belum diizinkan. Mohon aktifkan izin lokasi agar kehadiran di lokasi acara dapat dikenali.';
        } else if (err.code === err.TIMEOUT) {
          msg = 'Pencarian lokasi terlalu lama. Tekan tombol Perbarui Lokasi untuk mencoba lagi.';
        }
        setGps((prev) => ({
          ...prev,
          status: 'error',
          errorMessage: msg,
        }));
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      }
    );
  }, [applyCoordinates]);

  useEffect(() => {
    requestLocation();
  }, [requestLocation]);

  useEffect(() => {
    setGps((prev) => {
      if (prev.status !== 'ready' || prev.latitude === null || prev.longitude === null) {
        return prev;
      }
      return {
        ...prev,
        distanceMeters: calculateHaversineMeters(
          prev.latitude,
          prev.longitude,
          config.target_lat,
          config.target_lng
        ),
      };
    });
  }, [config.target_lat, config.target_lng]);

  const simulateLocationPreset = (mode: 'inside' | 'outside') => {
    if (mode === 'inside') {
      void applyCoordinates(config.target_lat + 0.00024, config.target_lng + 0.00021, 12, true);
    } else {
      void applyCoordinates(config.target_lat + 0.0142, config.target_lng + 0.0089, 24, true);
    }
  };

  // Cek Nomor WA (Opsional jika sudah terdaftar sebelumnya -> auto-isi Nama & Departemen)
  const handleCheckWa = async (overrideWa?: string) => {
    const targetWa = (overrideWa ?? waInput).trim();
    if (!targetWa) {
      setWaNotice({ type: 'error', text: 'Masukkan Nomor WhatsApp Anda terlebih dahulu.' });
      return;
    }

    setCheckingWa(true);
    setWaNotice(null);
    setSubmitError(null);
    setIsDuplicateReceipt(false);

    try {
      const res = await checkParticipant(targetWa, deviceId, selectedSesi);
      if (!res.ok || !res.peserta) {
        setVerifiedParticipant(null);
        setPersonalHistory([]);
        if (res.code === 'NOT_FOUND') {
          setWaNotice({
            type: 'info',
            text: 'Nomor WA baru. Silakan isi Nama Lengkap dan pilih Departemen di bawah lalu tekan Konfirmasi Hadir.',
          });
        } else {
          setWaNotice({
            type: 'error',
            text: res.error || 'Nomor WhatsApp tidak dapat digunakan.',
          });
        }
        return;
      }

      setVerifiedParticipant(res.peserta);
      setWaInput(res.peserta.nomor_wa);
      setNamaInput(res.peserta.nama_lengkap);
      setDepartemenInput(res.peserta.departemen);

      if (res.riwayat_peserta) {
        setPersonalHistory(res.riwayat_peserta);
        res.riwayat_peserta.forEach((item) => {
          if (item.receipt) saveReceiptLocal(item.receipt);
        });
      }

      if (res.sudah_presensi && res.bukti_presensi) {
        saveParticipantLocal(res.peserta);
        saveReceiptLocal(res.bukti_presensi);
        setLockedParticipant(res.peserta);
        setIsDuplicateReceipt(true);
      }
    } catch {
      setWaNotice({
        type: 'error',
        text: 'Kendala koneksi saat memeriksa nomor WhatsApp. Silakan coba lagi.',
      });
    } finally {
      setCheckingWa(false);
    }
  };

  // Kirim Kehadiran (Registrasi otomatis jika peserta baru: WA + Nama + Departemen)
  const handleSubmitPresensi = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const activePerson = lockedParticipant || verifiedParticipant;
    const finalWa = (activePerson?.nomor_wa || waInput).trim();
    const finalNama = (activePerson?.nama_lengkap || namaInput).trim();
    const finalDept = (activePerson?.departemen || departemenInput).trim();

    if (normalizeWhatsApp(finalWa).length < 9) {
      setSubmitError('Masukkan Nomor WhatsApp yang valid (minimal 9 digit).');
      return;
    }
    if (!finalNama) {
      setSubmitError('Silakan isi Nama Lengkap Anda terlebih dahulu.');
      return;
    }
    if (!finalDept) {
      setSubmitError('Silakan pilih Departemen Anda terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    try {
      const lat = gps.latitude ?? 0;
      const lng = gps.longitude ?? 0;
      const dist =
        gps.distanceMeters !== null
          ? gps.distanceMeters
          : lat !== 0 && lng !== 0
            ? calculateHaversineMeters(lat, lng, config.target_lat, config.target_lng)
            : config.radius_meter + 500;

      const res = await submitPresensi({
        wa: finalWa,
        nama_lengkap: finalNama,
        departemen: finalDept,
        device_id: deviceId,
        sesi: selectedSesi,
        latitude: lat,
        longitude: lng,
        akurasi_meter: gps.accuracy ?? 0,
        jarak_meter: dist,
        desa_kelurahan: gps.region?.desaKelurahan || 'Tidak terbaca',
        kecamatan: gps.region?.kecamatan || '-',
        kabupaten_kota: gps.region?.kabupatenKota || '-',
        provinsi: gps.region?.provinsi || '-',
      });

      if (!res.ok || !res.bukti_presensi) {
        setSubmitError(res.error || 'Kehadiran belum berhasil dicatat. Silakan coba lagi.');
        return;
      }

      const confirmedParticipant: Participant = res.peserta || {
        id_peserta: res.bukti_presensi.id_peserta,
        nama_lengkap: res.bukti_presensi.nama_lengkap,
        departemen: res.bukti_presensi.departemen,
        nomor_wa: res.bukti_presensi.nomor_wa,
        device_locked: true,
      };

      saveParticipantLocal(confirmedParticipant);
      saveReceiptLocal(res.bukti_presensi);
      setLockedParticipant(confirmedParticipant);
      setVerifiedParticipant(confirmedParticipant);
      setWaInput(confirmedParticipant.nomor_wa);
      setNamaInput(confirmedParticipant.nama_lengkap);
      setDepartemenInput(confirmedParticipant.departemen);
      setWaNotice(null);
      setIsDuplicateReceipt(Boolean(res.duplicate));

      if (res.riwayat_peserta) {
        setPersonalHistory(res.riwayat_peserta);
      } else {
        setPersonalHistory((prev) =>
          config.daftar_sesi.map((s) => {
            if (s === res.bukti_presensi!.sesi) {
              return {
                sesi: s,
                status: res.bukti_presensi!.status,
                timestamp: res.bukti_presensi!.timestamp,
                receipt: res.bukti_presensi!,
              };
            }
            const existing = prev.find((p) => p.sesi === s);
            return existing || { sesi: s, status: 'BELUM HADIR', receipt: null };
          })
        );
      }

      if (res.dashboard) {
        onDashboardUpdate(res.dashboard);
      }
    } catch {
      setSubmitError('Koneksi terganggu saat mengirim kehadiran. Silakan coba kembali.');
    } finally {
      setSubmitting(false);
    }
  };

  const isInsideRadius =
    gps.status === 'ready' &&
    gps.distanceMeters !== null &&
    gps.distanceMeters <= config.radius_meter;

  const isOutsideRadius =
    gps.status === 'ready' &&
    gps.distanceMeters !== null &&
    gps.distanceMeters > config.radius_meter;

  const activeParticipant = lockedParticipant || verifiedParticipant;

  // Hitung persentase kehadiran pribadi peserta di seluruh pleno
  const personalStats = useMemo(() => {
    const totalSesi = config.daftar_sesi.length;
    if (!activeParticipant || totalSesi === 0) {
      return { hadirSah: 0, totalSesi, persentase: 0 };
    }
    const hadirSah = personalHistory.filter((item) => item.status === 'VALID').length;
    const persentase = Math.round((hadirSah / totalSesi) * 100);
    return { hadirSah, totalSesi, persentase };
  }, [activeParticipant, config.daftar_sesi.length, personalHistory]);

  const canSubmitForm = Boolean(
    activeParticipant ||
      (normalizeWhatsApp(waInput).length >= 9 && namaInput.trim().length > 0 && departemenInput)
  );

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header Bersih Musyawarah Daerah V */}
      <header className="w-full max-w-4xl mx-auto px-4 pt-6 pb-4 sm:px-6">
        <div className="bento-card-elevated rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <BrandLogo logoUrl={config.logo_url} alt={config.nama_kegiatan} size="md" />
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-bold tracking-[0.12em] text-[#0F7B8E] uppercase truncate">
                Daftar Hadir Peserta
              </p>
              <h1 className="text-lg sm:text-2xl font-black tracking-tight leading-tight musda-title-gradient">
                {EVENT_META.shortTitle}
              </h1>
              <p className="text-xs sm:text-sm font-bold text-[#0F2C35] leading-snug">
                {config.nama_kegiatan.includes('Musyawarah Daerah V')
                  ? EVENT_META.organization
                  : config.nama_kegiatan}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setFlyerModalOpen(true)}
            className="self-start sm:self-center inline-flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[#F4FAFC] hover:bg-[#E7F4F8] border border-[#CBE0E7] text-xs font-bold text-[#0F2C35] shrink-0 whitespace-nowrap transition cursor-pointer"
          >
            <img
              src={flyerSrc}
              alt="Flyer Musyawarah Daerah V"
              referrerPolicy="no-referrer"
              className="w-7 h-9 rounded-md object-cover object-top border border-[#F97316]/35 shrink-0"
            />
            <span>Lihat Flyer</span>
            <Expand className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
          </button>
        </div>

        {/* Info Singkat Tema, Tempat & Jadwal */}
        <div className="mt-3 px-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs text-[#4C6B76]">
          <span className="font-bold text-[#0F7B8E]">“{EVENT_META.theme}”</span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1 font-medium text-[#0F2C35]">
              <MapPin className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
              <span>{EVENT_META.venue}</span>
            </span>
            <span aria-hidden="true" className="text-[#A8C4CE]">·</span>
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
              <span>{EVENT_META.dateLabel}</span>
            </span>
          </div>
        </div>
      </header>

      {/* Konten Utama: Langsung Presensi & Pilih Sesi + Rekap Kehadiran Per Pleno */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-4 pb-10 sm:px-6 space-y-5">
        {/* BAGIAN 1: FORM PRESENSI LANGSUNG & PILIH SESI AKTIF */}
        <section className="bento-card-elevated rounded-2xl p-5 sm:p-6 space-y-5">
          {/* Baris Pilih Sesi Aktif + Sisa Waktu */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E3EFF3]">
            <div className="flex-1 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="pilih-sesi-presensi"
                  className="text-xs font-bold uppercase tracking-wider text-[#0F7B8E]"
                >
                  Pilih Sesi / Pleno
                </label>
                {selectedSesi === config.sesi_aktif ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-live-dot" />
                    <span>Sesi Sedang Berlangsung</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSelectedSesi(config.sesi_aktif)}
                    className="text-[11px] font-bold text-[#F97316] hover:underline cursor-pointer"
                  >
                    Kembali ke sesi aktif
                  </button>
                )}
              </div>

              <select
                id="pilih-sesi-presensi"
                value={selectedSesi}
                onChange={(e) => {
                  setSelectedSesi(e.target.value);
                  setIsDuplicateReceipt(false);
                  setSubmitError(null);
                }}
                className="w-full min-h-[48px] px-4 rounded-xl bg-[#F6FBFC] border border-[#C6DEE6] focus:border-[#0F7B8E] text-sm sm:text-base font-bold text-[#0F2C35] focus:outline-none cursor-pointer"
              >
                {config.daftar_sesi.map((sesi) => (
                  <option key={sesi} value={sesi}>
                    {sesi}
                    {sesi === config.sesi_aktif ? ' (Sedang Berlangsung)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:text-right shrink-0 bg-[#F6FBFC] border border-[#DCEBF0] rounded-xl px-4 py-2.5">
              <p className="text-[11px] font-semibold text-[#567682] flex items-center sm:justify-end gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
                <span>{countdown.isExpired ? 'Waktu sesi selesai' : 'Sisa waktu sesi aktif'}</span>
              </p>
              <p
                className={`tabular-nums text-xl sm:text-2xl font-extrabold tracking-wide mt-0.5 ${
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
          </div>

          {/* Status Lokasi Ringkas (Jika di dalam radius -> TIDAK tampilkan jarak meter) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#0F2C35] flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-[#0F7B8E] shrink-0" />
                <span>Lokasi Kehadiran</span>
              </span>
              <button
                type="button"
                onClick={requestLocation}
                disabled={gps.status === 'loading'}
                className="text-xs font-semibold text-[#0F7B8E] hover:text-[#0A5D6C] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 shrink-0 ${gps.status === 'loading' ? 'animate-spin' : ''}`}
                />
                <span>Perbarui Lokasi</span>
              </button>
            </div>

            {gps.status === 'loading' || gps.status === 'idle' ? (
              <div className="rounded-xl bg-[#F4FAFC] border border-[#DCEBF0] px-4 py-3 flex items-center gap-2.5 text-xs font-medium text-[#4C6B76]">
                <Loader2 className="w-4 h-4 text-[#0F7B8E] animate-spin shrink-0" />
                <span>Sedang memastikan lokasi Anda...</span>
              </div>
            ) : null}

            {gps.status === 'error' ? (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 space-y-2.5">
                <div className="flex items-start gap-2 text-xs text-amber-900 leading-relaxed">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>{gps.errorMessage}</span>
                </div>
                {demoMode ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => simulateLocationPreset('inside')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer hover:bg-emerald-700 transition"
                    >
                      Coba Posisi di Lokasi Acara
                    </button>
                    <button
                      type="button"
                      onClick={() => simulateLocationPreset('outside')}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 text-white text-xs font-semibold cursor-pointer hover:bg-amber-600 transition"
                    >
                      Coba Posisi di Luar Acara
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {gps.status === 'ready' && gps.distanceMeters !== null ? (
              <div className="space-y-2">
                {isInsideRadius ? (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs sm:text-sm font-bold text-emerald-800 flex items-center gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Anda berada di lokasi kegiatan</span>
                  </div>
                ) : isOutsideRadius ? (
                  <div className="rounded-xl bg-amber-50 border border-amber-300 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5 leading-relaxed">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Anda berada di luar area kegiatan (jarak Anda:{' '}
                      <strong className="tabular-nums">
                        {formatDistanceId(gps.distanceMeters)}
                      </strong>
                      , batas <strong className="tabular-nums">{config.radius_meter} m</strong>).
                      Harap mendekat ke lokasi acara. Jika tetap mengisi daftar hadir sekarang,
                      catatan tetap masuk namun belum terhitung sebagai hadir sah.
                    </span>
                  </div>
                ) : null}

                {gps.region ? (
                  <p className="text-xs text-[#506F7A] px-1 leading-relaxed">
                    Wilayah terdeteksi: Kel./Desa{' '}
                    <span className="font-semibold text-[#0F2C35]">{gps.region.desaKelurahan}</span>,
                    Kec. <span className="font-semibold text-[#0F2C35]">{gps.region.kecamatan}</span>,{' '}
                    <span className="font-semibold text-[#0F2C35]">{gps.region.kabupatenKota}</span>,{' '}
                    <span className="font-semibold text-[#0F2C35]">{gps.region.provinsi}</span>
                  </p>
                ) : null}

                {demoMode ? (
                  <div className="flex flex-wrap items-center gap-2 px-1 pt-0.5 text-[11px] text-[#567682]">
                    <span>Uji lokasi:</span>
                    <button
                      type="button"
                      onClick={() => simulateLocationPreset('inside')}
                      className="text-emerald-700 font-semibold underline underline-offset-2 cursor-pointer"
                    >
                      Di Lokasi Acara
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => simulateLocationPreset('outside')}
                      className="text-amber-700 font-semibold underline underline-offset-2 cursor-pointer"
                    >
                      Di Luar Lokasi
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Jika sudah hadir di sesi yang dipilih -> tampilkan Bukti Kehadiran */}
          {activeSessionReceipt ? (
            <AttendanceReceiptCard
              receipt={activeSessionReceipt}
              config={config}
              isDuplicateMessage={isDuplicateReceipt}
            />
          ) : (
            <form
              onSubmit={(e) => void handleSubmitPresensi(e)}
              className="space-y-4 pt-3 border-t border-[#E3EFF3]"
            >
              {/* 1. Input Nomor WhatsApp */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label
                    htmlFor="input-wa-peserta"
                    className="text-xs font-bold text-[#0F2C35]"
                  >
                    Nomor WhatsApp Peserta
                  </label>
                  {lockedParticipant ? (
                    <span className="text-[11px] font-bold text-emerald-700">
                      Identitas Anda Tersimpan di HP Ini
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    id="input-wa-peserta"
                    type="tel"
                    inputMode="tel"
                    value={waInput}
                    readOnly={Boolean(lockedParticipant)}
                    onChange={(e) => {
                      setWaInput(e.target.value);
                      setWaNotice(null);
                      setSubmitError(null);
                      if (verifiedParticipant && !lockedParticipant) {
                        setVerifiedParticipant(null);
                        setPersonalHistory([]);
                      }
                    }}
                    placeholder="Masukkan nomor WhatsApp (contoh: 081234567890)"
                    className={`flex-1 min-h-[48px] px-4 rounded-xl border text-sm font-semibold tabular-nums text-[#0F2C35] placeholder:text-[#8BA6B0] focus:outline-none transition ${
                      lockedParticipant
                        ? 'bg-[#F1F8FA] border-emerald-300 text-[#0F2C35] cursor-not-allowed'
                        : 'bg-white border-[#C6DEE6] focus:border-[#0F7B8E]'
                    }`}
                  />

                  {!lockedParticipant ? (
                    <button
                      type="button"
                      onClick={() => void handleCheckWa()}
                      disabled={checkingWa || !waInput.trim()}
                      className="min-h-[48px] px-4 rounded-xl bg-[#F3F9FB] hover:bg-[#E4F2F6] border border-[#CBE0E7] text-xs sm:text-sm font-bold text-[#0F7B8E] flex items-center justify-center gap-2 shrink-0 whitespace-nowrap transition cursor-pointer disabled:opacity-50"
                    >
                      {checkingWa ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      ) : (
                        <Search className="w-4 h-4 shrink-0" />
                      )}
                      <span>Cek Nomor</span>
                    </button>
                  ) : null}
                </div>

                {demoMode && !lockedParticipant && !verifiedParticipant ? (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#567682]">
                    <span>Nomor contoh (atau ketik nomor baru Anda):</span>
                    {DEMO_SAMPLE_WA_NUMBERS.map((sample) => (
                      <button
                        key={sample.wa}
                        type="button"
                        onClick={() => {
                          setWaInput(sample.wa);
                          void handleCheckWa(sample.wa);
                        }}
                        className="tabular-nums font-bold text-[#0F7B8E] hover:text-[#F97316] underline underline-offset-2 cursor-pointer"
                      >
                        {sample.wa}
                      </button>
                    ))}
                  </div>
                ) : null}

                {waNotice ? (
                  <div
                    className={`rounded-xl px-3.5 py-2.5 text-xs font-medium flex items-start gap-2 border ${
                      waNotice.type === 'error'
                        ? 'bg-red-50 border-red-200 text-red-800'
                        : 'bg-[#F2FAFC] border-[#CBE0E7] text-[#0F2C35]'
                    }`}
                  >
                    {waNotice.type === 'error' ? (
                      <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-[#0F7B8E] shrink-0 mt-0.5" />
                    )}
                    <span>{waNotice.text}</span>
                  </div>
                ) : null}
              </div>

              {/* 2. Jika sudah terverifikasi/terkunci -> tampilkan ringkasan identitas.
                     Jika registrasi pertama kali -> input Nama Lengkap & Pilih Departemen langsung! */}
              {activeParticipant ? (
                <div className="rounded-xl bg-[#F4FAFC] border border-[#D4E7EE] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[11px] font-semibold text-[#567682]">Nama Peserta</p>
                    <p className="text-base font-extrabold text-[#0F2C35] leading-snug">
                      {activeParticipant.nama_lengkap}
                    </p>
                  </div>
                  <div className="sm:text-right space-y-0.5">
                    <p className="text-[11px] font-semibold text-[#567682] flex items-center sm:justify-end gap-1">
                      <Building2 className="w-3.5 h-3.5 text-[#0F7B8E] shrink-0" />
                      <span>Departemen</span>
                    </p>
                    <p className="text-xs sm:text-sm font-bold text-[#0E6474]">
                      {activeParticipant.departemen}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="input-nama-peserta"
                      className="text-xs font-bold text-[#0F2C35] flex items-center gap-1.5"
                    >
                      <User className="w-3.5 h-3.5 text-[#0F7B8E] shrink-0" />
                      <span>Nama Lengkap</span>
                    </label>
                    <input
                      id="input-nama-peserta"
                      type="text"
                      value={namaInput}
                      onChange={(e) => {
                        setNamaInput(e.target.value);
                        setSubmitError(null);
                      }}
                      placeholder="Masukkan nama lengkap Anda"
                      className="w-full min-h-[48px] px-4 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-sm font-semibold text-[#0F2C35] placeholder:text-[#8BA6B0] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="pilih-departemen-peserta"
                      className="text-xs font-bold text-[#0F2C35] flex items-center gap-1.5"
                    >
                      <Building2 className="w-3.5 h-3.5 text-[#0F7B8E] shrink-0" />
                      <span>Pilih Departemen</span>
                    </label>
                    <select
                      id="pilih-departemen-peserta"
                      value={departemenInput}
                      onChange={(e) => {
                        setDepartemenInput(e.target.value);
                        setSubmitError(null);
                      }}
                      className="w-full min-h-[48px] px-4 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-sm font-semibold text-[#0F2C35] focus:outline-none cursor-pointer"
                    >
                      <option value="">-- Pilih Departemen --</option>
                      {config.daftar_departemen.map((dept) => (
                        <option key={dept.nama} value={dept.nama}>
                          {dept.nama}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {submitError ? (
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              ) : null}

              {/* Tombol Konfirmasi Hadir Full-Width (Tetap Aktif walau di luar radius) */}
              <button
                type="submit"
                disabled={submitting || !canSubmitForm}
                className="w-full min-h-[54px] px-5 py-3.5 rounded-2xl bg-gradient-to-r from-[#10B981] via-[#0F7B8E] to-[#0E7490] hover:brightness-105 active:scale-[0.99] text-white font-extrabold text-sm sm:text-base tracking-wide shadow-lg shadow-teal-900/15 flex items-center justify-center gap-2.5 transition cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                    <span>MENCATAT KEHADIRAN...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    <span className="truncate">
                      KONFIRMASI HADIR • {selectedSesi.toUpperCase()}
                    </span>
                  </>
                )}
              </button>
            </form>
          )}
        </section>

        {/* BAGIAN 2: REKAP KEHADIRAN PESERTA DI SETIAP PLENO & PERSENTASENYA */}
        <section className="bento-card rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base sm:text-lg font-extrabold text-[#0F2C35] flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-[#F97316] shrink-0" />
                <span>
                  {activeParticipant
                    ? 'Rekap Kehadiran Anda di Setiap Pleno'
                    : 'Rekap Kehadiran Setiap Pleno'}
                </span>
              </h2>
              <p className="text-xs text-[#567682] leading-relaxed">
                {activeParticipant
                  ? `Anda tercatat hadir sah pada ${personalStats.hadirSah} dari ${personalStats.totalSesi} sesi Musda V.`
                  : 'Isi data kehadiran Anda di atas untuk melihat catatan kehadiran pribadi di setiap pleno.'}
              </p>
            </div>

            <CircularProgressRing
              percentage={
                activeParticipant ? personalStats.persentase : dashboard.persentase_sesi_aktif
              }
              size={78}
              strokeWidth={7}
              label={activeParticipant ? 'Anda' : 'Aktif'}
            />
          </div>

          <div className="divide-y divide-[#E4EFF3] border-t border-[#E4EFF3]">
            {dashboard.rekap_sesi.map((sesiRecap) => {
              const myRecord = personalHistory.find((h) => h.sesi === sesiRecap.nama);
              const myStatus = myRecord?.status || 'BELUM HADIR';
              const isSelected = selectedSesi === sesiRecap.nama;

              return (
                <button
                  key={sesiRecap.nama}
                  type="button"
                  onClick={() => setSelectedSesi(sesiRecap.nama)}
                  className={`w-full py-3.5 px-2.5 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition cursor-pointer rounded-xl ${
                    isSelected ? 'bg-[#F1F9FB]' : 'hover:bg-[#F7FBFC]'
                  }`}
                >
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-[#0F2C35]">{sesiRecap.nama}</span>
                      {sesiRecap.aktif ? (
                        <span className="text-[11px] font-bold text-[#F97316]">
                          · Sedang Berlangsung
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-3 text-xs text-[#567682] flex-wrap">
                      {sesiRecap.waktu ? (
                        <span className="tabular-nums font-medium">{sesiRecap.waktu} WITA ·</span>
                      ) : null}
                      <span className="tabular-nums font-semibold text-[#0F7B8E]">
                        Kehadiran pleno: {sesiRecap.persentase.toFixed(0)}% ({sesiRecap.hadir_valid}/
                        {sesiRecap.total_terdaftar})
                      </span>
                      {myRecord?.timestamp ? (
                        <span className="tabular-nums text-[11px] text-[#567682]">
                          · Hadir {formatDateTimeId(myRecord.timestamp)}
                        </span>
                      ) : null}
                    </div>

                    <div className="w-full max-w-xs h-1.5 rounded-full bg-[#E3EFF3] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#10B981] to-[#0F7B8E]"
                        style={{ width: `${Math.min(100, sesiRecap.persentase)}%` }}
                      />
                    </div>
                  </div>

                  {activeParticipant ? (
                    <div className="shrink-0">
                      {myStatus === 'VALID' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>Hadir Sah</span>
                        </span>
                      ) : myStatus === 'DI LUAR LOKASI' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>Di Luar Lokasi</span>
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-[#7A98A3]">Belum Hadir</span>
                      )}
                    </div>
                  ) : null}
                </button>
              );
            })}
          </div>
        </section>
      </main>

      {/* Footer Bersih Tanpa Link/Istilah Teknis */}
      <footer className="w-full max-w-4xl mx-auto px-4 py-5 sm:px-6 border-t border-[#E1EEF2] text-center text-xs text-[#5D7C87]">
        <p className="font-semibold text-[#0F2C35]">
          {EVENT_META.shortTitle} · {EVENT_META.organization}
        </p>
        <p className="mt-0.5">
          {EVENT_META.venue}, Makassar · {EVENT_META.website}
        </p>
      </footer>

      {/* Lightbox Flyer Resmi Musda V */}
      {flyerModalOpen ? (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Flyer Musyawarah Daerah V"
          onClick={() => setFlyerModalOpen(false)}
        >
          <div
            className="relative max-w-lg w-full bg-white border border-[#D4E7EE] rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#E3EFF3] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#EA580C] uppercase truncate">
                  {EVENT_META.shortTitle}
                </p>
                <p className="text-xs font-semibold text-[#0F2C35] truncate">
                  {EVENT_META.organization}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFlyerModalOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-[#F2F8FA] hover:bg-[#E2F0F4] text-[#0F2C35] flex items-center justify-center cursor-pointer transition"
                aria-label="Tutup Flyer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-y-auto bg-[#F8FCFD] p-2">
              <img
                src={flyerSrc}
                alt="Flyer Resmi Musyawarah Daerah V DPD Wahdah Islamiyah Makassar"
                referrerPolicy="no-referrer"
                className="w-full h-auto rounded-xl"
              />
            </div>
            <div className="px-4 py-3 border-t border-[#E3EFF3] text-[11px] text-[#506F7A] flex flex-wrap items-center justify-between gap-2">
              <span>
                {EVENT_META.venue} · {EVENT_META.dateLabel}
              </span>
              <span className="font-bold text-[#0F7B8E]">{EVENT_META.timeLabel}</span>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
