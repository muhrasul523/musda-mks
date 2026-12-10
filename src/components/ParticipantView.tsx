import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  Expand,
  Lock,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  RefreshCw,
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
  formatDateTimeId,
  formatDistanceId,
  normalizeWhatsApp,
  reverseGeocodeIndonesia,
} from '../utils/geo';
import {
  clearLocalParticipantCache,
  getAllSavedReceipts,
  getOrCreateDeviceId,
  getSavedParticipant,
  replaceAllSavedReceipts,
  resolvePublicAsset,
  saveParticipantLocal,
  saveReceiptLocal,
} from '../utils/device';
import { BrandLogo } from './BrandLogo';
import { CircularProgressRing } from './CircularProgressRing';
import { AttendanceReceiptCard } from './AttendanceReceiptCard';
import {
  OrbitalPulseLoader,
  ShimmerTopBar,
  SMOOTH_EASE,
  WaveDotsLoader,
} from './SmoothLoader';

interface ParticipantViewProps {
  dashboard: DashboardData;
  onDashboardUpdate: (next: DashboardData) => void;
  cacheVersion: number;
}

type PublicStep = 'enter_wa' | 'presensi';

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
  const [developerModalOpen, setDeveloperModalOpen] = useState(false);

  // Daftar sesi yang SEDANG AKTIF (bisa 1, 2, atau lebih secara bersamaan)
  const activeSessions = useMemo(() => {
    const activeList = config.daftar_sesi_detail.filter((s) => Boolean(s.aktif));
    return activeList;
  }, [config.daftar_sesi_detail]);

  // Sesi aktif yang sedang dipilih peserta
  const [selectedSesi, setSelectedSesi] = useState<string>(
    () => activeSessions[0]?.nama || ''
  );

  // Pastikan selectedSesi selalu merupakan salah satu sesi yang sedang aktif
  useEffect(() => {
    if (activeSessions.length === 0) {
      setSelectedSesi('');
      return;
    }
    const stillActive = activeSessions.some((s) => s.nama === selectedSesi);
    if (!stillActive) {
      setSelectedSesi(activeSessions[0].nama);
    }
  }, [activeSessions, selectedSesi]);

  // Alur 2 Langkah: Step 1 (Input & Cek Nomor WA saja) -> Step 2 (Presensi)
  const [step, setStep] = useState<PublicStep>('enter_wa');
  const [waInput, setWaInput] = useState('');
  const [checkedWa, setCheckedWa] = useState('');
  const [namaInput, setNamaInput] = useState('');
  const [departemenInput, setDepartemenInput] = useState('');
  const [lockedParticipant, setLockedParticipant] = useState<Participant | null>(null);
  const [verifiedParticipant, setVerifiedParticipant] = useState<Participant | null>(null);
  const [checkingWa, setCheckingWa] = useState(false);
  const [waError, setWaError] = useState<string | null>(null);
  const [personalHistory, setPersonalHistory] = useState<ParticipantSessionRecord[]>([]);

  // State Presensi & Bukti Hadir
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isDuplicateReceipt, setIsDuplicateReceipt] = useState(false);

  // Simpan referensi config terbaru tanpa memicu reset form peserta saat data diperbarui
  const configRef = useRef(config);
  configRef.current = config;

  // Sinkronkan identitas tersimpan di HP dengan Google Sheets:
  // Jika data peserta dihapus di Sheet ATAU kunci HP sudah di-reset oleh Admin di /admin,
  // otomatis bersihkan cache lokal HP dan kembalikan ke Langkah 1 (input WA baru).
  useEffect(() => {
    let active = true;
    const saved = getSavedParticipant();
    const localReceipts = getAllSavedReceipts();
    const currentCfg = configRef.current;

    const resetToFreshWaInput = () => {
      clearLocalParticipantCache();
      setLockedParticipant(null);
      setVerifiedParticipant(null);
      setWaInput('');
      setCheckedWa('');
      setNamaInput('');
      setDepartemenInput('');
      setPersonalHistory([]);
      setStep('enter_wa');
      setIsDuplicateReceipt(false);
      setWaError(null);
      setSubmitError(null);
    };

    if (saved) {
      const normalizedSavedWa = normalizeWhatsApp(saved.nomor_wa);
      const cleanSaved: Participant = {
        ...saved,
        nomor_wa: normalizedSavedWa || saved.nomor_wa,
        nama_lengkap: saved.nama_lengkap.toUpperCase(),
      };
      setLockedParticipant(cleanSaved);
      setVerifiedParticipant(cleanSaved);
      setWaInput(cleanSaved.nomor_wa);
      setCheckedWa(cleanSaved.nomor_wa);
      setNamaInput(cleanSaved.nama_lengkap);
      setDepartemenInput(cleanSaved.departemen);
      setStep('presensi');

      const initialHistory: ParticipantSessionRecord[] = currentCfg.daftar_sesi.map((s) => {
        const rec = localReceipts[s] || null;
        return {
          sesi: s,
          status: rec ? rec.status : 'BELUM HADIR',
          timestamp: rec?.timestamp,
          receipt: rec,
        };
      });
      setPersonalHistory(initialHistory);

      void checkParticipant(cleanSaved.nomor_wa, deviceId, currentCfg.sesi_aktif)
        .then((res) => {
          if (!active) return;

          // Kasus 1: Data peserta sudah dihapus di Sheet Peserta atau dipindah ke HP lain
          if (!res.ok && (res.code === 'NOT_FOUND' || res.code === 'DEVICE_MISMATCH')) {
            resetToFreshWaInput();
            return;
          }

          // Kasus 2: Admin telah menekan Reset Kunci HP di menu /admin (device_locked === false)
          if (res.ok && res.peserta && res.peserta.device_locked === false) {
            resetToFreshWaInput();
            return;
          }

          // Kasus 3: Peserta masih aktif & terkunci di HP ini -> sinkronkan profil & riwayat terbaru dari Sheet
          if (res.ok && res.peserta) {
            const cleanServerPeserta: Participant = {
              ...res.peserta,
              nomor_wa: normalizeWhatsApp(res.peserta.nomor_wa) || cleanSaved.nomor_wa,
              nama_lengkap: res.peserta.nama_lengkap.toUpperCase(),
            };
            setLockedParticipant(cleanServerPeserta);
            setVerifiedParticipant(cleanServerPeserta);
            setWaInput(cleanServerPeserta.nomor_wa);
            setCheckedWa(cleanServerPeserta.nomor_wa);
            setNamaInput(cleanServerPeserta.nama_lengkap);
            setDepartemenInput(cleanServerPeserta.departemen);
            saveParticipantLocal(cleanServerPeserta);
          }

          if (res.ok && res.riwayat_peserta) {
            setPersonalHistory(res.riwayat_peserta);
            const serverReceipts = res.riwayat_peserta
              .map((item) => item.receipt)
              .filter((r): r is AttendanceReceipt => Boolean(r));
            replaceAllSavedReceipts(serverReceipts);
          }
        })
        .catch(() => {
          // Gunakan catatan lokal jika koneksi sedang lambat/offline
        });
    } else {
      setLockedParticipant(null);
      setVerifiedParticipant(null);
      setWaInput('');
      setCheckedWa('');
      setNamaInput('');
      setDepartemenInput('');
      setPersonalHistory([]);
      setStep('enter_wa');
    }

    setIsDuplicateReceipt(false);
    setWaError(null);
    setSubmitError(null);

    return () => {
      active = false;
    };
  }, [deviceId, cacheVersion]);

  // Bukti kehadiran untuk sesi aktif yang sedang dipilih
  const activeSessionReceipt: AttendanceReceipt | null = useMemo(() => {
    if (!selectedSesi) return null;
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
        errorMessage: 'Layanan lokasi belum aktif pada HP Anda.',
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
        let msg = 'Lokasi belum aktif. Silakan aktifkan lokasi pada HP Anda lalu tekan tombol Aktifkan Lokasi.';
        if (err.code === err.PERMISSION_DENIED) {
          msg =
            'Izin lokasi belum diizinkan. Aktifkan izin lokasi pada browser/HP Anda lalu tekan tombol Aktifkan Lokasi.';
        } else if (err.code === err.TIMEOUT) {
          msg = 'Lokasi belum terbaca. Pastikan layanan lokasi HP aktif lalu tekan tombol Aktifkan Lokasi.';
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

  // Coba deteksi lokasi otomatis saat halaman dibuka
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

  // Pratinjau format akhir Nomor WA: 6285342576682 (tanpa spasi, +, -)
  const formattedWaPreview = useMemo(() => normalizeWhatsApp(waInput), [waInput]);

  // LANGKAH 1: Cek Nomor WA -> Jika ada ambil data (tidak bisa diedit), jika belum ada isi manual
  const handleCheckWaStep = async (e?: React.FormEvent, overrideWa?: string) => {
    if (e) e.preventDefault();
    const rawWa = (overrideWa ?? waInput).trim();
    const cleanWa = normalizeWhatsApp(rawWa);

    if (cleanWa.length < 9) {
      setWaError('Masukkan Nomor WhatsApp yang valid (minimal 9 digit).');
      return;
    }

    setCheckingWa(true);
    setWaError(null);
    setSubmitError(null);
    setIsDuplicateReceipt(false);

    try {
      const res = await checkParticipant(cleanWa, deviceId, selectedSesi || config.sesi_aktif);

      if (!res.ok) {
        if (res.code === 'NOT_FOUND') {
          // Nomor WA belum terdaftar -> buka langkah presensi untuk isi nama (auto-capslock) & departemen manual
          setVerifiedParticipant(null);
          setCheckedWa(cleanWa);
          setWaInput(cleanWa);
          setNamaInput('');
          setDepartemenInput('');
          setPersonalHistory([]);
          setStep('presensi');
          return;
        }

        // Error lain seperti DEVICE_MISMATCH
        setWaError(res.error || 'Nomor WhatsApp tidak dapat digunakan pada HP ini.');
        return;
      }

      if (res.peserta) {
        const cleanPeserta: Participant = {
          ...res.peserta,
          nomor_wa: normalizeWhatsApp(res.peserta.nomor_wa) || cleanWa,
          nama_lengkap: res.peserta.nama_lengkap.toUpperCase(),
        };
        setVerifiedParticipant(cleanPeserta);
        setCheckedWa(cleanPeserta.nomor_wa);
        setWaInput(cleanPeserta.nomor_wa);
        setNamaInput(cleanPeserta.nama_lengkap);
        setDepartemenInput(cleanPeserta.departemen);

        if (res.riwayat_peserta) {
          setPersonalHistory(res.riwayat_peserta);
          res.riwayat_peserta.forEach((item) => {
            if (item.receipt) saveReceiptLocal(item.receipt);
          });
        } else {
          setPersonalHistory([]);
        }

        if (res.sudah_presensi && res.bukti_presensi) {
          saveParticipantLocal(cleanPeserta);
          saveReceiptLocal(res.bukti_presensi);
          setLockedParticipant(cleanPeserta);
          setIsDuplicateReceipt(true);
        }

        // Buka langkah presensi dengan data peserta terkunci (tidak bisa diedit)
        setStep('presensi');
      }
    } catch {
      setWaError('Kendala koneksi saat memeriksa nomor WhatsApp. Silakan coba lagi.');
    } finally {
      setCheckingWa(false);
    }
  };

  // Kembali ke Step 1 (Hanya jika peserta belum terkunci di HP ini)
  const handleBackToWaStep = () => {
    if (lockedParticipant) return;
    setStep('enter_wa');
    setVerifiedParticipant(null);
    setPersonalHistory([]);
    setSubmitError(null);
    setWaError(null);
    setIsDuplicateReceipt(false);
  };

  // LANGKAH 2: Kirim Kehadiran pada Sesi Aktif yang Dipilih
  const handleSubmitPresensi = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    if (!selectedSesi || !activeSessions.some((s) => s.nama === selectedSesi)) {
      setSubmitError('Pilih sesi yang sedang aktif terlebih dahulu.');
      return;
    }

    const activePerson = lockedParticipant || verifiedParticipant;
    const finalWa = normalizeWhatsApp(activePerson?.nomor_wa || checkedWa || waInput);
    const finalNama = (activePerson?.nama_lengkap || namaInput).trim().toUpperCase();
    const finalDept = (activePerson?.departemen || departemenInput).trim();

    if (finalWa.length < 9) {
      setSubmitError('Nomor WhatsApp tidak valid.');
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

      const confirmedParticipant: Participant = res.peserta
        ? {
            ...res.peserta,
            nomor_wa: normalizeWhatsApp(res.peserta.nomor_wa) || finalWa,
            nama_lengkap: res.peserta.nama_lengkap.toUpperCase(),
          }
        : {
            id_peserta: res.bukti_presensi.id_peserta,
            nama_lengkap: res.bukti_presensi.nama_lengkap.toUpperCase(),
            departemen: res.bukti_presensi.departemen,
            nomor_wa: normalizeWhatsApp(res.bukti_presensi.nomor_wa) || finalWa,
            device_locked: true,
          };

      saveParticipantLocal(confirmedParticipant);
      saveReceiptLocal(res.bukti_presensi);
      setLockedParticipant(confirmedParticipant);
      setVerifiedParticipant(confirmedParticipant);
      setCheckedWa(confirmedParticipant.nomor_wa);
      setWaInput(confirmedParticipant.nomor_wa);
      setNamaInput(confirmedParticipant.nama_lengkap);
      setDepartemenInput(confirmedParticipant.departemen);
      setIsDuplicateReceipt(Boolean(res.duplicate));

      if (res.riwayat_peserta) {
        setPersonalHistory(res.riwayat_peserta);
        res.riwayat_peserta.forEach((item) => {
          if (item.receipt) saveReceiptLocal(item.receipt);
        });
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

  const canSubmitPresensi = Boolean(
    selectedSesi &&
      activeSessions.some((s) => s.nama === selectedSesi) &&
      (activeParticipant || (namaInput.trim().length > 0 && departemenInput))
  );

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header Bersih Musyawarah Daerah V */}
      <header className="w-full max-w-3xl mx-auto px-4 pt-6 pb-4 sm:px-6">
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
            <span aria-hidden="true" className="text-[#A8C4CE]">
              ·
            </span>
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
              <span>{EVENT_META.dateLabel}</span>
            </span>
          </div>
        </div>
      </header>

      {/* Konten Utama */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 pb-10 sm:px-6 space-y-5">
        {/* PANDUAN AKTIFKAN LOKASI: HANYA TAMPIL JIKA LOKASI BELUM AKTIF.
            JIKA LOKASI SUDAH AKTIF (gps.status === 'ready'), OTOMATIS HILANG HALUS & LANGSUNG LANJUT */}
        <AnimatePresence initial={false}>
          {gps.status !== 'ready' ? (
            <motion.section
              key="location-guidance-banner"
              initial={{ opacity: 0, y: -10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.97 }}
              transition={{ duration: 0.34, ease: SMOOTH_EASE }}
              className="relative overflow-hidden rounded-2xl bg-amber-50/95 border border-amber-300 p-4 sm:p-5 space-y-3 shadow-sm"
            >
              <ShimmerTopBar active={gps.status === 'loading'} />
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center shrink-0">
                  {gps.status === 'loading' ? (
                    <OrbitalPulseLoader size="sm" />
                  ) : (
                    <Navigation className="w-5 h-5 text-amber-700" />
                  )}
                </div>
                <div className="space-y-1 min-w-0 flex-1">
                  <h2 className="text-sm font-extrabold text-amber-950">
                    {gps.status === 'loading'
                      ? 'Memeriksa Lokasi Anda...'
                      : 'Aktifkan Lokasi Sebelum Mengisi Daftar Hadir'}
                  </h2>
                  <p className="text-xs text-amber-900 leading-relaxed">
                    {gps.status === 'loading'
                      ? 'Mohon izinkan permintaan akses lokasi yang muncul pada layar HP Anda agar kehadiran di tempat acara tercatat sah.'
                      : gps.errorMessage ||
                        'Mohon nyalakan layanan lokasi pada HP Anda dan pilih Izinkan agar kehadiran di tempat acara tercatat sah.'}
                  </p>
                </div>
              </div>

              {gps.status !== 'loading' ? (
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={requestLocation}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0F7B8E] hover:bg-[#0B6677] text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer transition shadow-sm"
                  >
                    <MapPin className="w-4 h-4 shrink-0" />
                    <span>Aktifkan Lokasi</span>
                  </button>

                  {demoMode ? (
                    <>
                      <button
                        type="button"
                        onClick={() => simulateLocationPreset('inside')}
                        className="min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer transition"
                      >
                        Coba di Lokasi Acara
                      </button>
                      <button
                        type="button"
                        onClick={() => simulateLocationPreset('outside')}
                        className="min-h-[42px] px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer transition"
                      >
                        Coba di Luar Lokasi
                      </button>
                    </>
                  ) : null}
                </div>
              ) : null}
            </motion.section>
          ) : null}
        </AnimatePresence>

        {/* PERPINDAHAN HALUS ANTARA LANGKAH 1 (CEK WA) & LANGKAH 2 (PRESENSI) */}
        <AnimatePresence mode="wait">
          {step === 'enter_wa' ? (
            <motion.section
              key="step-enter-wa"
              initial={{ opacity: 0, y: 14, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -12, filter: 'blur(4px)' }}
              transition={{ duration: 0.36, ease: SMOOTH_EASE }}
              className="relative overflow-hidden bento-card-elevated rounded-2xl p-5 sm:p-7 space-y-5"
            >
              <ShimmerTopBar active={checkingWa} />
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#0F7B8E]">
                  <Phone className="w-4 h-4 shrink-0" />
                  <span>Langkah 1 · Cek Nomor WhatsApp</span>
                </div>
                <h2 className="text-lg sm:text-xl font-black text-[#0F2C35]">
                  Masukkan Nomor WhatsApp Anda
                </h2>
                <p className="text-xs sm:text-sm text-[#567682] leading-relaxed">
                  Ketik nomor WhatsApp aktif Anda untuk melanjutkan ke halaman daftar hadir.
                </p>
              </div>

              <form onSubmit={(e) => void handleCheckWaStep(e)} className="space-y-4">
                <div className="space-y-2">
                  <label
                    htmlFor="input-wa-awal"
                    className="block text-xs font-bold text-[#0F2C35]"
                  >
                    Nomor WhatsApp
                  </label>
                  <input
                    id="input-wa-awal"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={16}
                    autoFocus
                    value={waInput}
                    onKeyDown={(e) => {
                      if (
                        e.ctrlKey ||
                        e.metaKey ||
                        e.altKey ||
                        [
                          'Backspace',
                          'Delete',
                          'Tab',
                          'Enter',
                          'Escape',
                          'ArrowLeft',
                          'ArrowRight',
                          'Home',
                          'End',
                        ].includes(e.key)
                      ) {
                        return;
                      }
                      if (!/^[0-9]$/.test(e.key)) {
                        e.preventDefault();
                      }
                    }}
                    onChange={(e) => {
                      const digitsOnly = e.target.value.replace(/\D/g, '');
                      setWaInput(digitsOnly);
                      setWaError(null);
                    }}
                    placeholder="Contoh: 085342576682 atau 6285342576682"
                    className="w-full min-h-[52px] px-4 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-base font-bold tabular-nums text-[#0F2C35] placeholder:text-[#8BA6B0] focus:outline-none transition"
                  />
                  {formattedWaPreview.length >= 4 ? (
                    <p className="text-[11px] text-[#567682] px-1">
                      Format tercatat:{' '}
                      <span className="font-extrabold text-[#0F7B8E] tabular-nums">
                        {formattedWaPreview}
                      </span>
                    </p>
                  ) : null}
                </div>

                {demoMode ? (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#567682]">
                    <span>Nomor contoh:</span>
                    {DEMO_SAMPLE_WA_NUMBERS.map((sample) => (
                      <button
                        key={sample.wa}
                        type="button"
                        onClick={() => {
                          setWaInput(sample.wa);
                          void handleCheckWaStep(undefined, sample.wa);
                        }}
                        className="tabular-nums font-bold text-[#0F7B8E] hover:text-[#F97316] underline underline-offset-2 cursor-pointer"
                      >
                        {sample.wa}
                      </button>
                    ))}
                  </div>
                ) : null}

                <AnimatePresence>
                  {waError ? (
                    <motion.div
                      key="wa-error"
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.24, ease: SMOOTH_EASE }}
                      className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-800 flex items-start gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      <span>{waError}</span>
                    </motion.div>
                  ) : null}
                </AnimatePresence>

                <button
                  type="submit"
                  disabled={checkingWa || formattedWaPreview.length < 9}
                  className="w-full min-h-[54px] px-5 py-3.5 rounded-2xl bg-gradient-to-r from-[#10B981] via-[#0F7B8E] to-[#0E7490] hover:brightness-105 active:scale-[0.99] text-white font-extrabold text-sm sm:text-base tracking-wide shadow-lg shadow-teal-900/15 flex items-center justify-center gap-2.5 transition cursor-pointer disabled:opacity-50"
                >
                  {checkingWa ? (
                    <>
                      <WaveDotsLoader light size="md" />
                      <span>MEMERIKSA NOMOR WHATSAPP</span>
                    </>
                  ) : (
                    <>
                      <span>LANJUTKAN PRESENSI</span>
                      <ArrowRight className="w-5 h-5 shrink-0" />
                    </>
                  )}
                </button>
              </form>
            </motion.section>
          ) : (
            <motion.div
              key="step-presensi"
              initial={{ opacity: 0, y: 16, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -12, filter: 'blur(4px)' }}
              transition={{ duration: 0.38, ease: SMOOTH_EASE }}
              className="space-y-5"
            >
              <section className="relative overflow-hidden bento-card-elevated rounded-2xl p-5 sm:p-6 space-y-5">
                <ShimmerTopBar active={submitting} />
              {/* Baris Nomor WA + Tombol Ganti Nomor (jika belum terkunci) */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#E3EFF3]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#EEF8FA] border border-[#CBE0E7] flex items-center justify-center shrink-0">
                    <Phone className="w-4 h-4 text-[#0F7B8E]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-[#567682]">Nomor WhatsApp</p>
                    <p className="text-sm sm:text-base font-extrabold text-[#0F2C35] tabular-nums truncate">
                      {activeParticipant?.nomor_wa || checkedWa}
                    </p>
                  </div>
                </div>

                {!lockedParticipant ? (
                  <button
                    type="button"
                    onClick={handleBackToWaStep}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#F4FAFC] hover:bg-[#E5F2F6] border border-[#CBE0E7] text-xs font-bold text-[#0F7B8E] inline-flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                    <span>Ganti Nomor</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                    <Lock className="w-3 h-3 shrink-0" />
                    <span>Data Terkunci</span>
                  </span>
                )}
              </div>

              {/* Informasi Identitas Peserta:
                  - Jika nomor WA sudah terdaftar -> tampilkan read-only (tidak bisa diedit lagi)
                  - Jika nomor WA baru -> isi Nama Lengkap (AUTO-CAPSLOCK) & Pilih Departemen */}
              {activeParticipant ? (
                <div className="rounded-xl bg-[#F4FAFC] border border-[#D4E7EE] p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-[11px] font-semibold text-[#567682]">Nama Lengkap</p>
                      <p className="text-base font-extrabold text-[#0F2C35] leading-snug uppercase">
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
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-xl bg-[#F2FAFC] border border-[#CBE0E7] px-3.5 py-2.5 text-xs font-medium text-[#0F2C35]">
                    Nomor WhatsApp belum terdaftar. Silakan lengkapi Nama Lengkap dan pilih
                    Departemen Anda di bawah ini.
                  </div>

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
                        autoCapitalize="characters"
                        value={namaInput}
                        onChange={(e) => {
                          setNamaInput(e.target.value.toUpperCase());
                          setSubmitError(null);
                        }}
                        placeholder="MASUKKAN NAMA LENGKAP ANDA"
                        className="w-full min-h-[48px] px-4 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-sm font-bold uppercase text-[#0F2C35] placeholder:text-[#8BA6B0] focus:outline-none"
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
                </div>
              )}

              {/* Status Lokasi Ringkas (Hanya muncul saat lokasi siap: jika di dalam radius TIDAK tampil jarak meter) */}
              {gps.status === 'ready' && gps.distanceMeters !== null ? (
                <div className="space-y-2">
                  {isInsideRadius ? (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs sm:text-sm font-bold text-emerald-800 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Anda berada di lokasi kegiatan</span>
                      </span>
                      <button
                        type="button"
                        onClick={requestLocation}
                        className="text-[11px] font-semibold text-emerald-700 hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <RefreshCw className="w-3 h-3 shrink-0" />
                        <span>Perbarui</span>
                      </button>
                    </div>
                  ) : isOutsideRadius ? (
                    <div className="rounded-xl bg-amber-50 border border-amber-300 px-4 py-3.5 text-xs text-amber-950 space-y-2.5 leading-relaxed">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            Anda berada di luar area kegiatan (jarak Anda:{' '}
                            <strong className="tabular-nums">
                              {formatDistanceId(gps.distanceMeters)}
                            </strong>
                            ). Harap mendekat ke lokasi acara.
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={requestLocation}
                          className="text-[11px] font-bold text-amber-800 underline shrink-0 cursor-pointer"
                        >
                          Perbarui
                        </button>
                      </div>

                      {/* Detail Lokasi Akurat Peserta saat berada di luar area */}
                      <div className="rounded-lg bg-white/85 border border-amber-200/90 px-3 py-2.5 space-y-1.5">
                        <p className="text-[11px] font-extrabold text-amber-900 flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
                          <span>Lokasi Anda Terdeteksi Saat Ini</span>
                        </p>
                        {gps.regionLoading ? (
                          <div className="flex items-center gap-2 text-[11px] text-amber-800 py-0.5">
                            <WaveDotsLoader size="sm" />
                            <span>Membaca desa, kecamatan, kabupaten &amp; provinsi...</span>
                          </div>
                        ) : gps.region ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                            <div className="flex items-baseline justify-between sm:justify-start sm:gap-1.5">
                              <span className="text-amber-800/80 font-medium">Desa / Kel.:</span>
                              <span className="font-bold text-[#0F2C35] text-right sm:text-left">
                                {gps.region.desaKelurahan}
                              </span>
                            </div>
                            <div className="flex items-baseline justify-between sm:justify-start sm:gap-1.5">
                              <span className="text-amber-800/80 font-medium">Kecamatan:</span>
                              <span className="font-bold text-[#0F2C35] text-right sm:text-left">
                                {gps.region.kecamatan}
                              </span>
                            </div>
                            <div className="flex items-baseline justify-between sm:justify-start sm:gap-1.5">
                              <span className="text-amber-800/80 font-medium">Kab. / Kota:</span>
                              <span className="font-bold text-[#0F2C35] text-right sm:text-left">
                                {gps.region.kabupatenKota}
                              </span>
                            </div>
                            <div className="flex items-baseline justify-between sm:justify-start sm:gap-1.5">
                              <span className="text-amber-800/80 font-medium">Provinsi:</span>
                              <span className="font-bold text-[#0F2C35] text-right sm:text-left">
                                {gps.region.provinsi}
                              </span>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  {demoMode ? (
                    <div className="flex flex-wrap items-center gap-2 px-1 text-[11px] text-[#567682]">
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

              {/* PILIH SESI YANG SEDANG AKTIF SAJA (Mendukung 2+ sesi aktif bersamaan, dengan centang hijau bila sudah presensi) */}
              <div className="space-y-2.5 pt-2 border-t border-[#E3EFF3]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#0F7B8E]">
                    Pilih Sesi / Pleno Aktif
                  </span>
                  {activeSessions.length > 0 ? (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-live-dot" />
                      <span>{activeSessions.length} Sesi Dibuka</span>
                    </span>
                  ) : null}
                </div>

                {activeSessions.length === 0 ? (
                  <div className="rounded-xl bg-[#F6FBFC] border border-[#D4E7EE] p-4 text-center space-y-1">
                    <p className="text-sm font-bold text-[#0F2C35]">
                      Belum Ada Sesi yang Dibuka Saat Ini
                    </p>
                    <p className="text-xs text-[#567682]">
                      Silakan tunggu hingga panitia membuka sesi / pleno berikutnya.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {activeSessions.map((sesi) => {
                      const record = personalHistory.find((h) => h.sesi === sesi.nama);
                      const hasAttended = Boolean(
                        record && (record.status === 'VALID' || record.status === 'DI LUAR LOKASI')
                      );
                      const isSelected = selectedSesi === sesi.nama;

                      return (
                        <button
                          key={sesi.nama}
                          type="button"
                          onClick={() => {
                            setSelectedSesi(sesi.nama);
                            setIsDuplicateReceipt(false);
                            setSubmitError(null);
                          }}
                          className={`w-full text-left rounded-xl p-3.5 sm:p-4 border-2 transition flex items-center justify-between gap-3 cursor-pointer ${
                            isSelected
                              ? hasAttended
                                ? 'bg-emerald-50/80 border-emerald-500 shadow-sm'
                                : 'bg-[#EEF8FA] border-[#0F7B8E] shadow-sm'
                              : hasAttended
                                ? 'bg-emerald-50/40 border-emerald-200 hover:border-emerald-400'
                                : 'bg-white border-[#D4E7EE] hover:border-[#0F7B8E]/60'
                          }`}
                        >
                          <div className="min-w-0 space-y-0.5 flex-1">
                            <p className="text-sm font-extrabold text-[#0F2C35] leading-snug">
                              {sesi.nama}
                            </p>
                            {sesi.waktu ? (
                              <p className="text-[11px] font-semibold text-[#567682] tabular-nums">
                                Jadwal: {sesi.waktu} WITA
                              </p>
                            ) : null}
                          </div>

                          <div className="shrink-0">
                            {hasAttended ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-800 text-xs font-extrabold">
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                <span>Sudah Hadir</span>
                              </span>
                            ) : isSelected ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0F7B8E] text-white text-xs font-bold">
                                <span>Dipilih</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#F4FAFC] border border-[#CBE0E7] text-[#4C6B76] text-xs font-semibold">
                                Pilih
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Jika sesi aktif terpilih SUDAH dihadiri -> tampilkan Bukti Hadir; jika belum -> Tombol Konfirmasi Hadir */}
              <AnimatePresence mode="wait">
                {activeSessionReceipt ? (
                  <motion.div
                    key={`receipt-${activeSessionReceipt.id_presensi}`}
                    initial={{ opacity: 0, y: 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.98 }}
                    transition={{ duration: 0.34, ease: SMOOTH_EASE }}
                  >
                    <AttendanceReceiptCard
                      receipt={activeSessionReceipt}
                      config={config}
                      isDuplicateMessage={isDuplicateReceipt}
                    />
                  </motion.div>
                ) : activeSessions.length > 0 ? (
                  <motion.form
                    key={`submit-form-${selectedSesi}`}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.28, ease: SMOOTH_EASE }}
                    onSubmit={(e) => void handleSubmitPresensi(e)}
                    className="space-y-3 pt-1"
                  >
                    <AnimatePresence>
                      {submitError ? (
                        <motion.div
                          key="submit-error"
                          initial={{ opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.22, ease: SMOOTH_EASE }}
                          className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-800 flex items-start gap-2"
                        >
                          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                          <span>{submitError}</span>
                        </motion.div>
                      ) : null}
                    </AnimatePresence>

                    <button
                      type="submit"
                      disabled={submitting || !canSubmitPresensi}
                      className="w-full min-h-[54px] px-5 py-3.5 rounded-2xl bg-gradient-to-r from-[#10B981] via-[#0F7B8E] to-[#0E7490] hover:brightness-105 active:scale-[0.99] text-white font-extrabold text-sm sm:text-base tracking-wide shadow-lg shadow-teal-900/15 flex items-center justify-center gap-2.5 transition cursor-pointer disabled:opacity-50"
                    >
                      {submitting ? (
                        <>
                          <WaveDotsLoader light size="md" />
                          <span>MENCATAT KEHADIRAN</span>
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
                  </motion.form>
                ) : null}
              </AnimatePresence>
            </section>

            {/* REKAP KEHADIRAN PESERTA DI SETIAP PLENO & PERSENTASENYA (Dengan Centang Hijau per Sesi) */}
            <section className="bento-card rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="text-base sm:text-lg font-extrabold text-[#0F2C35] flex items-center gap-2">
                    <UserCheck className="w-5 h-5 text-[#F97316] shrink-0" />
                    <span>Rekap Kehadiran Anda di Setiap Pleno</span>
                  </h2>
                  <p className="text-xs text-[#567682] leading-relaxed">
                    {activeParticipant
                      ? `Anda tercatat hadir sah pada ${personalStats.hadirSah} dari ${personalStats.totalSesi} sesi Musda V.`
                      : 'Lakukan konfirmasi hadir pada sesi yang sedang aktif untuk melihat rekap kehadiran Anda.'}
                  </p>
                </div>

                <CircularProgressRing
                  percentage={personalStats.persentase}
                  size={78}
                  strokeWidth={7}
                  label="Anda"
                />
              </div>

              <div className="divide-y divide-[#E4EFF3] border-t border-[#E4EFF3]">
                {dashboard.rekap_sesi.map((sesiRecap) => {
                  const myRecord = personalHistory.find((h) => h.sesi === sesiRecap.nama);
                  const myStatus = myRecord?.status || 'BELUM HADIR';
                  const hasCheck = myStatus === 'VALID' || myStatus === 'DI LUAR LOKASI';

                  return (
                    <div
                      key={sesiRecap.nama}
                      className="w-full py-3.5 px-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 space-y-1 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {hasCheck ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : null}
                          <span className="text-sm font-bold text-[#0F2C35]">{sesiRecap.nama}</span>
                          {sesiRecap.aktif ? (
                            <span className="text-[11px] font-bold text-[#10B981]">
                              · Sedang Dibuka
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-3 text-xs text-[#567682] flex-wrap">
                          {sesiRecap.waktu ? (
                            <span className="tabular-nums font-medium">{sesiRecap.waktu} WITA</span>
                          ) : null}
                          {myRecord?.timestamp ? (
                            <span className="tabular-nums text-[11px] text-emerald-700 font-semibold">
                              · Tercatat {formatDateTimeId(myRecord.timestamp)}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="shrink-0">
                        {myStatus === 'VALID' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>Hadir Sah</span>
                          </span>
                        ) : myStatus === 'DI LUAR LOKASI' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                            <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0" />
                            <span>Tercatat (Di Luar Area)</span>
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-[#7A98A3]">Belum Hadir</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer Ringkas + Kredit Wadah Digital yang Dapat Diklik */}
      <footer className="w-full max-w-3xl mx-auto px-4 py-5 sm:px-6 border-t border-[#E1EEF2] text-center text-xs text-[#5D7C87] space-y-0.5">
        <p className="font-bold text-[#0F2C35]">Musda V DPD WIM</p>
        <p>Hotel Swiss-Belinn Panakkukang, Makassar</p>
        <p>12 Desember 2026</p>
        <p className="pt-1">
          <button
            type="button"
            onClick={() => setDeveloperModalOpen(true)}
            className="inline-flex items-center justify-center text-[11px] font-bold text-[#0F7B8E] underline decoration-[#0F7B8E]/40 underline-offset-2 hover:decoration-[#0F7B8E] transition cursor-pointer"
          >
            2026 - Wadah Digital
          </button>
        </p>
      </footer>

      {/* Pop-up Informasi Pengembang (Wadah Digital) -> Arahkan ke WhatsApp */}
      <AnimatePresence>
        {developerModalOpen ? (
          <motion.div
            key="developer-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: SMOOTH_EASE }}
            className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Informasi Pengembang Wadah Digital"
            onClick={() => setDeveloperModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 10 }}
              transition={{ duration: 0.28, ease: SMOOTH_EASE }}
              className="relative max-w-sm w-full bg-white border border-[#D4E7EE] rounded-2xl overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="h-1.5 w-full bg-gradient-to-r from-[#10B981] via-[#0F7B8E] to-[#F97316]" />

              <button
                type="button"
                onClick={() => setDeveloperModalOpen(false)}
                aria-label="Tutup Pop-up"
                className="absolute top-3.5 right-3.5 min-h-[34px] min-w-[34px] rounded-xl bg-[#F2F8FA] hover:bg-[#E2F0F4] text-[#0F2C35] flex items-center justify-center cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="p-6 text-center space-y-4">
                <div className="mx-auto w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
                  <MessageCircle className="w-6 h-6" />
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#0F7B8E]">
                    Wadah Digital
                  </p>
                  <h3 className="text-lg font-extrabold text-[#0F2C35] leading-snug">
                    Ingin buat aplikasi serupa?
                  </h3>
                  <p className="text-xs text-[#567682] leading-relaxed">
                    Hubungi kami melalui WhatsApp untuk konsultasi pembuatan aplikasi kegiatan, web, atau kebutuhan digital lainnya.
                  </p>
                </div>

                <div className="flex flex-col gap-2 pt-1">
                  <a
                    href="https://wa.me/6285342540658"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[46px] px-4 rounded-xl bg-gradient-to-r from-[#10B981] to-[#0F7B8E] hover:brightness-105 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md transition"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>Hubungi Kami</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => setDeveloperModalOpen(false)}
                    className="w-full min-h-[40px] px-4 rounded-xl bg-[#F4FAFC] hover:bg-[#E6F2F6] text-[#4C6B76] font-bold text-xs transition cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Lightbox Flyer Resmi Musda V */}
      <AnimatePresence>
        {flyerModalOpen ? (
          <motion.div
            key="flyer-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25, ease: SMOOTH_EASE }}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Flyer Musyawarah Daerah V"
            onClick={() => setFlyerModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 10 }}
              transition={{ duration: 0.3, ease: SMOOTH_EASE }}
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
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
};
