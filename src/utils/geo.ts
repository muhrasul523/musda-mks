import { RegionInfo } from '../types/presensi';

/**
 * Menormalkan koordinat (Latitude / Longitude) agar kebal terhadap kerusakan format
 * Google Sheets Locale Indonesia yang kadang membaca titik desimal sebagai pemisah ribuan
 * (contoh: -5.156836 menjadi -5156836 atau 119.448944 menjadi 119448944).
 */
export function normalizeCoordinate(
  raw: unknown,
  type: 'lat' | 'lng',
  fallback: number
): number {
  const maxAbs = type === 'lat' ? 90 : 180;
  let num: number;

  if (typeof raw === 'number') {
    num = raw;
  } else {
    const str = String(raw ?? '').trim().replace(/^'+/, '');
    if (!str) return fallback;
    // Jika memakai koma desimal (mis. "-5,156836") tanpa titik, ubah koma jadi titik
    const normalizedStr =
      str.includes(',') && !str.includes('.') ? str.replace(',', '.') : str;
    num = Number(normalizedStr);
  }

  if (!Number.isFinite(num)) return fallback;
  if (Math.abs(num) <= maxAbs) return num;

  // Perbaiki nilai yang terlanjur kehilangan titik desimal akibat pemisah ribuan (3/6/9 digit)
  const inIndonesiaBounds = (candidate: number) =>
    type === 'lat'
      ? candidate >= -12 && candidate <= 7
      : candidate >= 94 && candidate <= 142;

  const exponents = [6, 3, 9, 5, 4, 7, 8, 2, 1];
  for (const exp of exponents) {
    const candidate = num / Math.pow(10, exp);
    if (inIndonesiaBounds(candidate)) {
      return candidate;
    }
  }
  for (const exp of exponents) {
    const candidate = num / Math.pow(10, exp);
    if (Math.abs(candidate) <= maxAbs) {
      return candidate;
    }
  }

  return fallback;
}

/**
 * Menghitung jarak presisi (meter) antara 2 koordinat menggunakan rumus Haversine.
 */
export function calculateHaversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const safeLat1 = normalizeCoordinate(lat1, 'lat', lat1);
  const safeLng1 = normalizeCoordinate(lng1, 'lng', lng1);
  const safeLat2 = normalizeCoordinate(lat2, 'lat', lat2);
  const safeLng2 = normalizeCoordinate(lng2, 'lng', lng2);

  const R = 6371000; // Radius bumi dalam meter
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(safeLat2 - safeLat1);
  const dLng = toRad(safeLng2 - safeLng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(safeLat1)) *
      Math.cos(toRad(safeLat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Format jarak otomatis (standar Indonesia):
 * - < 1000 meter  -> "450 m"
 * - >= 1000 meter -> "7,45 km (7.450 m)"
 */
export function formatDistanceId(meters: number): string {
  const rounded = Math.max(0, Math.round(meters));
  if (rounded < 1000) {
    return `${rounded.toLocaleString('id-ID')} m`;
  }
  const kmFormatted = new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rounded / 1000);
  return `${kmFormatted} km (${rounded.toLocaleString('id-ID')} m)`;
}

function pickDistinct(candidates: Array<string | undefined | null>, exclude: string[]): string {
  const excludedNorm = exclude
    .map((v) => v.trim().toLowerCase())
    .filter((v) => v.length > 0 && v !== '-');
  for (const raw of candidates) {
    const val = (raw || '').trim();
    if (!val || val === '-') continue;
    const norm = val.toLowerCase();
    if (!excludedNorm.includes(norm)) {
      return val;
    }
  }
  return '';
}

/**
 * Reverse geocoding presisi tinggi wilayah Indonesia:
 * 1. Primary: OpenStreetMap Nominatim (zoom=18, addressdetails=1, bahasa Indonesia)
 *    - Kota (mis. Makassar): suburb -> Desa/Kelurahan, city_district -> Kecamatan, city -> Kab/Kota, state -> Provinsi
 *    - Kabupaten (mis. Gowa): village -> Desa/Kelurahan, district -> Kecamatan, county/regency -> Kab/Kota, state -> Provinsi
 * 2. Fallback / Cross-fill: BigDataCloud bahasa Indonesia jika ada level wilayah yang belum lengkap.
 */
export async function reverseGeocodeIndonesia(
  latitude: number,
  longitude: number
): Promise<RegionInfo> {
  let desaKelurahan = '';
  let kecamatan = '';
  let kabupatenKota = '';
  let provinsi = '';

  // 1. Sumber Utama: OpenStreetMap Nominatim (akurat hingga tingkat Kelurahan/Desa & Kecamatan di Indonesia)
  try {
    const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      latitude
    )}&lon=${encodeURIComponent(longitude)}&zoom=18&addressdetails=1&accept-language=id`;
    const nomRes = await fetch(nomUrl, {
      headers: { Accept: 'application/json' },
    });

    if (nomRes.ok) {
      const nomData = await nomRes.json();
      const addr = (nomData && nomData.address) || {};

      provinsi = pickDistinct([addr.state, addr.region], []);

      const rawCounty = typeof addr.county === 'string' ? addr.county.trim() : '';
      const countyIsKecamatan = /^kecamatan\b/i.test(rawCounty);

      kabupatenKota = pickDistinct(
        [
          addr.city,
          addr.regency,
          countyIsKecamatan ? undefined : addr.county,
          addr.state_district,
        ],
        [provinsi]
      );

      kecamatan = pickDistinct(
        [
          addr.city_district,
          addr.district,
          addr.subdistrict,
          addr.municipality,
          addr.town,
          countyIsKecamatan ? rawCounty : undefined,
        ],
        [provinsi, kabupatenKota]
      );

      desaKelurahan = pickDistinct(
        [
          addr.village,
          addr.suburb,
          addr.quarter,
          addr.neighbourhood,
          addr.hamlet,
          addr.residential,
        ],
        [provinsi, kabupatenKota, kecamatan]
      );
    }
  } catch {
    // Lanjut ke sumber cadangan BigDataCloud
  }

  // 2. Sumber Cadangan / Pelengkap: BigDataCloud (hanya mengisi bagian yang masih kosong)
  if (!desaKelurahan || !kecamatan || !kabupatenKota || !provinsi) {
    try {
      const bdcUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
        latitude
      )}&longitude=${encodeURIComponent(longitude)}&localityLanguage=id`;
      const response = await fetch(bdcUrl);
      if (response.ok) {
        const data = await response.json();
        const adminList: Array<{ name?: string; adminLevel?: number; order?: number }> =
          Array.isArray(data?.localityInfo?.administrative)
            ? data.localityInfo.administrative
            : [];

        const findByLevels = (levels: number[]): string => {
          for (const lvl of levels) {
            const match = adminList.find((item) => item.adminLevel === lvl && item.name);
            if (match?.name) return match.name;
          }
          return '';
        };

        if (!provinsi) {
          provinsi = pickDistinct([data?.principalSubdivision, findByLevels([4])], []);
        }

        if (!kabupatenKota) {
          kabupatenKota = pickDistinct([findByLevels([5, 6]), data?.city], [provinsi]);
        }

        if (!kecamatan) {
          kecamatan = pickDistinct(
            [findByLevels([7, 6]), data?.locality],
            [provinsi, kabupatenKota, desaKelurahan]
          );
        }

        if (!desaKelurahan) {
          desaKelurahan = pickDistinct(
            [findByLevels([8, 9, 10]), data?.locality],
            [provinsi, kabupatenKota, kecamatan]
          );
        }
      }
    } catch {
      // Gunakan hasil yang sudah diperoleh
    }
  }

  return {
    desaKelurahan: desaKelurahan || '-',
    kecamatan: kecamatan || '-',
    kabupatenKota: kabupatenKota || '-',
    provinsi: provinsi || 'Indonesia',
  };
}

