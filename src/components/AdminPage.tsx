import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  FileCode2,
  Image as ImageIcon,
  KeyRound,
  LogOut,
  MapPin,
  Monitor,
  Palette,
  Plus,
  Power,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shield,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import codeGsRaw from '../../Code.gs?raw';
import {
  AttendanceReceipt,
  DashboardData,
  DepartmentDefinition,
  SessionDefinition,
} from '../types/presensi';
import {
  adminResetDevice,
  adminSaveBranding,
  adminSaveDepartments,
  adminSaveLayar,
  adminSaveLocation,
  adminSaveSessions,
  DEFAULT_EVENT_FLYER,
  DEFAULT_EVENT_LOGO,
  EVENT_META,
  fetchAdminRecords,
  fetchDashboardData,
  isGasConfigured,
  makeDefaultAbbrev,
} from '../services/presensiApi';
import {
  clearLocalParticipantCache,
  compressImageFileToDataUrl,
  resolvePublicAsset,
  updateDocumentFavicon,
} from '../utils/device';
import { formatDateTimeId, formatDistanceId } from '../utils/geo';
import { BrandLogo } from './BrandLogo';
import {
  ShimmerTopBar,
  SMOOTH_EASE,
  TableSkeletonLoader,
  WaveDotsLoader,
} from './SmoothLoader';

interface AdminPageProps {
  dashboard: DashboardData;
  onDashboardUpdate: (next: DashboardData) => void;
  onGoPublic: () => void;
  onOpenProjector: () => void;
  onLocalCacheCleared: () => void;
}

type AdminTab = 'results' | 'session' | 'departments' | 'layar' | 'device' | 'branding';

