import { AttendanceReceipt, Participant } from '../types/presensi';

const DEVICE_ID_KEY = 'presensi_device_id';
const PARTICIPANT_KEY = 'presensi_peserta_terkunci';
const RECEIPTS_MAP_KEY = 'presensi_bukti_sesi_map';

/**
 * Menghasilkan path aset statis dari folder public/ yang aman dipakai
 * baik di root `/`, subpath `/admin`, maupun GitHub Pages `/nama-repo/`.
 */
export function resolvePublicAsset(relativePath: string): string {
  if (!relativePath) return '';
  if (
    /^https?:\/\//i.test(relativePath) ||
    relativePath.startsWith('data:') ||
    relativePath.startsWith('blob:')
  ) {
    return relativePath;
  }
  const cleanRel = relativePath.replace(/^\.?\//, '');
  if (typeof window === 'undefined') {
    return `./${cleanRel}`;
  }
  const pathname = window.location.pathname;
  const basePath = pathname.replace(/\/(admin|layar)\/?$/i, '/');
  const normalizedBase = basePath.endsWith('/') ? basePath : `${basePath}/`;
  return `${normalizedBase}${cleanRel}`;
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.trim().length > 8) {
      return existing;
    }
    const created = `DEV-${generateUuid()}`;
    localStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return `DEV-${generateUuid()}`;
  }
}

export function getSavedParticipant(): Participant | null {
  try {
    const raw = localStorage.getItem(PARTICIPANT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Participant;
    if (parsed && parsed.nomor_wa && parsed.nama_lengkap) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveParticipantLocal(participant: Participant): void {
  try {
    localStorage.setItem(PARTICIPANT_KEY, JSON.stringify(participant));
  } catch {
    // Abaikan jika penyimpanan penuh
  }
}

export function getAllSavedReceipts(): Record<string, AttendanceReceipt> {
  try {
    const raw = localStorage.getItem(RECEIPTS_MAP_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, AttendanceReceipt>;
  } catch {
    return {};
  }
}

export function getSavedReceiptForSession(sessionName: string): AttendanceReceipt | null {
  const all = getAllSavedReceipts();
  return all[sessionName] || null;
}

export function saveReceiptLocal(receipt: AttendanceReceipt): void {
  try {
    const parsed = getAllSavedReceipts();
    parsed[receipt.sesi] = receipt;
    localStorage.setItem(RECEIPTS_MAP_KEY, JSON.stringify(parsed));
  } catch {
    // Abaikan jika penyimpanan penuh
  }
}

export function replaceAllSavedReceipts(receipts: AttendanceReceipt[]): void {
  try {
    const nextMap: Record<string, AttendanceReceipt> = {};
    receipts.forEach((rec) => {
      if (rec && rec.sesi) {
        nextMap[rec.sesi] = rec;
      }
    });
    localStorage.setItem(RECEIPTS_MAP_KEY, JSON.stringify(nextMap));
  } catch {
    // Abaikan jika penyimpanan penuh
  }
}

export function clearLocalParticipantCache(): void {
  try {
    localStorage.removeItem(PARTICIPANT_KEY);
    localStorage.removeItem(RECEIPTS_MAP_KEY);
  } catch {
    // Abaikan jika gagal hapus
  }
}

/**
 * Memperbarui favicon browser secara dinamis saat admin mengubah Logo Kegiatan.
 */
export function updateDocumentFavicon(logoUrl: string): void {
  if (typeof document === 'undefined') return;
  const href = resolvePublicAsset(
    logoUrl && logoUrl.trim().length > 0
      ? logoUrl.trim()
      : 'assets/aistudio/logo_wi_2155ce6a.png'
  );
  let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.href = href;
}

/**
 * Mengompres gambar lokal ke Data URL tanpa memotong rasio ukuran aslinya.
 */
export function compressImageFileToDataUrl(file: File, maxDim = 640): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const mime =
          file.type === 'image/png' || file.type === 'image/webp' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(mime, 0.86));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
