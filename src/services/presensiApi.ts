import {
  AdminActionResponse,
  AdminRecordsResponse,
  AttendanceReceipt,
  CheckParticipantResponse,
  DashboardData,
  DepartmentRecap,
  EventConfig,
  ParticipantSessionRecord,
  SessionDefinition,
  SessionRecap,
  SubmitPresensiPayload,
  SubmitPresensiResponse,
} from '../types/presensi';
import { formatWhatsAppDisplay, normalizeWhatsApp } from '../utils/geo';

/**
 * ============================================================================
 * KONFIGURASI URL WEB APP GOOGLE APPS SCRIPT
 * ============================================================================
 * Ganti konstanta GAS_URL di bawah ini dengan URL Web App hasil deploy Code.gs
 * (contoh: "https://script.google.com/macros/s/AKfycb.../exec").
 */
export const GAS_URL: string = 'TEMPEL_URL_WEB_APP_APPS_SCRIPT_DISINI';

export function isGasConfigured(): boolean {
  const url = GAS_URL.trim();
  return (
    url.length > 0 &&
    url !== 'TEMPEL_URL_WEB_APP_APPS_SCRIPT_DISINI' &&
    /^https?:\/\//i.test(url)
  );
}

export const DEFAULT_EVENT_LOGO = 'assets/aistudio/logo_wi_2155ce6a.png';
export const DEFAULT_EVENT_FLYER = 'assets/aistudio/image_0c4d7685.png';
export const EVENT_META = {
  shortTitle: 'MUSYAWARAH DAERAH V',
  organization: 'DPD WAHDAH ISLAMIYAH MAKASSAR',
  theme: 'Memantapkan Persatuan dan Kolaborasi Menuju Makassar Berkah',
  venue: 'Hotel Swiss-Belinn Panakkukang',
  address: 'Jl. Adiyaksa Baru, Pandang, Kec. Panakkukang, Kota Makassar, Sulawesi Selatan',
  dateLabel: 'Sabtu, 12 Desember 2026 / 3 Rajab 1448 H',
  timeLabel: 'Pukul 08:00 sd Selesai WITA',
  website: 'wahdahmakassar.or.id',
};

/**
 * Sesi & durasi persis mengikuti Rundown Acara Musda V DPD Wahdah Islamiyah Makassar:
 * - Registrasi Peserta (07.00 - 08.30) = 90 menit
 * - Sidang Pleno I (11.30 - 12.00)     = 30 menit
 * - Sidang Pleno II (13.30 - 14.30)    = 60 menit
 * - Sidang Pleno III (14.30 - 15.15)   = 45 menit
 * - Sidang Pleno IV (16.00 - 16.30)    = 30 menit
 * - Sidang Pleno V (16.30 - 17.00)     = 30 menit
 * - Sidang Pleno VI (17.00 - 18.00)    = 60 menit
 */
export const DEFAULT_RUNDOWN_SESSIONS: SessionDefinition[] = [
  {
    nama: 'Registrasi Peserta',
    waktu: '07.00 - 08.30',
    durasi_menit: 90,
  },
  {
    nama: 'Sidang Pleno I • Pembahasan Tata Tertib (Tatib) dan Matriks Manual Acara Musda',
    waktu: '11.30 - 12.00',
    durasi_menit: 30,
  },
  {
    nama: 'Sidang Pleno II • Pembacaan dan Pembahasan LPJ Ketua DPD',
    waktu: '13.30 - 14.30',
    durasi_menit: 60,
  },
  {
    nama: 'Sidang Pleno III • Pembahasan Rekomendasi Organisasi',
    waktu: '14.30 - 15.15',
    durasi_menit: 45,
  },
  {
    nama: 'Sidang Pleno IV • Pembahasan Kriteria dan Mekanisme Pemilihan Ketua DPD',
    waktu: '16.00 - 16.30',
    durasi_menit: 30,
  },
  {
    nama: 'Sidang Pleno V • Pemilihan Ketua DPD dan Sekaligus Penetapannya',
    waktu: '16.30 - 17.00',
    durasi_menit: 30,
  },
  {
    nama: 'Sidang Pleno VI • Serah Terima Amanah Ketua DPD dan Pidato Singkat',
    waktu: '17.00 - 18.00',
    durasi_menit: 60,
  },
];

/* ============================================================================
 * DATA SIMULASI REALISTIS (AKTIF OTOMATIS SEBELUM GAS_URL DIISI)
 * ============================================================================ */

interface MockParticipantRecord {
  id_peserta: string;
  nama_lengkap: string;
  departemen: string;
  nomor_wa: string;
  device_id: string;
}

