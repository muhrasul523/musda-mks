import { RegionInfo } from '../types/presensi';

/**
 * Menghitung jarak presisi (meter) antara 2 koordinat menggunakan rumus Haversine.
 */
export function calculateHaversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000; // Radius bumi dalam meter
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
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

/**
 * Reverse geocoding menggunakan API gratis BigDataCloud bahasa Indonesia.
 */
export async function reverseGeocodeIndonesia(
  latitude: number,
  longitude: number
): Promise<RegionInfo> {
  const fallback: RegionInfo = {
    desaKelurahan: 'Terdeteksi via GPS',
    kecamatan: '-',
    kabupatenKota: '-',
    provinsi: 'Indonesia',
  };

  try {
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
      latitude
    )}&longitude=${encodeURIComponent(longitude)}&localityLanguage=id`;
    const response = await fetch(url);
    if (!response.ok) {
      return fallback;
    }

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

    const provinsi =
      data?.principalSubdivision ||
      findByLevels([4]) ||
      'Indonesia';

    const kabupatenKota =
      findByLevels([5, 6]) ||
      data?.city ||
      '-';

    const kecamatan =
      findByLevels([7, 6]) ||
      (data?.locality && data.locality !== data?.city ? data.locality : '') ||
      '-';

    const desaKelurahan =
      findByLevels([8, 9, 10]) ||
      data?.locality ||
      data?.city ||
      'Area Kegiatan';

    return {
      desaKelurahan: desaKelurahan || '-',
      kecamatan: kecamatan === kabupatenKota ? findByLevels([7, 8]) || kecamatan : kecamatan,
      kabupatenKota: kabupatenKota || '-',
      provinsi: provinsi || '-',
    };
  } catch {
    return fallback;
  }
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
