export interface SessionDefinition {
  nama: string;
  waktu?: string;
  durasi_menit: number;
  aktif: boolean;
}

export interface DepartmentDefinition {
  nama: string;
  singkatan: string;
}

export interface EventConfig {
  nama_kegiatan: string;
  logo_url: string;
  og_image_url: string;
  sesi_aktif: string;
  sesi_berakhir_iso: string;
  target_lat: number;
  target_lng: number;
  radius_meter: number;
  daftar_sesi: string[];
  daftar_sesi_detail: SessionDefinition[];
  daftar_departemen: DepartmentDefinition[];
  layar_sesi: string;
  layar_link_text: string;
  layar_barcode_url: string;
}

export interface SessionRecap {
  nama: string;
  waktu?: string;
  durasi_menit?: number;
  hadir_valid: number;
  luar_lokasi: number;
  total_terdaftar: number;
  persentase: number;
  aktif: boolean;
}

export interface DepartmentRecap {
  departemen: string;
  singkatan: string;
  hadir: number;
  total: number;
  persentase: number;
}

export interface RecentAttendee {
  id_presensi: string;
  nama_lengkap: string;
  departemen: string;
  singkatan: string;
  sesi: string;
  timestamp: string;
}

export interface DashboardData {
  config: EventConfig;
  total_terdaftar: number;
  hadir_valid_sesi_aktif: number;
  hadir_luar_lokasi_sesi_aktif: number;
  persentase_sesi_aktif: number;
  total_hadir_unik_keseluruhan: number;
  rekap_sesi: SessionRecap[];
  rekap_departemen: DepartmentRecap[];
  rekap_departemen_per_sesi: Record<string, DepartmentRecap[]>;
  recent_attendees: RecentAttendee[];
  sparkline: number[];
  server_time: string;
}

export interface Participant {
  id_peserta: string;
  nama_lengkap: string;
  departemen: string;
  nomor_wa: string;
  device_locked: boolean;
}

export interface ParticipantSessionRecord {
  sesi: string;
  status: 'VALID' | 'DI LUAR LOKASI' | 'BELUM HADIR';
  timestamp?: string;
  receipt?: AttendanceReceipt | null;
}

export interface RegionInfo {
  desaKelurahan: string;
  kecamatan: string;
  kabupatenKota: string;
  provinsi: string;
}

export interface GpsState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  distanceMeters: number | null;
  region: RegionInfo | null;
  regionLoading: boolean;
  errorMessage: string | null;
  isSimulated?: boolean;
  updatedAt: string | null;
}

export interface AttendanceReceipt {
  id_presensi: string;
  timestamp: string;
  sesi: string;
  id_peserta: string;
  nama_lengkap: string;
  departemen: string;
  nomor_wa: string;
  jarak_meter: number;
  akurasi_meter: number;
  desa_kelurahan: string;
  kecamatan: string;
  kabupaten_kota: string;
  provinsi: string;
  status: 'VALID' | 'DI LUAR LOKASI';
}

export interface CheckParticipantResponse {
  ok: boolean;
  code?: string;
  error?: string;
  peserta?: Participant;
  sudah_presensi?: boolean;
  bukti_presensi?: AttendanceReceipt | null;
  riwayat_peserta?: ParticipantSessionRecord[];
}

export interface SubmitPresensiPayload {
  wa: string;
  nama_lengkap?: string;
  departemen?: string;
  device_id: string;
  sesi: string;
  latitude: number;
  longitude: number;
  akurasi_meter: number;
  jarak_meter: number;
  desa_kelurahan: string;
  kecamatan: string;
  kabupaten_kota: string;
  provinsi: string;
}

export interface SubmitPresensiResponse {
  ok: boolean;
  duplicate?: boolean;
  code?: string;
  error?: string;
  message?: string;
  peserta?: Participant;
  bukti_presensi?: AttendanceReceipt;
  riwayat_peserta?: ParticipantSessionRecord[];
  dashboard?: DashboardData;
}

export interface AdminActionResponse {
  ok: boolean;
  message?: string;
  error?: string;
  logo_url?: string;
  og_image_url?: string;
  layar_barcode_url?: string;
  dashboard?: DashboardData;
}

export interface AdminRecordsResponse {
  ok: boolean;
  error?: string;
  records?: AttendanceReceipt[];
}