interface MockDatabaseState {
  admin_pin: string;
  config: EventConfig;
  participants: MockParticipantRecord[];
  baseDepartmentTotals: Record<string, number>;
  baseDepartmentHadir: Record<string, number>;
  baseSessionCounts: Record<string, { valid: number; luar: number }>;
  baseUniqueCount: number;
  receipts: AttendanceReceipt[];
}

const DEMO_DB_KEY = 'presensi_demo_musda_v_rundown_v4';

function createSeedReceipts(): AttendanceReceipt[] {
  const now = Date.now();
  const minsAgo = (m: number) => new Date(now - m * 60 * 1000).toISOString();
  const s0 = DEFAULT_RUNDOWN_SESSIONS[0].nama;
  const s1 = DEFAULT_RUNDOWN_SESSIONS[1].nama;

  return [
    {
      id_presensi: 'HDR-20261212-071804',
      timestamp: minsAgo(140),
      sesi: s0,
      id_peserta: 'MUSDA-001',
      nama_lengkap: 'Ust. Ahmad Fauzi, S.Pd.I.',
      departemen: 'Departemen Dakwah & Kaderisasi',
      nomor_wa: '081234567890',
      jarak_meter: 28,
      akurasi_meter: 12,
      desa_kelurahan: 'Pandang',
      kecamatan: 'Panakkukang',
      kabupaten_kota: 'Kota Makassar',
      provinsi: 'Sulawesi Selatan',
      status: 'VALID',
    },
    {
      id_presensi: 'HDR-20261212-072542',
      timestamp: minsAgo(132),
      sesi: s0,
      id_peserta: 'MUSDA-002',
      nama_lengkap: 'Muhammad Syahrul Ramadhan',
      departemen: 'Departemen Humas & Infokom',
      nomor_wa: '081298765432',
      jarak_meter: 42,
      akurasi_meter: 14,
      desa_kelurahan: 'Pandang',
      kecamatan: 'Panakkukang',
      kabupaten_kota: 'Kota Makassar',
      provinsi: 'Sulawesi Selatan',
      status: 'VALID',
    },
    {
      id_presensi: 'HDR-20261212-073111',
      timestamp: minsAgo(125),
      sesi: s0,
      id_peserta: 'MUSDA-003',
      nama_lengkap: 'H. Abdurrahman Hakim, M.Pd.',
      departemen: 'Departemen Pendidikan & Tarbiyah',
      nomor_wa: '081311223344',
      jarak_meter: 35,
      akurasi_meter: 10,
      desa_kelurahan: 'Pandang',
      kecamatan: 'Panakkukang',
      kabupaten_kota: 'Kota Makassar',
      provinsi: 'Sulawesi Selatan',
      status: 'VALID',
    },
    {
      id_presensi: 'HDR-20261212-074450',
      timestamp: minsAgo(112),
      sesi: s0,
      id_peserta: 'MUSDA-004',
      nama_lengkap: 'Ir. Hendra Kusuma Wijaya',
      departemen: 'Departemen Ekonomi & Keuangan',
      nomor_wa: '085612345678',
      jarak_meter: 1420,
      akurasi_meter: 22,
      desa_kelurahan: 'Masale',
      kecamatan: 'Panakkukang',
      kabupaten_kota: 'Kota Makassar',
      provinsi: 'Sulawesi Selatan',
      status: 'DI LUAR LOKASI',
    },
    {
      id_presensi: 'HDR-20261212-113218',
      timestamp: minsAgo(24),
      sesi: s1,
      id_peserta: 'MUSDA-002',
      nama_lengkap: 'Muhammad Syahrul Ramadhan',
      departemen: 'Departemen Humas & Infokom',
      nomor_wa: '081298765432',
      jarak_meter: 24,
      akurasi_meter: 11,
      desa_kelurahan: 'Pandang',
      kecamatan: 'Panakkukang',
      kabupaten_kota: 'Kota Makassar',
      provinsi: 'Sulawesi Selatan',
      status: 'VALID',
    },
    {
      id_presensi: 'HDR-20261212-113509',
      timestamp: minsAgo(19),
      sesi: s1,
      id_peserta: 'MUSDA-003',
      nama_lengkap: 'H. Abdurrahman Hakim, M.Pd.',
      departemen: 'Departemen Pendidikan & Tarbiyah',
      nomor_wa: '081311223344',
      jarak_meter: 31,
      akurasi_meter: 9,
      desa_kelurahan: 'Pandang',
      kecamatan: 'Panakkukang',
      kabupaten_kota: 'Kota Makassar',
      provinsi: 'Sulawesi Selatan',
      status: 'VALID',
    },
    {
      id_presensi: 'HDR-20261212-114127',
      timestamp: minsAgo(14),
      sesi: s1,
      id_peserta: 'MUSDA-005',
      nama_lengkap: 'dr. Fadhil Mubarak',
      departemen: 'Departemen Sosial & Kesehatan',
      nomor_wa: '081577889900',
      jarak_meter: 62,
      akurasi_meter: 15,
      desa_kelurahan: 'Pandang',
      kecamatan: 'Panakkukang',
      kabupaten_kota: 'Kota Makassar',
      provinsi: 'Sulawesi Selatan',
      status: 'VALID',
    },
  ];
}