export function normalizeWhatsApp(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function formatWhatsAppDisplay(input: string): string {
  return normalizeWhatsApp(input);
}

export interface CountdownParts {
  hours: string;
  minutes: string;
  seconds: string;
  formatted: string;
  totalSeconds: number;
  isExpired: boolean;
  isCritical: boolean;
  isWarning: boolean;
}

export function computeCountdown(endIso: string, nowMs: number = Date.now()): CountdownParts {
  const targetMs = new Date(endIso).getTime();
  const diffMs = Math.max(0, (Number.isNaN(targetMs) ? nowMs : targetMs) - nowMs);
  const totalSeconds = Math.floor(diffMs / 1000);

  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  const hours = pad(h);
  const minutes = pad(m);
  const seconds = pad(s);

  return {
    hours,
    minutes,
    seconds,
    formatted: `${hours} : ${minutes} : ${seconds}`,
    totalSeconds,
    isExpired: totalSeconds <= 0,
    isCritical: totalSeconds <= 180, // <= 3 menit atau habis
    isWarning: totalSeconds > 180 && totalSeconds <= 600, // <= 10 menit
  };
}

export function formatDateTimeId(isoString: string): string {
  try {
    const date = new Date(isoString);
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(date);
  } catch {
    return isoString;
  }
}