export const AdminPage: React.FC<AdminPageProps> = ({
  dashboard,
  onDashboardUpdate,
  onGoPublic,
  onOpenProjector,
  onLocalCacheCleared,
}) => {
  const { config } = dashboard;
  const demoMode = !isGasConfigured();

  // Auth PIN
  const [pinInput, setPinInput] = useState('');
  const [unlockedPin, setUnlockedPin] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  // Tab aktif
  const [activeTab, setActiveTab] = useState<AdminTab>('results');

  // Salin Code.gs
  const [copiedCodeGs, setCopiedCodeGs] = useState(false);

  // Tab 1: Hasil Presensi Per Sesi & Departemen
  const [filterSesi, setFilterSesi] = useState<string>(config.sesi_aktif);
  const [filterDept, setFilterDept] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'VALID' | 'DI LUAR LOKASI'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [records, setRecords] = useState<AttendanceReceipt[]>([]);
  const [recordsLoading, setRecordsLoading] = useState(false);

  // Tab 2: Kelola Daftar Sesi (Aktif/Nonaktif Multi-Sesi) & Pengaturan Titik Lokasi Kegiatan
  const [editableSessions, setEditableSessions] = useState<SessionDefinition[]>(() =>
    config.daftar_sesi_detail.map((s) => ({ ...s }))
  );
  const [sessionsSaving, setSessionsSaving] = useState(false);
  const [togglingSessionIdx, setTogglingSessionIdx] = useState<number | null>(null);

  const [targetLatInput, setTargetLatInput] = useState(String(config.target_lat));
  const [targetLngInput, setTargetLngInput] = useState(String(config.target_lng));
  const [radiusMeter, setRadiusMeter] = useState(config.radius_meter);
  const [coordsPasteInput, setCoordsPasteInput] = useState('');
  const [locatingAdmin, setLocatingAdmin] = useState(false);
  const [locationSaving, setLocationSaving] = useState(false);

  // Tab 3: Kelola Daftar Departemen (Nama & Singkatan)
  const [editableDepartments, setEditableDepartments] = useState<DepartmentDefinition[]>(() =>
    config.daftar_departemen.map((d) => ({ ...d }))
  );
  const [departmentsSaving, setDepartmentsSaving] = useState(false);

  // Tab 4: Pengaturan Layar (/layar)
  const [layarSesi, setLayarSesi] = useState(config.layar_sesi || config.sesi_aktif);
  const [layarLinkText, setLayarLinkText] = useState(config.layar_link_text || '');
  const [layarBarcodeUrlInput, setLayarBarcodeUrlInput] = useState(
    (config.layar_barcode_url || '').startsWith('data:') ? '' : config.layar_barcode_url || ''
  );
  const [layarBarcodePreview, setLayarBarcodePreview] = useState(config.layar_barcode_url || '');
  const [layarBarcodeBase64, setLayarBarcodeBase64] = useState('');
  const [layarSaving, setLayarSaving] = useState(false);
  const [copiedLayarUrl, setCopiedLayarUrl] = useState(false);

  // Tab 5: Reset Perangkat
  const [resetWa, setResetWa] = useState('');
  const [resetLoading, setResetLoading] = useState(false);

  // Tab 6: Logo (terpisah) & Preview Link WhatsApp (terpisah, ukuran asli)
  const [eventName, setEventName] = useState(config.nama_kegiatan);
  const [logoUrlInput, setLogoUrlInput] = useState(
    config.logo_url.startsWith('data:') ? '' : config.logo_url
  );
  const [logoPreview, setLogoPreview] = useState(config.logo_url);
  const [logoBase64, setLogoBase64] = useState('');

  const [ogImageUrlInput, setOgImageUrlInput] = useState(
    (config.og_image_url || DEFAULT_EVENT_FLYER).startsWith('data:')
      ? ''
      : config.og_image_url || DEFAULT_EVENT_FLYER
  );
  const [ogImagePreview, setOgImagePreview] = useState(
    config.og_image_url || DEFAULT_EVENT_FLYER
  );
  const [ogImageBase64, setOgImageBase64] = useState('');

  const [brandingLoading, setBrandingLoading] = useState(false);
  const [copiedOg, setCopiedOg] = useState(false);

  // Feedback banner
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Sinkronkan default config HANYA jika nilai config benar-benar berubah (agar polling data otomatis tidak menimpa ketikan admin)
  const lastConfigSignatureRef = useRef<string>('');
  useEffect(() => {
    const signature = JSON.stringify(config);
    if (signature === lastConfigSignatureRef.current) return;
    lastConfigSignatureRef.current = signature;

    setEditableSessions(config.daftar_sesi_detail.map((s) => ({ ...s })));
    setEditableDepartments(config.daftar_departemen.map((d) => ({ ...d })));
    setTargetLatInput(String(config.target_lat));
    setTargetLngInput(String(config.target_lng));
    setRadiusMeter(config.radius_meter);
    setLayarSesi(config.layar_sesi || config.sesi_aktif);
    setLayarLinkText(config.layar_link_text || '');
    const currentBarcode = config.layar_barcode_url || '';
    setLayarBarcodePreview(currentBarcode);
    setLayarBarcodeUrlInput(currentBarcode.startsWith('data:') ? '' : currentBarcode);
    setLayarBarcodeBase64('');
    setEventName(config.nama_kegiatan);
    setLogoPreview(config.logo_url || DEFAULT_EVENT_LOGO);
    setLogoUrlInput(config.logo_url.startsWith('data:') ? '' : config.logo_url);
    const currentOg = config.og_image_url || DEFAULT_EVENT_FLYER;
    setOgImagePreview(currentOg);
    setOgImageUrlInput(currentOg.startsWith('data:') ? '' : currentOg);
  }, [config]);

  const loadRecords = useCallback(async (pin: string, sesi: string, silent = false) => {
    if (!silent) {
      setRecordsLoading(true);
    }
    try {
      const res = await fetchAdminRecords(pin, sesi);
      if (res.ok && res.records) {
        setRecords(res.records);
      } else if (!silent && res.error) {
        setFeedback({ type: 'error', text: res.error });
      }
    } catch (err) {
      if (!silent) {
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'Gagal memuat daftar presensi.',
        });
      }
    } finally {
      if (!silent) {
        setRecordsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (unlockedPin) {
      void loadRecords(unlockedPin, filterSesi, false);
    }
  }, [unlockedPin, filterSesi, loadRecords]);

  // Auto-refresh KHUSUS DATA (bukan hard refresh halaman) setiap 5 detik saat Admin aktif
  useEffect(() => {
    if (!unlockedPin) return;
    let alive = true;
    let timerId: number | null = null;

    const pollAdminData = async () => {
      if (!alive) return;
      try {
        const freshDashboard = await fetchDashboardData();
        if (alive) {
          onDashboardUpdate(freshDashboard);
        }
        if (alive && activeTab === 'results') {
          await loadRecords(unlockedPin, filterSesi, true);
        }
      } catch {
        // Abaikan gangguan sementara agar halaman tetap tenang
      } finally {
        if (alive) {
          timerId = window.setTimeout(() => {
            void pollAdminData();
          }, 5000);
        }
      }
    };

    timerId = window.setTimeout(() => {
      void pollAdminData();
    }, 5000);

    return () => {
      alive = false;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [unlockedPin, activeTab, filterSesi, onDashboardUpdate, loadRecords]);

  // Link Google Maps untuk memverifikasi titik koordinat yang dimasukkan admin
  const googleMapsCheckUrl = useMemo(() => {
    const lat = Number(targetLatInput.trim().replace(',', '.'));
    const lng = Number(targetLngInput.trim().replace(',', '.'));
    if (
      !targetLatInput.trim() ||
      !targetLngInput.trim() ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return '';
    }
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
  }, [targetLatInput, targetLngInput]);

  // URL publik utama & URL khusus /layar
  const { publicPageUrl, layarPageUrl } = useMemo(() => {
    if (typeof window === 'undefined') {
      return {
        publicPageUrl: 'https://musda-dpd-mks.wadahdigital.my.id/',
        layarPageUrl: 'https://musda-dpd-mks.wadahdigital.my.id/layar',
      };
    }
    const u = new URL(window.location.href);
    const basePath = u.pathname.replace(/\/(admin|layar)\/?$/i, '/');
    const normalizedBase = basePath.endsWith('/') ? basePath : `${basePath}/`;
    u.pathname = normalizedBase;
    u.searchParams.delete('p');
    u.searchParams.delete('mode');
    u.hash = '';
    const pub = u.toString();
    const lay = `${pub.replace(/\/$/, '')}/layar`;
    return { publicPageUrl: pub, layarPageUrl: lay };
  }, []);

  const ogMetaSnippet = useMemo(() => {
    const safeTitle = (eventName || config.nama_kegiatan).replace(/"/g, '&quot;');
    const safeDesc = `Daftar Hadir Peserta • ${EVENT_META.theme} • ${EVENT_META.venue}, ${EVENT_META.dateLabel}.`;
    const cleanBase = publicPageUrl.replace(/\/$/, '');
    const rawOg = ogImageUrlInput.trim() || config.og_image_url || 'wa-preview.jpg';
    const isDefaultPng = rawOg === DEFAULT_EVENT_FLYER;
    const safeImage = /^https?:\/\//i.test(rawOg)
      ? rawOg
      : rawOg.startsWith('data:') || isDefaultPng
        ? `${cleanBase}/wa-preview.jpg`
        : `${cleanBase}/${rawOg.replace(/^\.?\//, '')}`;

    return `<!-- Open Graph / Preview Link WhatsApp (<300KB JPEG agar tampil di WhatsApp) -->
<meta property="og:site_name" content="${safeTitle}" />
<meta property="og:type" content="website" />
<meta property="og:url" content="${publicPageUrl}" />
<meta property="og:title" content="${safeTitle}" />
<meta property="og:description" content="${safeDesc}" />
<meta property="og:image" content="${safeImage}" />
<meta property="og:image:secure_url" content="${safeImage}" />
<meta property="og:image:type" content="image/jpeg" />
<meta property="og:image:width" content="800" />
<meta property="og:image:height" content="1000" />
<meta itemprop="image" content="${safeImage}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${safeTitle}" />
<meta name="twitter:description" content="${safeDesc}" />
<meta name="twitter:image" content="${safeImage}" />`;
  }, [eventName, config.nama_kegiatan, config.og_image_url, ogImageUrlInput, publicPageUrl]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((rec) => {
      if (filterStatus !== 'ALL' && rec.status !== filterStatus) return false;
      if (filterDept !== 'ALL' && rec.departemen !== filterDept) return false;
      if (!q) return true;
      return (
        rec.nama_lengkap.toLowerCase().includes(q) ||
        rec.departemen.toLowerCase().includes(q) ||
        rec.nomor_wa.toLowerCase().includes(q) ||
        rec.desa_kelurahan.toLowerCase().includes(q) ||
        rec.kecamatan.toLowerCase().includes(q)
      );
    });
  }, [records, filterStatus, filterDept, searchQuery]);

  const selectedSessionSummary = useMemo(() => {
    if (filterSesi === 'ALL') {
      const validCount = records.filter((r) => r.status === 'VALID').length;
      const luarCount = records.filter((r) => r.status === 'DI LUAR LOKASI').length;
      return {
        label: 'Semua Sesi',
        hadirValid: validCount,
        luarLokasi: luarCount,
        totalTercatat: records.length,
        persentase: dashboard.persentase_sesi_aktif,
      };
    }
    const recap = dashboard.rekap_sesi.find((s) => s.nama === filterSesi);
    return {
      label: filterSesi,
      hadirValid: recap ? recap.hadir_valid : records.filter((r) => r.status === 'VALID').length,
      luarLokasi: recap
        ? recap.luar_lokasi
        : records.filter((r) => r.status === 'DI LUAR LOKASI').length,
      totalTercatat: records.length,
      persentase: recap ? recap.persentase : 0,
    };
  }, [filterSesi, records, dashboard.rekap_sesi, dashboard.persentase_sesi_aktif]);

  // Rekap departemen untuk sesi yang sedang difilter di Tab Hasil Per Sesi
  const activeFilterDeptSummary = useMemo(() => {
    if (filterSesi !== 'ALL' && dashboard.rekap_departemen_per_sesi?.[filterSesi]) {
      return dashboard.rekap_departemen_per_sesi[filterSesi];
    }
    return dashboard.rekap_departemen || [];
  }, [filterSesi, dashboard.rekap_departemen_per_sesi, dashboard.rekap_departemen]);

  // Salin Code.gs langsung ke clipboard (tanpa download)
  const handleCopyCodeGs = async () => {
    try {
      await navigator.clipboard.writeText(codeGsRaw);
      setCopiedCodeGs(true);
      setFeedback({
        type: 'success',
        text: 'Seluruh isi Code.gs berhasil disalin ke clipboard. Tempel langsung di Google Apps Script lalu Deploy ulang.',
      });
      window.setTimeout(() => setCopiedCodeGs(false), 2600);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = codeGsRaw;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        setCopiedCodeGs(true);
        setFeedback({
          type: 'success',
          text: 'Seluruh isi Code.gs berhasil disalin ke clipboard.',
        });
        window.setTimeout(() => setCopiedCodeGs(false), 2600);
      } catch {
        setFeedback({ type: 'error', text: 'Gagal menyalin Code.gs ke clipboard.' });
      }
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pinInput.trim();
    if (!cleaned) {
      setPinError('Masukkan PIN Admin terlebih dahulu.');
      return;
    }
    setUnlocking(true);
    setPinError(null);
    try {
      const check = await fetchAdminRecords(cleaned, filterSesi);
      if (!check.ok) {
        setPinError(check.error || 'PIN Admin tidak valid.');
        return;
      }
      setUnlockedPin(cleaned);
      setRecords(check.records || []);
      setPinError(null);
    } catch {
      setPinError('Kendala koneksi saat memeriksa PIN Admin. Silakan coba lagi.');
    } finally {
      setUnlocking(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Waktu',
      'Sesi',
      'ID Peserta',
      'Nama Lengkap',
      'Departemen',
      'Nomor WA',
      'Status',
      'Jarak (m)',
      'Desa/Kelurahan',
      'Kecamatan',
      'Kabupaten/Kota',
      'Provinsi',
    ];
    const escapeCsv = (val: string | number) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = filteredRecords.map((r) =>
      [
        formatDateTimeId(r.timestamp),
        r.sesi,
        r.id_peserta,
        r.nama_lengkap,
        r.departemen,
        r.nomor_wa,
        r.status,
        r.jarak_meter,
        r.desa_kelurahan,
        r.kecamatan,
        r.kabupaten_kota,
        r.provinsi,
      ]
        .map(escapeCsv)
        .join(',')
    );
    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeFileSesi = filterSesi.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase();
    a.download = `rekap_presensi_${safeFileSesi}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Kelola Tambah / Edit / Hapus / Toggle Aktif-Nonaktif Sesi Pleno (Mendukung 2+ Sesi Aktif Bersamaan)
  const handleUpdateEditableSession = (
    idx: number,
    field: keyof SessionDefinition,
    value: string | number | boolean
  ) => {
    setEditableSessions((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
  };

  const handleToggleSessionActive = async (idx: number) => {
    if (!unlockedPin) return;
    const nextSessions = editableSessions.map((item, i) =>
      i === idx ? { ...item, aktif: !item.aktif } : item
    );
    const validRows = nextSessions.filter((s) => s.nama.trim().length > 0);
    if (validRows.length === 0) return;

    setEditableSessions(nextSessions);
    setTogglingSessionIdx(idx);
    setFeedback(null);
    try {
      const res = await adminSaveSessions(unlockedPin, validRows);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error || 'Gagal mengubah status sesi.' });
        setEditableSessions(config.daftar_sesi_detail.map((s) => ({ ...s })));
      } else {
        if (res.dashboard) onDashboardUpdate(res.dashboard);
        const toggled = nextSessions[idx];
        setFeedback({
          type: 'success',
          text: `Sesi "${toggled.nama}" berhasil diubah menjadi ${toggled.aktif ? 'AKTIF' : 'NONAKTIF'}.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memperbarui status sesi.',
      });
    } finally {
      setTogglingSessionIdx(null);
    }
  };

  const handleAddSessionRow = () => {
    const nextNum = editableSessions.length + 1;
    setEditableSessions((prev) => [
      ...prev,
      {
        nama: `Sidang Pleno Tambahan ${nextNum}`,
        waktu: '',
        durasi_menit: 30,
        aktif: false,
      },
    ]);
  };

  const handleRemoveSessionRow = (idx: number) => {
    if (editableSessions.length <= 1) return;
    setEditableSessions((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveSessionsList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockedPin) return;
    const validRows = editableSessions.filter((s) => s.nama.trim().length > 0);
    if (validRows.length === 0) {
      setFeedback({ type: 'error', text: 'Minimal harus ada 1 sesi/pleno.' });
      return;
    }
    setSessionsSaving(true);
    setFeedback(null);
    try {
      const res = await adminSaveSessions(unlockedPin, validRows);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error || 'Gagal menyimpan daftar sesi.' });
      } else {
        if (res.dashboard) onDashboardUpdate(res.dashboard);
        setFeedback({
          type: 'success',
          text: res.message || 'Daftar sesi & status aktif berhasil disimpan.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan daftar sesi.',
      });
    } finally {
      setSessionsSaving(false);
    }
  };

  // Pengaturan Titik Lokasi Kegiatan (Latitude, Longitude) & Radius (Meter)
  const handleQuickPasteCoords = (raw: string) => {
    setCoordsPasteInput(raw);
    const parts = raw
      .replace(/[()]/g, '')
      .split(/[\s,;]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      const parsedLat = Number(parts[0]);
      const parsedLng = Number(parts[1]);
      if (Number.isFinite(parsedLat) && Number.isFinite(parsedLng)) {
        setTargetLatInput(String(parsedLat));
        setTargetLngInput(String(parsedLng));
      }
    }
  };

  const handleUseCurrentLocationForAdmin = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setFeedback({ type: 'error', text: 'Browser ini belum mendukung pembacaan lokasi GPS.' });
      return;
    }
    setLocatingAdmin(true);
    setFeedback(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setTargetLatInput(String(lat));
        setTargetLngInput(String(lng));
        setCoordsPasteInput(`${lat}, ${lng}`);
        setLocatingAdmin(false);
        setFeedback({
          type: 'success',
          text: `Koordinat lokasi Anda saat ini berhasil diambil (${lat}, ${lng}). Klik "Simpan Lokasi & Radius" untuk menerapkan.`,
        });
      },
      () => {
        setLocatingAdmin(false);
        setFeedback({
          type: 'error',
          text: 'Gagal mengambil lokasi saat ini. Pastikan izin lokasi browser sudah diaktifkan.',
        });
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockedPin) return;
    const lat = Number(targetLatInput.trim().replace(',', '.'));
    const lng = Number(targetLngInput.trim().replace(',', '.'));
    const rad = Math.max(10, Number(radiusMeter) || 150);

    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      setFeedback({
        type: 'error',
        text: 'Koordinat Latitude / Longitude tidak valid. Contoh Makassar: -5.154632, 119.446519.',
      });
      return;
    }

    setLocationSaving(true);
    setFeedback(null);
    try {
      const res = await adminSaveLocation(unlockedPin, lat, lng, rad);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error || 'Gagal menyimpan lokasi kegiatan.' });
      } else {
        if (res.dashboard) onDashboardUpdate(res.dashboard);
        setFeedback({
          type: 'success',
          text: res.message || 'Titik lokasi kegiatan dan radius berhasil diperbarui.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan lokasi kegiatan.',
      });
    } finally {
      setLocationSaving(false);
    }
  };

  // Kelola Tambah / Edit / Hapus Departemen (Nama & Singkatan)
  const handleUpdateDepartment = (
    idx: number,
    field: keyof DepartmentDefinition,
    value: string
  ) => {
    setEditableDepartments((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        if (field === 'singkatan') {
          return { ...item, singkatan: value.toUpperCase() };
        }
        return { ...item, nama: value };
      })
    );
  };

  const handleAddDepartmentRow = () => {
    setEditableDepartments((prev) => [
      ...prev,
      {
        nama: '',
        singkatan: '',
      },
    ]);
  };

  const handleRemoveDepartmentRow = (idx: number) => {
    if (editableDepartments.length <= 1) return;
    setEditableDepartments((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveDepartments = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockedPin) return;
    const validRows = editableDepartments
      .filter((d) => d.nama.trim().length > 0)
      .map((d) => ({
        nama: d.nama.trim(),
        singkatan: (d.singkatan.trim() || makeDefaultAbbrev(d.nama.trim())).toUpperCase(),
      }));

    if (validRows.length === 0) {
      setFeedback({ type: 'error', text: 'Minimal harus ada 1 departemen.' });
      return;
    }

    setDepartmentsSaving(true);
    setFeedback(null);
    try {
      const res = await adminSaveDepartments(unlockedPin, validRows);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error || 'Gagal menyimpan daftar departemen.' });
      } else {
        if (res.dashboard) onDashboardUpdate(res.dashboard);
        setFeedback({
          type: 'success',
          text: res.message || 'Daftar departemen & singkatan berhasil disimpan.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan daftar departemen.',
      });
    } finally {
      setDepartmentsSaving(false);
    }
  };

  // Upload Barcode khusus /layar
  const handleUploadLayarBarcode = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 720);
      setLayarBarcodeBase64(dataUrl);
      setLayarBarcodePreview(dataUrl);
      setLayarBarcodeUrlInput('');
      setFeedback({
        type: 'success',
        text: `Gambar barcode "${file.name}" siap disimpan ke Google Drive untuk tampilan /layar.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memproses gambar barcode.',
      });
    }
  };

  const handleSaveLayarConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockedPin) return;
    setLayarSaving(true);
    setFeedback(null);
    try {
      const res = await adminSaveLayar(
        unlockedPin,
        layarSesi,
        layarLinkText.trim(),
        layarBarcodeBase64 ? '' : layarBarcodeUrlInput.trim(),
        layarBarcodeBase64 || undefined
      );
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error || 'Gagal menyimpan pengaturan layar.' });
      } else {
        if (res.dashboard) onDashboardUpdate(res.dashboard);
        setFeedback({
          type: 'success',
          text: res.message || 'Pengaturan tampilan /layar berhasil disimpan.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan layar.',
      });
    } finally {
      setLayarSaving(false);
    }
  };

  const handleCopyLayarLink = async () => {
    try {
      await navigator.clipboard.writeText(layarPageUrl);
      setCopiedLayarUrl(true);
      window.setTimeout(() => setCopiedLayarUrl(false), 2400);
    } catch {
      setFeedback({ type: 'error', text: 'Gagal menyalin link /layar.' });
    }
  };

  const handleResetDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockedPin) return;
    if (!resetWa.trim()) {
      setFeedback({ type: 'error', text: 'Masukkan Nomor WhatsApp peserta yang akan di-reset.' });
      return;
    }
    setResetLoading(true);
    setFeedback(null);
    try {
      const res = await adminResetDevice(unlockedPin, resetWa.trim());
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error || 'Gagal mereset kunci perangkat.' });
      } else {
        setFeedback({
          type: 'success',
          text: res.message || 'Kunci perangkat peserta berhasil di-reset.',
        });
        setResetWa('');
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghubungi backend.',
      });
    } finally {
      setResetLoading(false);
    }
  };

  const handleClearLocalCache = () => {
    clearLocalParticipantCache();
    onLocalCacheCleared();
    setFeedback({
      type: 'success',
      text: 'Data tersimpan di browser perangkat ini berhasil dibersihkan.',
    });
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 400);
      setLogoBase64(dataUrl);
      setLogoPreview(dataUrl);
      setLogoUrlInput('');
      setFeedback({
        type: 'success',
        text: `File logo "${file.name}" siap disimpan ke Google Drive (tidak mengubah gambar preview link WA).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memproses file logo.',
      });
    }
  };

  const handleUploadOgImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 900);
      setOgImageBase64(dataUrl);
      setOgImagePreview(dataUrl);
      setOgImageUrlInput('');
      setFeedback({
        type: 'success',
        text: `File preview link WA "${file.name}" siap disimpan ke Google Drive dengan rasio asli.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memproses file preview WhatsApp.',
      });
    }
  };

  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockedPin) return;
    if (!eventName.trim()) {
      setFeedback({ type: 'error', text: 'Nama Kegiatan tidak boleh kosong.' });
      return;
    }
    setBrandingLoading(true);
    setFeedback(null);
    try {
      const res = await adminSaveBranding(
        unlockedPin,
        eventName.trim(),
        logoBase64 ? '' : logoUrlInput.trim(),
        logoBase64 || undefined,
        ogImageBase64 ? '' : ogImageUrlInput.trim(),
        ogImageBase64 || undefined
      );
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error || 'Gagal menyimpan pengaturan.' });
      } else {
        const finalLogo = res.logo_url ?? (logoBase64 || logoUrlInput.trim());
        updateDocumentFavicon(finalLogo);
        if (res.dashboard) onDashboardUpdate(res.dashboard);
        setFeedback({
          type: 'success',
          text:
            res.message ||
            'Logo, Favicon, dan Gambar Preview Link WhatsApp berhasil diperbarui.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      });
    } finally {
      setBrandingLoading(false);
    }
  };

  const handleCopyOgTags = async () => {
    try {
      await navigator.clipboard.writeText(ogMetaSnippet);
      setCopiedOg(true);
      window.setTimeout(() => setCopiedOg(false), 2400);
    } catch {
      setFeedback({ type: 'error', text: 'Gagal menyalin ke clipboard.' });
    }
  };

  const resolvedOgPreview = resolvePublicAsset(ogImagePreview || DEFAULT_EVENT_FLYER);
  const resolvedLayarBarcode = layarBarcodePreview ? resolvePublicAsset(layarBarcodePreview) : '';
  const previewLayarLink =
    layarLinkText.trim() || publicPageUrl.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  const previewLayarQrValue = layarLinkText.trim()
    ? /^https?:\/\//i.test(layarLinkText.trim())
      ? layarLinkText.trim()
      : `https://${layarLinkText.trim()}`
    : publicPageUrl;
  const previewLayarRecap = dashboard.rekap_sesi.find((s) => s.nama === layarSesi);
  const previewLayarDepts =
    dashboard.rekap_departemen_per_sesi?.[layarSesi] || dashboard.rekap_departemen || [];

  return (
    <AnimatePresence mode="wait">
      {!unlockedPin ? (
        <motion.div
          key="admin-pin-screen"
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10, scale: 0.98 }}
          transition={{ duration: 0.34, ease: SMOOTH_EASE }}
          className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-6"
        >
          <div className="relative overflow-hidden bento-card-elevated rounded-2xl max-w-md w-full p-6 sm:p-7 space-y-6">
            <ShimmerTopBar active={unlocking} />
            <div className="flex flex-col items-center text-center space-y-3">
              <BrandLogo logoUrl={config.logo_url} alt={config.nama_kegiatan} size="md" />
              <div className="space-y-1">
                <p className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#0F7B8E]">
                  Halaman Khusus Panitia (/admin)
                </p>
                <h1 className="text-xl font-black musda-title-gradient">Panel Admin Musda V</h1>
                <p className="text-xs text-[#567682]">
                  Masukkan PIN Admin untuk melihat hasil presensi per sesi dan mengatur kegiatan.
                </p>
              </div>
            </div>

            <form onSubmit={(e) => void handleUnlock(e)} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="admin-pin-input" className="block text-xs font-bold text-[#0F2C35]">
                  PIN Admin
                </label>
                <input
                  id="admin-pin-input"
                  type="password"
                  inputMode="numeric"
                  autoFocus
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value);
                    setPinError(null);
                  }}
                  placeholder="Masukkan PIN"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-center text-lg font-extrabold tracking-[0.35em] text-[#0F2C35] focus:outline-none tabular-nums"
                />
                {demoMode ? (
                  <p className="text-[11px] text-center text-[#567682]">
                    PIN default: <strong className="text-[#0F7B8E] tabular-nums">2026</strong>
                  </p>
                ) : null}
              </div>

              <AnimatePresence>
                {pinError ? (
                  <motion.div
                    key="pin-error"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22, ease: SMOOTH_EASE }}
                    className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-800 flex items-center gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                    <span>{pinError}</span>
                  </motion.div>
                ) : null}
              </AnimatePresence>

              <button
                type="submit"
                disabled={unlocking}
                className="w-full min-h-[48px] px-4 rounded-xl bg-gradient-to-r from-[#0F7B8E] to-[#10B981] text-white font-extrabold text-sm flex items-center justify-center gap-2 hover:brightness-105 transition cursor-pointer disabled:opacity-70"
              >
                {unlocking ? (
                  <>
                    <WaveDotsLoader light size="sm" />
                    <span>Memeriksa PIN...</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4 shrink-0" />
                    <span>Masuk Halaman Admin</span>
                  </>
                )}
              </button>
            </form>

            <div className="pt-2 border-t border-[#E3EFF3] text-center">
              <button
                type="button"
                onClick={onGoPublic}
                className="text-xs font-semibold text-[#567682] hover:text-[#0F7B8E] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span>Kembali ke Halaman Daftar Hadir Peserta</span>
              </button>
            </div>
          </div>
        </motion.div>
      ) : (
        <motion.div
          key="admin-dashboard-screen"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.36, ease: SMOOTH_EASE }}
          className="min-h-screen flex flex-col"
        >
      {/* Header Admin */}
      <header className="w-full max-w-6xl mx-auto px-4 pt-5 pb-4 sm:px-6">
        <div className="bento-card-elevated rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <BrandLogo logoUrl={config.logo_url} alt={config.nama_kegiatan} size="md" />
            <div className="min-w-0">
              <p className="text-[11px] font-bold tracking-[0.12em] uppercase text-[#0F7B8E] flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 shrink-0" />
                <span>Panel Admin Panitia</span>
              </p>
              <h1 className="text-lg sm:text-xl font-black musda-title-gradient truncate">
                {EVENT_META.shortTitle}
              </h1>
              <p className="text-xs font-semibold text-[#567682] truncate">
                {config.nama_kegiatan}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyCodeGs()}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer"
              title="Salin seluruh kode Code.gs terbaru ke clipboard"
            >
              {copiedCodeGs ? (
                <>
                  <Check className="w-4 h-4 shrink-0" />
                  <span>Code.gs Disalin!</span>
                </>
              ) : (
                <>
                  <FileCode2 className="w-4 h-4 shrink-0" />
                  <span>Salin Code.gs</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenProjector}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0F7B8E] hover:bg-[#0B6677] text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer"
            >
              <Monitor className="w-4 h-4 shrink-0" />
              <span>Buka /layar</span>
            </button>

            <button
              type="button"
              onClick={onGoPublic}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#F3F9FB] border border-[#CBE0E7] text-[#0F2C35] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Halaman Peserta</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setUnlockedPin(null);
                setPinInput('');
              }}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-white hover:bg-red-50 border border-[#CBE0E7] hover:border-red-200 text-[#567682] hover:text-red-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer"
              title="Kunci Panel Admin"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Admin */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 pb-10 sm:px-6 space-y-5">
        {/* Navigasi 6 Tab */}
        <nav className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 p-1.5 rounded-2xl bento-card">
          <button
            type="button"
            onClick={() => {
              setActiveTab('results');
              setFeedback(null);
            }}
            className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
              activeTab === 'results'
                ? 'bg-[#0F7B8E] text-white shadow-sm'
                : 'text-[#4C6B76] hover:bg-[#F2F9FB] hover:text-[#0F2C35]'
            }`}
          >
            <ClipboardList className="w-4 h-4 shrink-0" />
            <span>Hasil Per Sesi</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('session');
              setFeedback(null);
            }}
            className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
              activeTab === 'session'
                ? 'bg-[#0F7B8E] text-white shadow-sm'
                : 'text-[#4C6B76] hover:bg-[#F2F9FB] hover:text-[#0F2C35]'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <span>Sesi & Lokasi</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('departments');
              setFeedback(null);
            }}
            className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
              activeTab === 'departments'
                ? 'bg-[#0F7B8E] text-white shadow-sm'
                : 'text-[#4C6B76] hover:bg-[#F2F9FB] hover:text-[#0F2C35]'
            }`}
          >
            <Building2 className="w-4 h-4 shrink-0" />
            <span>Departemen</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('layar');
              setFeedback(null);
            }}
            className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
              activeTab === 'layar'
                ? 'bg-[#0F7B8E] text-white shadow-sm'
                : 'text-[#4C6B76] hover:bg-[#F2F9FB] hover:text-[#0F2C35]'
            }`}
          >
            <QrCode className="w-4 h-4 shrink-0" />
            <span>Layar (/layar)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('device');
              setFeedback(null);
            }}
            className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
              activeTab === 'device'
                ? 'bg-[#0F7B8E] text-white shadow-sm'
                : 'text-[#4C6B76] hover:bg-[#F2F9FB] hover:text-[#0F2C35]'
            }`}
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            <span>Reset HP</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('branding');
              setFeedback(null);
            }}
            className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
              activeTab === 'branding'
                ? 'bg-[#0F7B8E] text-white shadow-sm'
                : 'text-[#4C6B76] hover:bg-[#F2F9FB] hover:text-[#0F2C35]'
            }`}
          >
            <Palette className="w-4 h-4 shrink-0" />
            <span>Logo & WA</span>
          </button>
        </nav>

        {/* Umpan Balik */}
        <AnimatePresence>
          {feedback ? (
            <motion.div
              key={`${feedback.type}-${feedback.text}`}
              initial={{ opacity: 0, y: -8, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.99 }}
              transition={{ duration: 0.26, ease: SMOOTH_EASE }}
              className={`rounded-xl px-4 py-3 text-xs font-semibold flex items-start gap-2.5 border ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              )}
              <span>{feedback.text}</span>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* Konten Tab dengan Transisi Halus (Tanpa Cut) */}
        <AnimatePresence mode="wait">
          <motion.div
            key={`admin-tab-${activeTab}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.28, ease: SMOOTH_EASE }}
          >
        {/* ============================================================
            TAB 1: HASIL PRESENSI PER SESI & PER DEPARTEMEN
           ============================================================ */}
        {activeTab === 'results' ? (
          <div className="space-y-5">
            {/* Ringkasan KPI Sesi Terpilih */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="bento-card rounded-2xl p-4 space-y-1">
                <p className="text-xs font-semibold text-[#567682] flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#0F7B8E] shrink-0" />
                  <span>Total Terdaftar</span>
                </p>
                <p className="text-2xl sm:text-3xl font-extrabold text-[#0F2C35] tabular-nums">
                  {dashboard.total_terdaftar}
                </p>
              </div>

              <div className="bento-card rounded-2xl p-4 space-y-1">
                <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Hadir Sah (VALID)</span>
                </p>
                <p className="text-2xl sm:text-3xl font-extrabold text-emerald-700 tabular-nums">
                  {selectedSessionSummary.hadirValid}
                </p>
              </div>

              <div className="bento-card rounded-2xl p-4 space-y-1">
                <p className="text-xs font-semibold text-amber-700 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>Di Luar Lokasi</span>
                </p>
                <p className="text-2xl sm:text-3xl font-extrabold text-amber-600 tabular-nums">
                  {selectedSessionSummary.luarLokasi}
                </p>
              </div>

              <div className="bento-card rounded-2xl p-4 space-y-1">
                <p className="text-xs font-semibold text-[#0F7B8E]">Persentase Sesi</p>
                <p className="text-2xl sm:text-3xl font-extrabold text-[#0F7B8E] tabular-nums">
                  {selectedSessionSummary.persentase.toFixed(1)}%
                </p>
              </div>
            </div>

            {/* Rekap Singkat Kehadiran Per Departemen */}
            {activeFilterDeptSummary.length > 0 ? (
              <section className="bento-card rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0F7B8E] flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Rekap Kehadiran Berdasarkan Departemen</span>
                  </h3>
                  {filterDept !== 'ALL' ? (
                    <button
                      type="button"
                      onClick={() => setFilterDept('ALL')}
                      className="text-[11px] font-bold text-[#F97316] hover:underline cursor-pointer"
                    >
                      Tampilkan Semua Departemen
                    </button>
                  ) : null}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  {activeFilterDeptSummary.map((dept) => {
                    const isSelected = filterDept === dept.departemen;
                    return (
                      <button
                        key={dept.departemen}
                        type="button"
                        onClick={() =>
                          setFilterDept(isSelected ? 'ALL' : dept.departemen)
                        }
                        className={`rounded-xl p-3 text-left border transition cursor-pointer ${
                          isSelected
                            ? 'bg-[#0F7B8E] border-[#0F7B8E] text-white'
                            : 'bg-[#F7FBFC] hover:bg-[#EDF7FA] border-[#DCEBF0] text-[#0F2C35]'
                        }`}
                      >
                        <p
                          className={`text-[11px] font-extrabold tracking-wide truncate ${
                            isSelected ? 'text-white/90' : 'text-[#0F7B8E]'
                          }`}
                        >
                          {dept.singkatan}
                        </p>
                        <p className="tabular-nums text-lg font-black mt-0.5 leading-none">
                          {dept.hadir}
                        </p>
                        <p
                          className={`text-[10px] truncate mt-1 ${
                            isSelected ? 'text-white/80' : 'text-[#567682]'
                          }`}
                        >
                          {dept.departemen}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* Filter Sesi, Departemen, Pencarian & Export CSV */}
            <section className="relative overflow-hidden bento-card-elevated rounded-2xl p-5 space-y-4">
              <ShimmerTopBar active={recordsLoading} />
              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 flex-1">
                  <select
                    aria-label="Filter Sesi Presensi"
                    value={filterSesi}
                    onChange={(e) => setFilterSesi(e.target.value)}
                    className="min-h-[44px] px-3.5 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-xs sm:text-sm font-bold text-[#0F2C35] focus:outline-none cursor-pointer"
                  >
                    <option value="ALL">Semua Sesi / Pleno</option>
                    {config.daftar_sesi_detail.map((sesi) => (
                      <option key={sesi.nama} value={sesi.nama}>
                        {sesi.nama}
                        {sesi.aktif ? ' (Aktif)' : ''}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter Departemen"
                    value={filterDept}
                    onChange={(e) => setFilterDept(e.target.value)}
                    className="min-h-[44px] px-3.5 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-xs sm:text-sm font-semibold text-[#0F2C35] focus:outline-none cursor-pointer"
                  >
                    <option value="ALL">Semua Departemen</option>
                    {config.daftar_departemen.map((dept) => (
                      <option key={dept.nama} value={dept.nama}>
                        {dept.singkatan} — {dept.nama}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter Status Kehadiran"
                    value={filterStatus}
                    onChange={(e) =>
                      setFilterStatus(e.target.value as 'ALL' | 'VALID' | 'DI LUAR LOKASI')
                    }
                    className="min-h-[44px] px-3.5 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-xs sm:text-sm font-semibold text-[#0F2C35] focus:outline-none cursor-pointer"
                  >
                    <option value="ALL">Semua Status</option>
                    <option value="VALID">Hadir Sah (VALID)</option>
                    <option value="DI LUAR LOKASI">Di Luar Lokasi</option>
                  </select>

                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-4 h-4 text-[#7899A4] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari nama, departemen, atau no. WA..."
                      className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-xs sm:text-sm text-[#0F2C35] placeholder:text-[#8BA6B0] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void loadRecords(unlockedPin, filterSesi)}
                    disabled={recordsLoading}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F3F9FB] hover:bg-[#E5F2F6] border border-[#CBE0E7] text-xs font-bold text-[#0F2C35] flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition"
                  >
                    <RefreshCw
                      className={`w-4 h-4 text-[#0F7B8E] shrink-0 ${
                        recordsLoading ? 'animate-spin' : ''
                      }`}
                    />
                    <span>Segarkan</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportCsv}
                    disabled={filteredRecords.length === 0}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition disabled:opacity-50"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>Unduh CSV</span>
                  </button>
                </div>
              </div>

              {/* Tabel Hasil Presensi dengan Transisi Skeleton Halus */}
              <AnimatePresence mode="wait">
                {recordsLoading ? (
                  <TableSkeletonLoader key="records-skeleton" rows={5} label="Memuat daftar kehadiran sesi..." />
                ) : filteredRecords.length === 0 ? (
                  <motion.div
                    key="records-empty"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.24, ease: SMOOTH_EASE }}
                    className="py-12 text-center space-y-1.5"
                  >
                    <p className="text-sm font-bold text-[#0F2C35]">
                      Belum ada catatan kehadiran untuk filter ini
                    </p>
                    <p className="text-xs text-[#567682]">
                      Pilih sesi/departemen lain atau tunggu peserta mengisi daftar hadir.
                    </p>
                  </motion.div>
                ) : (
                  <motion.div
                    key="records-table"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.28, ease: SMOOTH_EASE }}
                    className="overflow-x-auto -mx-5 px-5"
                  >
                  <table className="w-full text-left border-collapse min-w-[740px]">
                    <thead>
                      <tr className="border-b border-[#DCEBF0] text-[11px] font-bold uppercase tracking-wider text-[#567682]">
                        <th className="py-3 pr-4">Peserta</th>
                        <th className="py-3 pr-4">Departemen</th>
                        <th className="py-3 pr-4">Sesi</th>
                        <th className="py-3 pr-4">Waktu Hadir</th>
                        <th className="py-3 pr-4">Lokasi & Jarak</th>
                        <th className="py-3 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAF3F6] text-xs">
                      {filteredRecords.map((rec) => {
                        const isValid = rec.status === 'VALID';
                        return (
                          <tr
                            key={rec.id_presensi}
                            className="hover:bg-[#F7FBFC] transition-colors"
                          >
                            <td className="py-3.5 pr-4">
                              <p className="font-bold text-[#0F2C35]">{rec.nama_lengkap}</p>
                              <p className="text-[11px] text-[#567682] tabular-nums">
                                {rec.nomor_wa} · {rec.id_peserta}
                              </p>
                            </td>
                            <td className="py-3.5 pr-4 text-[#2B4A54] font-medium">
                              {rec.departemen}
                            </td>
                            <td className="py-3.5 pr-4 font-semibold text-[#0F7B8E]">
                              {rec.sesi}
                            </td>
                            <td className="py-3.5 pr-4 text-[#2B4A54] tabular-nums whitespace-nowrap">
                              {formatDateTimeId(rec.timestamp)}
                            </td>
                            <td className="py-3.5 pr-4">
                              <p className="text-[#0F2C35] font-medium">
                                {rec.desa_kelurahan}, {rec.kecamatan}
                              </p>
                              <p className="text-[11px] text-[#567682] tabular-nums">
                                {rec.kabupaten_kota} · {formatDistanceId(rec.jarak_meter)}
                              </p>
                            </td>
                            <td className="py-3.5 text-right whitespace-nowrap">
                              <span
                                className={`inline-block px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                                  isValid
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                                }`}
                              >
                                {isValid ? 'HADIR SAH' : 'DI LUAR LOKASI'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  </motion.div>
                )}
              </AnimatePresence>
            </section>
          </div>
        ) : null}

        {/* ============================================================
            TAB 2: KELOLA SESI PLENO (AKTIF / NONAKTIF MULTI-SESI) & LOKASI KEGIATAN
           ============================================================ */}
        {activeTab === 'session' ? (
          <div className="space-y-6">
            {/* Kelola Daftar Sesi Pleno, Aktif / Nonaktif & Durasi Rundown */}
            <form
              onSubmit={(e) => void handleSaveSessionsList(e)}
              className="relative overflow-hidden bento-card-elevated rounded-2xl p-5 sm:p-6 space-y-5"
            >
              <ShimmerTopBar active={sessionsSaving || togglingSessionIdx !== null} />
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-extrabold text-[#0F2C35]">
                      Kelola Daftar Sesi Pleno (Aktif / Nonaktif)
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-extrabold tabular-nums">
                      {editableSessions.filter((s) => s.aktif).length} Sesi Aktif
                    </span>
                  </div>
                  <p className="text-xs text-[#567682] leading-relaxed">
                    Hanya sesi berstatus <strong className="text-emerald-700">Aktif</strong> yang tampil dan dapat dipilih peserta. Anda dapat mengaktifkan 1, 2, atau beberapa sesi sekaligus secara bersamaan.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleAddSessionRow}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#F4FAFC] hover:bg-[#E5F2F6] border border-[#CBE0E7] text-[#0F7B8E] text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer transition"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Tambah Sesi</span>
                </button>
              </div>

              <div className="space-y-3">
                {editableSessions.map((sesi, index) => {
                  const isToggling = togglingSessionIdx === index;
                  return (
                    <div
                      key={`sesi-row-${index}`}
                      className={`rounded-xl border p-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end transition ${
                        sesi.aktif
                          ? 'bg-emerald-50/50 border-emerald-300'
                          : 'bg-[#F7FBFC] border-[#DCEBF0]'
                      }`}
                    >
                      <div className="md:col-span-5 space-y-1">
                        <label className="block text-[11px] font-bold text-[#567682]">
                          Nama Sesi / Pleno #{index + 1}
                        </label>
                        <input
                          type="text"
                          value={sesi.nama}
                          onChange={(e) =>
                            handleUpdateEditableSession(index, 'nama', e.target.value)
                          }
                          placeholder="Contoh: Sidang Pleno I • Pembahasan Tatib"
                          className="w-full min-h-[42px] px-3.5 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-xs sm:text-sm font-semibold text-[#0F2C35] focus:outline-none"
                        />
                      </div>

                      <div className="md:col-span-2 space-y-1">
                        <label className="block text-[11px] font-bold text-[#567682]">
                          Waktu Rundown
                        </label>
                        <input
                          type="text"
                          value={sesi.waktu || ''}
                          onChange={(e) =>
                            handleUpdateEditableSession(index, 'waktu', e.target.value)
                          }
                          placeholder="07.00 - 08.30"
                          className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-xs sm:text-sm font-semibold tabular-nums text-[#0F2C35] focus:outline-none"
                        />
                      </div>

                      <div className="md:col-span-2 space-y-1">
                        <label className="block text-[11px] font-bold text-[#567682]">
                          Durasi (Mnt)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={720}
                          value={sesi.durasi_menit}
                          onChange={(e) =>
                            handleUpdateEditableSession(
                              index,
                              'durasi_menit',
                              Math.max(1, Number(e.target.value) || 30)
                            )
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-xs sm:text-sm font-bold tabular-nums text-[#0F2C35] focus:outline-none"
                        />
                      </div>

                      <div className="md:col-span-2 space-y-1">
                        <label className="block text-[11px] font-bold text-[#567682]">
                          Status Presensi
                        </label>
                        <button
                          type="button"
                          onClick={() => void handleToggleSessionActive(index)}
                          disabled={isToggling || sessionsSaving}
                          className={`w-full min-h-[42px] px-3 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 border transition cursor-pointer disabled:opacity-60 ${
                            sesi.aktif
                              ? 'bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white shadow-sm'
                              : 'bg-white hover:bg-[#EDF5F8] border-[#C6DEE6] text-[#567682]'
                          }`}
                        >
                          {isToggling ? (
                            <WaveDotsLoader light={sesi.aktif} size="sm" />
                          ) : (
                            <>
                              <Power className="w-3.5 h-3.5 shrink-0" />
                              <span>{sesi.aktif ? 'Aktif' : 'Nonaktif'}</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="md:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleRemoveSessionRow(index)}
                          disabled={editableSessions.length <= 1}
                          title="Hapus Sesi"
                          className="min-h-[42px] min-w-[42px] rounded-xl bg-white hover:bg-red-50 border border-[#CBE0E7] hover:border-red-200 text-[#567682] hover:text-red-600 flex items-center justify-center cursor-pointer transition disabled:opacity-40"
                        >
                          <Trash2 className="w-4 h-4 shrink-0" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="submit"
                disabled={sessionsSaving}
                className="w-full min-h-[48px] px-4 rounded-xl bg-gradient-to-r from-[#0F7B8E] to-[#10B981] hover:brightness-105 text-white font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
              >
                {sessionsSaving ? (
                  <>
                    <WaveDotsLoader light size="sm" />
                    <span>Menyimpan Daftar Sesi...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4 shrink-0" />
                    <span>Simpan Perubahan Daftar Sesi</span>
                  </>
                )}
              </button>
            </form>

            {/* Pengaturan Titik Lokasi Kegiatan (Latitude, Longitude) & Radius */}
            <form
              onSubmit={(e) => void handleSaveLocation(e)}
              className="relative overflow-hidden bento-card rounded-2xl p-5 sm:p-6 space-y-5"
            >
              <ShimmerTopBar active={locationSaving || locatingAdmin} />
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-base font-extrabold text-[#0F2C35] flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#F97316] shrink-0" />
                    <span>Pengaturan Titik Lokasi Kegiatan & Radius</span>
                  </h2>
                  <p className="text-xs text-[#567682] leading-relaxed">
                    Atur titik koordinat (Latitude, Longitude) tempat acara serta jarak maksimal (radius) agar kehadiran peserta di dalam area tercatat sah.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleUseCurrentLocationForAdmin}
                  disabled={locatingAdmin}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#F4FAFC] hover:bg-[#E5F2F6] border border-[#CBE0E7] text-[#0F7B8E] text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer transition disabled:opacity-60"
                >
                  {locatingAdmin ? (
                    <>
                      <WaveDotsLoader size="sm" />
                      <span>Mengambil Lokasi...</span>
                    </>
                  ) : (
                    <>
                      <Crosshair className="w-4 h-4 shrink-0" />
                      <span>Ambil Lokasi Saya Sekarang</span>
                    </>
                  )}
                </button>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="admin-paste-coords"
                  className="block text-xs font-bold text-[#0F2C35]"
                >
                  Tempel Cepat Koordinat Google Maps (Opsional)
                </label>
                <input
                  id="admin-paste-coords"
                  type="text"
                  value={coordsPasteInput}
                  onChange={(e) => handleQuickPasteCoords(e.target.value)}
                  placeholder="Tempel koordinat dari Google Maps, contoh: -5.154632, 119.446519"
                  className="w-full min-h-[44px] px-4 rounded-xl bg-[#F7FBFC] border border-[#C6DEE6] focus:border-[#0F7B8E] text-xs sm:text-sm font-semibold tabular-nums text-[#0F2C35] placeholder:text-[#8BA6B0] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="admin-lat" className="block text-xs font-bold text-[#0F2C35]">
                    Latitude (Lintang)
                  </label>
                  <input
                    id="admin-lat"
                    type="text"
                    value={targetLatInput}
                    onChange={(e) => setTargetLatInput(e.target.value)}
                    placeholder="-5.154632"
                    className="w-full min-h-[46px] px-4 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-sm font-bold tabular-nums text-[#0F2C35] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="admin-lng" className="block text-xs font-bold text-[#0F2C35]">
                    Longitude (Bujur)
                  </label>
                  <input
                    id="admin-lng"
                    type="text"
                    value={targetLngInput}
                    onChange={(e) => setTargetLngInput(e.target.value)}
                    placeholder="119.446519"
                    className="w-full min-h-[46px] px-4 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-sm font-bold tabular-nums text-[#0F2C35] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="admin-radius" className="block text-xs font-bold text-[#0F2C35]">
                    Radius Area (Meter)
                  </label>
                  <input
                    id="admin-radius"
                    type="number"
                    min={10}
                    max={10000}
                    value={radiusMeter}
                    onChange={(e) => setRadiusMeter(Number(e.target.value))}
                    className="w-full min-h-[46px] px-4 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-sm font-bold tabular-nums text-[#0F2C35] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                {googleMapsCheckUrl ? (
                  <a
                    href={googleMapsCheckUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="sm:w-auto min-h-[46px] px-4 rounded-xl bg-[#F4FAFC] hover:bg-[#E5F2F6] border border-[#CBE0E7] text-[#0F7B8E] font-extrabold text-sm flex items-center justify-center gap-2 whitespace-nowrap transition"
                  >
                    <ExternalLink className="w-4 h-4 shrink-0" />
                    <span>Cek Lokasi di Google Maps</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="sm:w-auto min-h-[46px] px-4 rounded-xl bg-[#F4FAFC] border border-[#DCEBF0] text-[#8BA6B0] font-bold text-sm flex items-center justify-center gap-2 whitespace-nowrap opacity-60 cursor-not-allowed"
                  >
                    <ExternalLink className="w-4 h-4 shrink-0" />
                    <span>Cek Lokasi di Google Maps</span>
                  </button>
                )}

                <button
                  type="submit"
                  disabled={locationSaving}
                  className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#0F2C35] hover:bg-[#173E4A] text-white font-extrabold text-sm flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                >
                  {locationSaving ? (
                    <>
                      <WaveDotsLoader light size="sm" />
                      <span>Menyimpan Lokasi...</span>
                    </>
                  ) : (
                    <>
                      <MapPin className="w-4 h-4 shrink-0" />
                      <span>Simpan Titik Lokasi & Radius</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        ) : null}

        {/* ============================================================
            TAB 3: KELOLA DAFTAR DEPARTEMEN & SINGKATAN UNTUK /LAYAR
           ============================================================ */}
        {activeTab === 'departments' ? (
          <form
            onSubmit={(e) => void handleSaveDepartments(e)}
            className="relative overflow-hidden bento-card-elevated rounded-2xl p-5 sm:p-6 max-w-4xl space-y-5"
          >
            <ShimmerTopBar active={departmentsSaving} />
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-base font-extrabold text-[#0F2C35]">
                  Kelola Daftar Departemen (Tersimpan di Sheet Departemen)
                </h2>
                <p className="text-xs text-[#567682] leading-relaxed">
                  Seluruh departemen yang Anda tambahkan disimpan langsung ke sheet{' '}
                  <strong className="text-[#0F2C35]">Departemen</strong> di Google Sheets. Hanya
                  departemen yang ada di sheet tersebut yang tampil di form peserta &amp; layar{' '}
                  <strong className="text-[#0F7B8E]">/layar</strong>.
                </p>
              </div>

              <button
                type="button"
                onClick={handleAddDepartmentRow}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#F4FAFC] hover:bg-[#E5F2F6] border border-[#CBE0E7] text-[#0F7B8E] text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer transition"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Tambah Departemen</span>
              </button>
            </div>

            {editableDepartments.length === 0 ? (
              <div className="rounded-xl bg-[#F7FBFC] border border-dashed border-[#B7D4DF] p-6 text-center space-y-3">
                <p className="text-sm font-bold text-[#0F2C35]">
                  Belum ada departemen di sheet Departemen
                </p>
                <p className="text-xs text-[#567682]">
                  Klik tombol di bawah untuk menambahkan nama departemen &amp; singkatannya lalu simpan ke Google Sheets.
                </p>
                <button
                  type="button"
                  onClick={handleAddDepartmentRow}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0F7B8E] hover:bg-[#0B6677] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Tambah Departemen Pertama</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {editableDepartments.map((dept, index) => (
                  <div
                    key={`dept-row-${index}`}
                    className="rounded-xl bg-[#F7FBFC] border border-[#DCEBF0] p-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
                  >
                    <div className="md:col-span-7 space-y-1">
                      <label className="block text-[11px] font-bold text-[#567682]">
                        Nama Departemen #{index + 1}
                      </label>
                      <input
                        type="text"
                        value={dept.nama}
                        onChange={(e) => handleUpdateDepartment(index, 'nama', e.target.value)}
                        placeholder="Contoh: Departemen Dakwah & Kaderisasi"
                        className="w-full min-h-[42px] px-3.5 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-xs sm:text-sm font-semibold text-[#0F2C35] focus:outline-none"
                      />
                    </div>

                    <div className="md:col-span-4 space-y-1">
                      <label className="block text-[11px] font-bold text-[#567682]">
                        Singkatan (Tampil di /layar)
                      </label>
                      <input
                        type="text"
                        maxLength={14}
                        value={dept.singkatan}
                        onChange={(e) => handleUpdateDepartment(index, 'singkatan', e.target.value)}
                        placeholder="Contoh: DAKWAH"
                        className="w-full min-h-[42px] px-3.5 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#0F7B8E] focus:outline-none"
                      />
                    </div>

                    <div className="md:col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleRemoveDepartmentRow(index)}
                        disabled={editableDepartments.length <= 1}
                        title="Hapus Departemen"
                        className="min-h-[42px] min-w-[42px] rounded-xl bg-white hover:bg-red-50 border border-[#CBE0E7] hover:border-red-200 text-[#567682] hover:text-red-600 flex items-center justify-center cursor-pointer transition disabled:opacity-40"
                      >
                        <Trash2 className="w-4 h-4 shrink-0" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              type="submit"
              disabled={departmentsSaving || editableDepartments.length === 0}
              className="w-full min-h-[48px] px-4 rounded-xl bg-gradient-to-r from-[#0F7B8E] to-[#10B981] text-white font-extrabold text-sm flex items-center justify-center gap-2 hover:brightness-105 transition cursor-pointer disabled:opacity-60"
            >
              {departmentsSaving ? (
                <>
                  <WaveDotsLoader light size="sm" />
                  <span>Menyimpan ke Sheet Departemen...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 shrink-0" />
                  <span>Simpan Daftar Departemen ke Sheet</span>
                </>
              )}
            </button>
          </form>
        ) : null}

        {/* ============================================================
            TAB 4: PENGATURAN LAYAR FULLSCREEN (/layar) 16:9 LANDSCAPE
           ============================================================ */}
        {activeTab === 'layar' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <form
              onSubmit={(e) => void handleSaveLayarConfig(e)}
              className="relative overflow-hidden lg:col-span-7 bento-card-elevated rounded-2xl p-5 sm:p-6 space-y-5"
            >
              <ShimmerTopBar active={layarSaving} />
              <div className="space-y-1">
                <h2 className="text-base font-extrabold text-[#0F2C35]">
                  Pengaturan Tampilan Layar 16:9 (/layar)
                </h2>
                <p className="text-xs text-[#567682] leading-relaxed">
                  Tampilan <strong className="text-[#0F2C35]">/layar</strong> menggunakan format penuh 16:9 landscape: Barcode & Alamat Link di sebelah kiri, angka total besar + rekap singkatan departemen di sebelah kanan.
                </p>
              </div>

              <div className="space-y-2">
                <label htmlFor="admin-layar-sesi" className="block text-xs font-bold text-[#0F2C35]">
                  Pleno / Sesi yang Ditampilkan di /layar
                </label>
                <select
                  id="admin-layar-sesi"
                  value={layarSesi}
                  onChange={(e) => setLayarSesi(e.target.value)}
                  className="w-full min-h-[46px] px-4 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-sm font-bold text-[#0F2C35] focus:outline-none"
                >
                  {config.daftar_sesi_detail.map((sesi) => (
                    <option key={sesi.nama} value={sesi.nama}>
                      {sesi.nama}
                      {sesi.aktif ? ' (Aktif)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label htmlFor="admin-layar-link" className="block text-xs font-bold text-[#0F2C35]">
                  Alamat Link Presensi (Ditampilkan Besar di /layar)
                </label>
                <input
                  id="admin-layar-link"
                  type="text"
                  value={layarLinkText}
                  onChange={(e) => setLayarLinkText(e.target.value)}
                  placeholder="Contoh: musda-dpd-mks.wadahdigital.my.id"
                  className="w-full min-h-[46px] px-4 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-sm font-bold text-[#0F2C35] placeholder:text-[#8BA6B0] focus:outline-none"
                />
              </div>

              <div className="space-y-3 pt-4 border-t border-[#E3EFF3]">
                <div>
                  <h3 className="text-sm font-extrabold text-[#0F2C35]">
                    Gambar Barcode / QR Code (Disimpan di Google Drive)
                  </h3>
                  <p className="text-xs text-[#567682]">
                    Unggah file gambar barcode sendiri atau biarkan kosong untuk QR otomatis dari alamat link di atas.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <label className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0F7B8E] hover:bg-[#0B6677] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition">
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    <span>Upload Gambar Barcode</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={(e) => void handleUploadLayarBarcode(e)}
                      className="hidden"
                    />
                  </label>

                  {layarBarcodePreview ? (
                    <button
                      type="button"
                      onClick={() => {
                        setLayarBarcodePreview('');
                        setLayarBarcodeUrlInput('');
                        setLayarBarcodeBase64('');
                      }}
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-[#F3F9FB] border border-[#CBE0E7] text-xs font-semibold text-[#0F2C35] cursor-pointer transition"
                    >
                      Gunakan QR Otomatis
                    </button>
                  ) : null}
                </div>

                <input
                  type="text"
                  value={layarBarcodeUrlInput}
                  onChange={(e) => {
                    setLayarBarcodeUrlInput(e.target.value);
                    setLayarBarcodeBase64('');
                    setLayarBarcodePreview(e.target.value.trim());
                  }}
                  placeholder="Atau tempel URL gambar barcode (https://...)"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-xs text-[#0F2C35] placeholder:text-[#8BA6B0] focus:outline-none"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <button
                  type="submit"
                  disabled={layarSaving}
                  className="flex-1 min-h-[48px] px-4 rounded-xl bg-gradient-to-r from-[#0F7B8E] to-[#10B981] text-white font-extrabold text-sm flex items-center justify-center gap-2 hover:brightness-105 transition cursor-pointer disabled:opacity-60"
                >
                  {layarSaving ? (
                    <>
                      <WaveDotsLoader light size="sm" />
                      <span>Menyimpan Layar...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4 shrink-0" />
                      <span>Simpan Pengaturan Layar</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onOpenProjector}
                  className="min-h-[48px] px-4 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-extrabold text-sm flex items-center justify-center gap-2 whitespace-nowrap transition cursor-pointer"
                >
                  <Monitor className="w-4 h-4 shrink-0" />
                  <span>Buka /layar Fullscreen</span>
                </button>
              </div>
            </form>

            {/* Preview Mini 16:9 Landscape /layar & Salin URL Khusus */}
            <div className="lg:col-span-5 bento-card rounded-2xl p-5 space-y-4">
              <div className="space-y-1">
                <h3 className="text-sm font-extrabold text-[#0F2C35]">
                  Pratinjau 16:9 Landscape (/layar)
                </h3>
                <p className="text-xs text-[#567682]">
                  QR Code di kiri, total besar & singkatan departemen kecil di kanan.
                </p>
              </div>

              <div className="aspect-video w-full rounded-2xl bg-white border-2 border-[#D4E7EE] overflow-hidden shadow-sm flex flex-col">
                <div className="h-1 bg-gradient-to-r from-[#10B981] via-[#0F7B8E] to-[#F97316] shrink-0" />
                <div className="flex-1 p-3 flex flex-col justify-between gap-2 min-h-0">
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#E2EEF2]">
                    <div className="flex items-center gap-2 min-w-0">
                      <BrandLogo logoUrl={config.logo_url} alt={config.nama_kegiatan} size="sm" />
                      <p className="text-[10px] font-black text-[#0F2C35] truncate">
                        {config.nama_kegiatan}
                      </p>
                    </div>
                    <span className="text-[9px] font-extrabold text-[#EA580C] bg-[#FFF7ED] border border-[#FDBA74] px-2 py-0.5 rounded-md truncate max-w-[45%]">
                      {layarSesi}
                    </span>
                  </div>

                  <div className="flex-1 grid grid-cols-12 gap-2.5 items-center min-h-0">
                    <div className="col-span-5 flex flex-col items-center gap-1">
                      <div className="p-1.5 rounded-xl border-2 border-[#0F7B8E] bg-white inline-flex">
                        {resolvedLayarBarcode ? (
                          <img
                            src={resolvedLayarBarcode}
                            alt="Preview Barcode"
                            className="w-20 h-20 object-contain"
                          />
                        ) : (
                          <QRCodeSVG value={previewLayarQrValue} size={78} />
                        )}
                      </div>
                      <p className="text-[8px] font-black text-[#0F7B8E] text-center break-all leading-tight">
                        {previewLayarLink}
                      </p>
                    </div>

                    <div className="col-span-7 flex flex-col justify-between gap-1.5 h-full">
                      <div className="rounded-xl bg-[#F7FBFC] border border-[#DCEBF0] p-2.5 flex-1 flex flex-col items-center justify-center text-center">
                        <p className="text-[8px] font-extrabold uppercase text-[#0F7B8E]">
                          TOTAL PESERTA HADIR
                        </p>
                        <span className="tabular-nums text-4xl font-black text-[#0F2C35] leading-none mt-1">
                          {previewLayarRecap ? previewLayarRecap.hadir_valid : 0}
                        </span>
                        <span className="tabular-nums text-[9px] font-bold text-[#567682] mt-1">
                          dari {dashboard.total_terdaftar} Peserta
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-1">
                        {previewLayarDepts.slice(0, 6).map((d) => (
                          <div
                            key={d.departemen}
                            className="rounded-md bg-[#F7FBFC] border border-[#E2EEF2] px-1.5 py-1 flex items-center justify-between gap-1"
                          >
                            <span className="text-[7px] font-extrabold text-[#0F7B8E] truncate">
                              {d.singkatan}
                            </span>
                            <span className="tabular-nums text-[9px] font-black text-[#0F2C35]">
                              {d.hadir}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-bold text-[#0F2C35]">Alamat Link Khusus Layar:</p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={layarPageUrl}
                    className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#F4FAFC] border border-[#CBE0E7] text-xs font-bold text-[#0F7B8E] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyLayarLink()}
                    className="min-h-[40px] px-3 rounded-xl bg-[#0F2C35] hover:bg-[#173E4A] text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition"
                  >
                    {copiedLayarUrl ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#10B981]" />
                        <span>Disalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {/* ============================================================
            TAB 5: RESET PERANGKAT PESERTA
           ============================================================ */}
        {activeTab === 'device' ? (
          <div className="max-w-2xl space-y-5">
            <form
              onSubmit={(e) => void handleResetDevice(e)}
              className="relative overflow-hidden bento-card-elevated rounded-2xl p-5 sm:p-6 space-y-4"
            >
              <ShimmerTopBar active={resetLoading} />
              <div className="space-y-1">
                <h2 className="text-base font-extrabold text-[#0F2C35]">
                  Reset Kunci HP Peserta
                </h2>
                <p className="text-xs text-[#567682] leading-relaxed">
                  Gunakan fitur ini jika ada peserta yang berganti HP sehingga nomor WhatsApp-nya dapat digunakan kembali di HP baru.
                </p>
              </div>

              <div className="space-y-2">
                <label htmlFor="admin-reset-wa" className="block text-xs font-bold text-[#0F2C35]">
                  Nomor WhatsApp Peserta
                </label>
                <input
                  id="admin-reset-wa"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={16}
                  value={resetWa}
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
                  onChange={(e) => setResetWa(e.target.value.replace(/\D/g, ''))}
                  placeholder="Contoh: 6285342576682 atau 085342576682"
                  className="w-full min-h-[46px] px-4 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-sm font-semibold tabular-nums text-[#0F2C35] placeholder:text-[#8BA6B0] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={resetLoading}
                className="w-full min-h-[46px] px-4 rounded-xl bg-gradient-to-r from-[#0F7B8E] to-[#10B981] text-white font-extrabold text-sm flex items-center justify-center gap-2 hover:brightness-105 transition cursor-pointer disabled:opacity-60"
              >
                {resetLoading ? (
                  <>
                    <WaveDotsLoader light size="sm" />
                    <span>Memproses Reset...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-4 h-4 shrink-0" />
                    <span>Reset Kunci Perangkat</span>
                  </>
                )}
              </button>
            </form>

            <div className="bento-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[#0F2C35]">
                  Bersihkan Data Uji Coba di HP Ini
                </h3>
                <p className="text-xs text-[#567682] leading-relaxed">
                  Menghapus nomor WA tersimpan dan bukti hadir di browser perangkat ini untuk pengujian.
                </p>
              </div>
              <button
                type="button"
                onClick={handleClearLocalCache}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold flex items-center justify-center gap-2 shrink-0 whitespace-nowrap transition cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>Reset Penyimpanan Lokal</span>
              </button>
            </div>
          </div>
        ) : null}

        {/* ============================================================
            TAB 6: LOGO (TERPISAH) & PREVIEW LINK WHATSAPP (UKURAN ASLI)
           ============================================================ */}
        {activeTab === 'branding' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <form
              onSubmit={(e) => void handleSaveBranding(e)}
              className="relative overflow-hidden lg:col-span-7 bento-card-elevated rounded-2xl p-5 sm:p-6 space-y-6"
            >
              <ShimmerTopBar active={brandingLoading} />
              <div className="space-y-2">
                <label
                  htmlFor="admin-nama-kegiatan"
                  className="block text-xs font-bold text-[#0F2C35]"
                >
                  Nama Kegiatan
                </label>
                <input
                  id="admin-nama-kegiatan"
                  type="text"
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  className="w-full min-h-[46px] px-4 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-sm font-semibold text-[#0F2C35] focus:outline-none"
                />
              </div>

              {/* FILE 1: LOGO KEGIATAN (TERPISAH) */}
              <div className="space-y-3 pt-4 border-t border-[#E3EFF3]">
                <div>
                  <h3 className="text-sm font-extrabold text-[#0F2C35]">
                    1. File Logo Kegiatan (Header & Favicon)
                  </h3>
                  <p className="text-xs text-[#567682]">
                    File yang diunggah otomatis tersimpan di folder Google Drive panitia.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-3.5">
                  <BrandLogo logoUrl={logoPreview} alt={eventName} size="lg" />

                  <div className="flex-1 space-y-2.5">
                    <div className="flex flex-wrap gap-2">
                      <label className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0F7B8E] hover:bg-[#0B6677] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition">
                        <Upload className="w-3.5 h-3.5 shrink-0" />
                        <span>Upload File Logo</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={(e) => void handleUploadLogo(e)}
                          className="hidden"
                        />
                      </label>

                      {logoPreview !== DEFAULT_EVENT_LOGO ? (
                        <button
                          type="button"
                          onClick={() => {
                            setLogoPreview(DEFAULT_EVENT_LOGO);
                            setLogoUrlInput(DEFAULT_EVENT_LOGO);
                            setLogoBase64('');
                          }}
                          className="min-h-[40px] px-3 py-2 rounded-xl bg-[#F3F9FB] border border-[#CBE0E7] text-xs font-semibold text-[#0F2C35] cursor-pointer transition"
                        >
                          Reset ke Logo Wahdah
                        </button>
                      ) : null}
                    </div>

                    <input
                      type="text"
                      value={logoUrlInput}
                      onChange={(e) => {
                        setLogoUrlInput(e.target.value);
                        setLogoBase64('');
                        setLogoPreview(e.target.value || DEFAULT_EVENT_LOGO);
                      }}
                      placeholder="Atau tempel URL logo publik (https://...)"
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-xs text-[#0F2C35] placeholder:text-[#8BA6B0] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* FILE 2: GAMBAR PREVIEW LINK WHATSAPP (TERPISAH DARI LOGO) */}
              <div className="space-y-3 pt-4 border-t border-[#E3EFF3]">
                <div>
                  <h3 className="text-sm font-extrabold text-[#0F2C35]">
                    2. File Gambar Preview Link WhatsApp (Terpisah dari Logo)
                  </h3>
                  <p className="text-xs text-[#567682]">
                    File ini khusus untuk thumbnail saat link dibagikan di WhatsApp. Ditampilkan mengikuti rasio ukuran asli gambar dan disimpan di folder Google Drive panitia.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <label className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition">
                    <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>Upload Gambar Preview WA</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => void handleUploadOgImage(e)}
                      className="hidden"
                    />
                  </label>

                  {ogImagePreview !== DEFAULT_EVENT_FLYER ? (
                    <button
                      type="button"
                      onClick={() => {
                        setOgImagePreview(DEFAULT_EVENT_FLYER);
                        setOgImageUrlInput(DEFAULT_EVENT_FLYER);
                        setOgImageBase64('');
                      }}
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-[#F3F9FB] border border-[#CBE0E7] text-xs font-semibold text-[#0F2C35] cursor-pointer transition"
                    >
                      Reset ke Flyer Musda V
                    </button>
                  ) : null}
                </div>

                <input
                  type="text"
                  value={ogImageUrlInput}
                  onChange={(e) => {
                    setOgImageUrlInput(e.target.value);
                    setOgImageBase64('');
                    setOgImagePreview(e.target.value || DEFAULT_EVENT_FLYER);
                  }}
                  placeholder="Atau tempel URL publik gambar preview WA (https://...)"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-white border border-[#C6DEE6] focus:border-[#0F7B8E] text-xs text-[#0F2C35] placeholder:text-[#8BA6B0] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={brandingLoading}
                className="w-full min-h-[48px] px-4 rounded-xl bg-gradient-to-r from-[#0F7B8E] to-[#10B981] text-white font-extrabold text-sm flex items-center justify-center gap-2 hover:brightness-105 transition cursor-pointer disabled:opacity-60"
              >
                {brandingLoading ? (
                  <>
                    <WaveDotsLoader light size="sm" />
                    <span>Menyimpan Logo & Preview...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Simpan Logo & Gambar Preview WA</span>
                  </>
                )}
              </button>
            </form>

            {/* Preview Kartu Link WhatsApp — Rasio Mengikuti Ukuran Asli Gambar */}
            <div className="lg:col-span-5 bento-card rounded-2xl p-5 space-y-4">
              <div className="space-y-1">
                <h3 className="text-sm font-extrabold text-[#0F2C35]">
                  Simulasi Preview Kartu Link WhatsApp
                </h3>
                <p className="text-xs text-[#567682]">
                  Foto ditampilkan sesuai rasio ukuran gambar aslinya tanpa dipotong.
                </p>
              </div>

              <div className="max-w-sm mx-auto rounded-2xl overflow-hidden bg-white border border-[#D4E7EE] shadow-md">
                <div className="w-full bg-[#F7FBFC]">
                  <img
                    src={resolvedOgPreview}
                    alt="Preview Gambar Link WhatsApp"
                    referrerPolicy="no-referrer"
                    className="w-full h-auto block"
                  />
                </div>
                <div className="p-3.5 space-y-1 bg-[#F4FAFC] border-t border-[#E1EEF2]">
                  <p className="text-xs font-extrabold text-[#0F2C35] leading-snug">
                    {eventName || config.nama_kegiatan}
                  </p>
                  <p className="text-[11px] text-[#506F7A] leading-relaxed">
                    {EVENT_META.theme} • {EVENT_META.venue}, {EVENT_META.dateLabel}.
                  </p>
                  <p className="text-[10px] font-bold text-[#0F7B8E] truncate pt-0.5">
                    {publicPageUrl.replace(/^https?:\/\//i, '')}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => void handleCopyOgTags()}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-[#0F2C35] hover:bg-[#163D49] text-white text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  {copiedOg ? (
                    <>
                      <Check className="w-4 h-4 text-[#10B981] shrink-0" />
                      <span>Tag Meta Open Graph Berhasil Disalin!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-[#FB923C] shrink-0" />
                      <span>Salin Tag Meta Open Graph (og:title, og:image)</span>
                    </>
                  )}
                </button>
                <p className="text-[11px] text-[#567682] leading-relaxed">
                  Tempel tag di bagian{' '}
                  <code className="font-bold text-[#0F2C35]">&lt;head&gt;</code> file{' '}
                  <code className="font-bold text-[#0F2C35]">index.html</code> GitHub Pages Anda agar foto preview muncul sesuai ukuran aslinya saat link dibagikan di WhatsApp.
                </p>
              </div>
            </div>
          </div>
        ) : null}
          </motion.div>
        </AnimatePresence>
      </main>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