function createInitialMockState(): MockDatabaseState {
  const activeSession = DEFAULT_RUNDOWN_SESSIONS[1]; // Sidang Pleno I (30 menit)
  const endIso = new Date(Date.now() + activeSession.durasi_menit * 60 * 1000).toISOString();
  const names = DEFAULT_RUNDOWN_SESSIONS.map((s) => s.nama);

  return {
    admin_pin: '2026',
    config: {
      nama_kegiatan: 'Musyawarah Daerah V • DPD Wahdah Islamiyah Makassar',
      logo_url: DEFAULT_EVENT_LOGO,
      og_image_url: DEFAULT_EVENT_FLYER,
      sesi_aktif: activeSession.nama,
      sesi_berakhir_iso: endIso,
      target_lat: -5.15836,
      target_lng: 119.44684,
      radius_meter: 150,
      daftar_sesi: names,
      daftar_sesi_detail: DEFAULT_RUNDOWN_SESSIONS.map((s) => ({ ...s })),
      layar_sesi: activeSession.nama,
      layar_link_text: '',
      layar_barcode_url: '',
    },
    participants: [
      {
        id_peserta: 'MUSDA-001',
        nama_lengkap: 'Ust. Ahmad Fauzi, S.Pd.I.',
        departemen: 'Departemen Dakwah & Kaderisasi',
        nomor_wa: '081234567890',
        device_id: '',
      },
      {
        id_peserta: 'MUSDA-002',
        nama_lengkap: 'Muhammad Syahrul Ramadhan',
        departemen: 'Departemen Humas & Infokom',
        nomor_wa: '081298765432',
        device_id: '',
      },
      {
        id_peserta: 'MUSDA-003',
        nama_lengkap: 'H. Abdurrahman Hakim, M.Pd.',
        departemen: 'Departemen Pendidikan & Tarbiyah',
        nomor_wa: '081311223344',
        device_id: '',
      },
      {
        id_peserta: 'MUSDA-004',
        nama_lengkap: 'Ir. Hendra Kusuma Wijaya',
        departemen: 'Departemen Ekonomi & Keuangan',
        nomor_wa: '085612345678',
        device_id: '',
      },
      {
        id_peserta: 'MUSDA-005',
        nama_lengkap: 'dr. Fadhil Mubarak',
        departemen: 'Departemen Sosial & Kesehatan',
        nomor_wa: '081577889900',
        device_id: '',
      },
      {
        id_peserta: 'MUSDA-006',
        nama_lengkap: 'Ust. Zulkifli Mansyur, Lc.',
        departemen: 'Kesekretariatan & Panitia Musda V',
        nomor_wa: '082144556677',
        device_id: '',
      },
    ],
    baseDepartmentTotals: {
      'Departemen Dakwah & Kaderisasi': 32,
      'Departemen Pendidikan & Tarbiyah': 28,
      'Departemen Sosial & Kesehatan': 22,
      'Departemen Ekonomi & Keuangan': 20,
      'Departemen Humas & Infokom': 18,
      'Kesekretariatan & Panitia Musda V': 24,
    },
    baseDepartmentHadir: {
      'Departemen Dakwah & Kaderisasi': 28,
      'Departemen Pendidikan & Tarbiyah': 24,
      'Departemen Sosial & Kesehatan': 18,
      'Departemen Ekonomi & Keuangan': 17,
      'Departemen Humas & Infokom': 16,
      'Kesekretariatan & Panitia Musda V': 22,
    },
    baseSessionCounts: {
      [DEFAULT_RUNDOWN_SESSIONS[0].nama]: { valid: 135, luar: 3 },
      [DEFAULT_RUNDOWN_SESSIONS[1].nama]: { valid: 122, luar: 4 },
      [DEFAULT_RUNDOWN_SESSIONS[2].nama]: { valid: 0, luar: 0 },
      [DEFAULT_RUNDOWN_SESSIONS[3].nama]: { valid: 0, luar: 0 },
      [DEFAULT_RUNDOWN_SESSIONS[4].nama]: { valid: 0, luar: 0 },
      [DEFAULT_RUNDOWN_SESSIONS[5].nama]: { valid: 0, luar: 0 },
      [DEFAULT_RUNDOWN_SESSIONS[6].nama]: { valid: 0, luar: 0 },
    },
    baseUniqueCount: 138,
    receipts: createSeedReceipts(),
  };
}

function loadMockState(): MockDatabaseState {
  try {
    const raw = localStorage.getItem(DEMO_DB_KEY);
    if (!raw) {
      const initial = createInitialMockState();
      localStorage.setItem(DEMO_DB_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as MockDatabaseState;
    if (!parsed || !parsed.config || !Array.isArray(parsed.participants)) {
      const initial = createInitialMockState();
      localStorage.setItem(DEMO_DB_KEY, JSON.stringify(initial));
      return initial;
    }
    if (!parsed.config.og_image_url) {
      parsed.config.og_image_url = DEFAULT_EVENT_FLYER;
    }
    if (!Array.isArray(parsed.config.daftar_sesi_detail) || parsed.config.daftar_sesi_detail.length === 0) {
      parsed.config.daftar_sesi_detail = parsed.config.daftar_sesi.map((nama) => ({
        nama,
        waktu: '',
        durasi_menit: 30,
      }));
    }
    if (!parsed.config.layar_sesi) {
      parsed.config.layar_sesi = parsed.config.sesi_aktif;
    }
    return parsed;
  } catch {
    return createInitialMockState();
  }
}

function saveMockState(state: MockDatabaseState): void {
  try {
    localStorage.setItem(DEMO_DB_KEY, JSON.stringify(state));
  } catch {
    // Abaikan jika penyimpanan penuh
  }
}

function buildMockParticipantHistory(
  state: MockDatabaseState,
  waNorm: string
): ParticipantSessionRecord[] {
  return state.config.daftar_sesi.map((sesiName) => {
    const found = state.receipts.find(
      (r) => normalizeWhatsApp(r.nomor_wa) === waNorm && r.sesi === sesiName
    );
    return {
      sesi: sesiName,
      status: found ? found.status : 'BELUM HADIR',
      timestamp: found?.timestamp,
      receipt: found || null,
    };
  });
}

function buildMockDashboard(state: MockDatabaseState): DashboardData {
  const totalTerdaftar = Object.values(state.baseDepartmentTotals).reduce((a, b) => a + b, 0);
  const sesiAktif = state.config.sesi_aktif;

  const extraReceiptsActiveValid = state.receipts.filter(
    (r) => r.sesi === sesiAktif && r.status === 'VALID'
  );

  const rekapSesi: SessionRecap[] = state.config.daftar_sesi_detail.map((sesiDef) => {
    const nama = sesiDef.nama;
    const base = state.baseSessionCounts[nama] || { valid: 0, luar: 0 };
    const extraValid = state.receipts.filter((r) => r.sesi === nama && r.status === 'VALID').length;
    const extraLuar = state.receipts.filter(
      (r) => r.sesi === nama && r.status === 'DI LUAR LOKASI'
    ).length;
    const hadirValid = Math.min(totalTerdaftar, base.valid + extraValid);
    const luarLokasi = base.luar + extraLuar;
    return {
      nama,
      waktu: sesiDef.waktu,
      durasi_menit: sesiDef.durasi_menit,
      hadir_valid: hadirValid,
      luar_lokasi: luarLokasi,
      total_terdaftar: totalTerdaftar,
      persentase: totalTerdaftar > 0 ? Math.round((hadirValid / totalTerdaftar) * 1000) / 10 : 0,
      aktif: nama === sesiAktif,
    };
  });

  const activeSessionEntry = rekapSesi.find((s) => s.nama === sesiAktif);
  const activeValid = activeSessionEntry ? activeSessionEntry.hadir_valid : 0;
  const activeLuar = activeSessionEntry ? activeSessionEntry.luar_lokasi : 0;

  const rekapDepartemen: DepartmentRecap[] = Object.keys(state.baseDepartmentTotals).map((dept) => {
    const total = state.baseDepartmentTotals[dept];
    const baseHadir =
      sesiAktif === DEFAULT_RUNDOWN_SESSIONS[1].nama
        ? state.baseDepartmentHadir[dept] || 0
        : Math.round((activeValid / Math.max(1, totalTerdaftar)) * total);
    const extraDept = extraReceiptsActiveValid.filter((r) => r.departemen === dept).length;
    const hadir = Math.min(total, baseHadir + extraDept);
    return {
      departemen: dept,
      hadir,
      total,
      persentase: total > 0 ? Math.round((hadir / total) * 1000) / 10 : 0,
    };
  });

  const uniqueNewValid = new Set(
    state.receipts.filter((r) => r.status === 'VALID').map((r) => normalizeWhatsApp(r.nomor_wa))
  ).size;

  const baseSpark = [18, 34, 52, 68, 84, 98, 108, activeValid];
  const sparkline =
    activeValid === 0
      ? [0, 0, 0, 0, 0, 0, 0, 0]
      : baseSpark.map((_v, idx) =>
          idx === baseSpark.length - 1
            ? activeValid
            : Math.min(activeValid, Math.round((activeValid * (idx + 1)) / 8))
        );

  return {
    config: state.config,
    total_terdaftar: totalTerdaftar,
    hadir_valid_sesi_aktif: activeValid,
    hadir_luar_lokasi_sesi_aktif: activeLuar,
    persentase_sesi_aktif:
      totalTerdaftar > 0 ? Math.round((activeValid / totalTerdaftar) * 1000) / 10 : 0,
    total_hadir_unik_keseluruhan: Math.min(totalTerdaftar, state.baseUniqueCount + uniqueNewValid),
    rekap_sesi: rekapSesi,
    rekap_departemen: rekapDepartemen,
    sparkline,
    server_time: new Date().toISOString(),
  };
}

export const DEMO_SAMPLE_WA_NUMBERS = [
  { wa: '081234567890', nama: 'Ust. Ahmad Fauzi, S.Pd.I.', dept: 'Departemen Dakwah & Kaderisasi' },
  { wa: '081298765432', nama: 'Muhammad Syahrul Ramadhan', dept: 'Departemen Humas & Infokom' },
  { wa: '081311223344', nama: 'H. Abdurrahman Hakim, M.Pd.', dept: 'Departemen Pendidikan & Tarbiyah' },
];

/* ============================================================================
 * FUNGSI API (OTOMATIS FETCH KE GAS_URL JIKA SUDAH DIISI)
 * ============================================================================ */

async function postToGas<T>(payload: Record<string, unknown>): Promise<T> {
  const response = await fetch(GAS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error('Gagal terhubung. Silakan coba beberapa saat lagi.');
  }
  return (await response.json()) as T;
}

function normalizeDashboardPayload(data: DashboardData): DashboardData {
  const cfg = data.config;
  const detail: SessionDefinition[] =
    Array.isArray(cfg.daftar_sesi_detail) && cfg.daftar_sesi_detail.length > 0
      ? cfg.daftar_sesi_detail
      : (cfg.daftar_sesi || []).map((nama) => {
          const match = DEFAULT_RUNDOWN_SESSIONS.find((s) => s.nama === nama);
          return match || { nama, waktu: '', durasi_menit: 30 };
        });

  return {
    ...data,
    config: {
      ...cfg,
      og_image_url: cfg.og_image_url || DEFAULT_EVENT_FLYER,
      daftar_sesi_detail: detail,
      daftar_sesi: detail.map((d) => d.nama),
      layar_sesi: cfg.layar_sesi || cfg.sesi_aktif,
      layar_link_text: cfg.layar_link_text || '',
      layar_barcode_url: cfg.layar_barcode_url || '',
    },
  };
}

export async function fetchDashboardData(): Promise<DashboardData> {
  if (!isGasConfigured()) {
    const state = loadMockState();
    return buildMockDashboard(state);
  }

  const url = `${GAS_URL}?action=dashboard&_ts=${Date.now()}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error('Gagal memuat informasi kegiatan.');
  }
  const json = await response.json();
  if (!json.ok || !json.data) {
    throw new Error(json.error || 'Informasi kegiatan belum tersedia.');
  }
  return normalizeDashboardPayload(json.data as DashboardData);
}

export async function checkParticipant(
  wa: string,
  deviceId: string,
  selectedSesi?: string
): Promise<CheckParticipantResponse> {
  if (!isGasConfigured()) {
    await new Promise((r) => setTimeout(r, 220));
    const state = loadMockState();
    const waNorm = normalizeWhatsApp(wa);
    if (!waNorm || waNorm.length < 9) {
      return { ok: false, error: 'Masukkan nomor WhatsApp yang benar (minimal 9 digit).' };
    }
    const found = state.participants.find((p) => normalizeWhatsApp(p.nomor_wa) === waNorm);
    if (!found) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        error:
          'Nomor WhatsApp belum terdaftar di daftar peserta Musda V. Silakan periksa kembali atau hubungi panitia.',
      };
    }
    if (found.device_id && found.device_id !== deviceId) {
      return {
        ok: false,
        code: 'DEVICE_MISMATCH',
        error:
          'Nomor WhatsApp ini sudah digunakan pada HP lain. Hubungi panitia jika Anda berganti HP.',
      };
    }
    const targetSesi = selectedSesi || state.config.sesi_aktif;
    const existingReceipt =
      state.receipts.find(
        (r) => normalizeWhatsApp(r.nomor_wa) === waNorm && r.sesi === targetSesi
      ) || null;

    return {
      ok: true,
      peserta: {
        id_peserta: found.id_peserta,
        nama_lengkap: found.nama_lengkap,
        departemen: found.departemen,
        nomor_wa: formatWhatsAppDisplay(found.nomor_wa),
        device_locked: Boolean(found.device_id),
      },
      sudah_presensi: Boolean(existingReceipt),
      bukti_presensi: existingReceipt,
      riwayat_peserta: buildMockParticipantHistory(state, waNorm),
    };
  }

  const sesiParam = selectedSesi ? `&sesi=${encodeURIComponent(selectedSesi)}` : '';
  const url = `${GAS_URL}?action=cek_peserta&wa=${encodeURIComponent(
    wa
  )}&device_id=${encodeURIComponent(deviceId)}${sesiParam}&_ts=${Date.now()}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error('Gagal memeriksa nomor WhatsApp.');
  }
  return (await response.json()) as CheckParticipantResponse;
}

export async function submitPresensi(
  payload: SubmitPresensiPayload
): Promise<SubmitPresensiResponse> {
  if (!isGasConfigured()) {
    await new Promise((r) => setTimeout(r, 300));
    const state = loadMockState();
    const waNorm = normalizeWhatsApp(payload.wa);
    const participant = state.participants.find((p) => normalizeWhatsApp(p.nomor_wa) === waNorm);
    if (!participant) {
      return { ok: false, error: 'Nama peserta tidak ditemukan.' };
    }
    if (participant.device_id && participant.device_id !== payload.device_id) {
      return {
        ok: false,
        code: 'DEVICE_MISMATCH',
        error: 'Nomor WhatsApp ini sudah digunakan pada HP lain.',
      };
    }

    const otherUsingDevice = state.participants.find(
      (p) => p.device_id === payload.device_id && normalizeWhatsApp(p.nomor_wa) !== waNorm
    );
    if (otherUsingDevice) {
      return {
        ok: false,
        code: 'DEVICE_USED_BY_OTHER',
        error: `HP ini sudah digunakan atas nama ${otherUsingDevice.nama_lengkap}.`,
      };
    }

    const existing = state.receipts.find(
      (r) => normalizeWhatsApp(r.nomor_wa) === waNorm && r.sesi === payload.sesi
    );
    if (existing) {
      return {
        ok: true,
        duplicate: true,
        message: `Kehadiran Anda pada sesi ${payload.sesi} sudah tercatat.`,
        bukti_presensi: existing,
        riwayat_peserta: buildMockParticipantHistory(state, waNorm),
        dashboard: buildMockDashboard(state),
      };
    }

    participant.device_id = payload.device_id;

    const status: 'VALID' | 'DI LUAR LOKASI' =
      payload.jarak_meter <= state.config.radius_meter ? 'VALID' : 'DI LUAR LOKASI';

    const receipt: AttendanceReceipt = {
      id_presensi: `HDR-${new Date().getFullYear()}-${String(
        Math.floor(100000 + Math.random() * 900000)
      )}`,
      timestamp: new Date().toISOString(),
      sesi: payload.sesi,
      id_peserta: participant.id_peserta,
      nama_lengkap: participant.nama_lengkap,
      departemen: participant.departemen,
      nomor_wa: formatWhatsAppDisplay(participant.nomor_wa),
      jarak_meter: Math.round(payload.jarak_meter),
      akurasi_meter: Math.round(payload.akurasi_meter),
      desa_kelurahan: payload.desa_kelurahan || '-',
      kecamatan: payload.kecamatan || '-',
      kabupaten_kota: payload.kabupaten_kota || '-',
      provinsi: payload.provinsi || '-',
      status,
    };

    state.receipts.unshift(receipt);
    saveMockState(state);

    return {
      ok: true,
      duplicate: false,
      message:
        status === 'VALID'
          ? 'Alhamdulillah, kehadiran Anda tercatat sah.'
          : 'Catatan kehadiran masuk, namun lokasi berada di luar area acara.',
      bukti_presensi: receipt,
      riwayat_peserta: buildMockParticipantHistory(state, waNorm),
      dashboard: buildMockDashboard(state),
    };
  }

  const res = await postToGas<SubmitPresensiResponse>({
    action: 'submit_presensi',
    ...payload,
  });
  if (res.dashboard) {
    res.dashboard = normalizeDashboardPayload(res.dashboard);
  }
  return res;
}

export async function fetchAdminRecords(
  pin: string,
  sesiFilter?: string
): Promise<AdminRecordsResponse> {
  if (!isGasConfigured()) {
    await new Promise((r) => setTimeout(r, 180));
    const state = loadMockState();
    if (pin.trim() !== state.admin_pin) {
      return { ok: false, error: 'PIN Admin salah. (PIN default: 2026)' };
    }
    const list = state.receipts.filter((r) =>
      !sesiFilter || sesiFilter === 'ALL' ? true : r.sesi === sesiFilter
    );
    return { ok: true, records: list };
  }

  const sesiQuery = sesiFilter ? `&sesi=${encodeURIComponent(sesiFilter)}` : '';
  const url = `${GAS_URL}?action=admin_rekap&pin=${encodeURIComponent(pin)}${sesiQuery}&_ts=${Date.now()}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error('Gagal memuat daftar kehadiran per sesi.');
  }
  return (await response.json()) as AdminRecordsResponse;
}

export async function adminResetDevice(pin: string, wa: string): Promise<AdminActionResponse> {
  if (!isGasConfigured()) {
    await new Promise((r) => setTimeout(r, 200));
    const state = loadMockState();
    if (pin.trim() !== state.admin_pin) {
      return { ok: false, error: 'PIN Admin salah. (PIN default: 2026)' };
    }
    const waNorm = normalizeWhatsApp(wa);
    const participant = state.participants.find((p) => normalizeWhatsApp(p.nomor_wa) === waNorm);
    if (!participant) {
      return { ok: false, error: 'Nomor WhatsApp tidak ditemukan dalam daftar peserta.' };
    }
    participant.device_id = '';
    saveMockState(state);
    return {
      ok: true,
      message: `Kunci HP untuk ${participant.nama_lengkap} (${participant.nomor_wa}) berhasil di-reset.`,
    };
  }

  return postToGas<AdminActionResponse>({
    action: 'admin_reset_device',
    pin,
    wa,
  });
}

export async function adminSetSession(
  pin: string,
  sesi: string,
  durasiMenit: number,
  radiusMeter?: number,
  targetLat?: number,
  targetLng?: number
): Promise<AdminActionResponse> {
  if (!isGasConfigured()) {
    await new Promise((r) => setTimeout(r, 200));
    const state = loadMockState();
    if (pin.trim() !== state.admin_pin) {
      return { ok: false, error: 'PIN Admin salah. (PIN default: 2026)' };
    }
    state.config.sesi_aktif = sesi;
    state.config.sesi_berakhir_iso = new Date(Date.now() + durasiMenit * 60 * 1000).toISOString();
    if (typeof radiusMeter === 'number' && !Number.isNaN(radiusMeter) && radiusMeter >= 10) {
      state.config.radius_meter = Math.round(radiusMeter);
    }
    if (typeof targetLat === 'number' && !Number.isNaN(targetLat)) {
      state.config.target_lat = targetLat;
    }
    if (typeof targetLng === 'number' && !Number.isNaN(targetLng)) {
      state.config.target_lng = targetLng;
    }
    saveMockState(state);
    return {
      ok: true,
      message: `Sesi "${sesi}" berhasil diaktifkan selama ${durasiMenit} menit.`,
      dashboard: buildMockDashboard(state),
    };
  }

  const res = await postToGas<AdminActionResponse>({
    action: 'admin_set_sesi',
    pin,
    sesi,
    durasi_menit: durasiMenit,
    radius_meter: radiusMeter,
    target_lat: targetLat,
    target_lng: targetLng,
  });
  if (res.dashboard) res.dashboard = normalizeDashboardPayload(res.dashboard);
  return res;
}

export async function adminSaveSessions(
  pin: string,
  sessions: SessionDefinition[]
): Promise<AdminActionResponse> {
  if (!isGasConfigured()) {
    await new Promise((r) => setTimeout(r, 200));
    const state = loadMockState();
    if (pin.trim() !== state.admin_pin) {
      return { ok: false, error: 'PIN Admin salah. (PIN default: 2026)' };
    }
    const cleaned = sessions
      .map((s) => ({
        nama: s.nama.trim(),
        waktu: (s.waktu || '').trim(),
        durasi_menit: Math.max(1, Math.min(720, Math.round(Number(s.durasi_menit) || 30))),
      }))
      .filter((s) => s.nama.length > 0);

    if (cleaned.length === 0) {
      return { ok: false, error: 'Minimal harus ada 1 sesi/pleno.' };
    }

    const names = cleaned.map((s) => s.nama);
    state.config.daftar_sesi_detail = cleaned;
    state.config.daftar_sesi = names;
    if (!names.includes(state.config.sesi_aktif)) {
      state.config.sesi_aktif = names[0];
    }
    if (!names.includes(state.config.layar_sesi)) {
      state.config.layar_sesi = names[0];
    }
    saveMockState(state);

    return {
      ok: true,
      message: `Daftar sesi berhasil diperbarui (${cleaned.length} sesi).`,
      dashboard: buildMockDashboard(state),
    };
  }

  const res = await postToGas<AdminActionResponse>({
    action: 'admin_save_sessions',
    pin,
    sessions,
  });
  if (res.dashboard) res.dashboard = normalizeDashboardPayload(res.dashboard);
  return res;
}

export async function adminSaveLayar(
  pin: string,
  layarSesi: string,
  layarLinkText: string,
  layarBarcodeUrl: string,
  layarBarcodeBase64?: string
): Promise<AdminActionResponse> {
  if (!isGasConfigured()) {
    await new Promise((r) => setTimeout(r, 200));
    const state = loadMockState();
    if (pin.trim() !== state.admin_pin) {
      return { ok: false, error: 'PIN Admin salah. (PIN default: 2026)' };
    }
    state.config.layar_sesi = layarSesi.trim() || state.config.sesi_aktif;
    state.config.layar_link_text = layarLinkText.trim();
    state.config.layar_barcode_url =
      layarBarcodeBase64 !== undefined && layarBarcodeBase64.length > 0
        ? layarBarcodeBase64
        : layarBarcodeUrl.trim();
    saveMockState(state);

    return {
      ok: true,
      message: 'Pengaturan tampilan /layar berhasil disimpan.',
      layar_barcode_url: state.config.layar_barcode_url,
      dashboard: buildMockDashboard(state),
    };
  }

  const res = await postToGas<AdminActionResponse>({
    action: 'admin_save_layar',
    pin,
    layar_sesi: layarSesi,
    layar_link_text: layarLinkText,
    layar_barcode_url: layarBarcodeUrl,
    layar_barcode_base64: layarBarcodeBase64 || '',
  });
  if (res.dashboard) res.dashboard = normalizeDashboardPayload(res.dashboard);
  return res;
}

export async function adminSaveBranding(
  pin: string,
  namaKegiatan: string,
  logoUrl: string,
  logoBase64?: string,
  ogImageUrl?: string,
  ogImageBase64?: string
): Promise<AdminActionResponse> {
  if (!isGasConfigured()) {
    await new Promise((r) => setTimeout(r, 200));
    const state = loadMockState();
    if (pin.trim() !== state.admin_pin) {
      return { ok: false, error: 'PIN Admin salah. (PIN default: 2026)' };
    }
    state.config.nama_kegiatan = namaKegiatan.trim();
    state.config.logo_url = logoBase64 || logoUrl.trim() || DEFAULT_EVENT_LOGO;
    state.config.og_image_url =
      ogImageBase64 ||
      (ogImageUrl !== undefined ? ogImageUrl.trim() : state.config.og_image_url) ||
      DEFAULT_EVENT_FLYER;
    saveMockState(state);
    return {
      ok: true,
      message: 'Nama kegiatan, logo, dan gambar preview link WhatsApp berhasil diperbarui.',
      logo_url: state.config.logo_url,
      og_image_url: state.config.og_image_url,
      dashboard: buildMockDashboard(state),
    };
  }

  const res = await postToGas<AdminActionResponse>({
    action: 'admin_save_branding',
    pin,
    nama_kegiatan: namaKegiatan,
    logo_url: logoUrl,
    logo_base64: logoBase64 || '',
    og_image_url: ogImageUrl || '',
    og_image_base64: ogImageBase64 || '',
  });
  if (res.dashboard) res.dashboard = normalizeDashboardPayload(res.dashboard);
  return res;
}
