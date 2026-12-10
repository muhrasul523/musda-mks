import React from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  MapPin,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { AttendanceReceipt, EventConfig } from '../types/presensi';
import { EVENT_META } from '../services/presensiApi';
import { formatDateTimeId, formatDistanceId } from '../utils/geo';
import { BrandLogo } from './BrandLogo';

interface AttendanceReceiptCardProps {
  receipt: AttendanceReceipt;
  config: EventConfig;
  isDuplicateMessage?: boolean;
}

export const AttendanceReceiptCard: React.FC<AttendanceReceiptCardProps> = ({
  receipt,
  config,
  isDuplicateMessage = false,
}) => {
  const isValid = receipt.status === 'VALID';

  return (
    <section
      aria-label="Bukti Kehadiran Peserta"
      className="bento-card-elevated rounded-2xl overflow-hidden"
    >
      {/* Status Banner */}
      <div
        className={`px-5 py-4 flex items-center justify-between gap-3 border-b ${
          isValid
            ? 'bg-emerald-50 border-emerald-200'
            : 'bg-amber-50 border-amber-200'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl shrink-0 flex items-center justify-center ${
              isValid
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-amber-100 text-amber-700'
            }`}
          >
            {isValid ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : (
              <AlertTriangle className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#506F7A]">Bukti Kehadiran</p>
            <h3 className="text-base font-extrabold text-[#0F2C35] truncate">
              {isValid ? 'Kehadiran Tercatat Sah' : 'Tercatat Di Luar Area Acara'}
            </h3>
          </div>
        </div>

        <span
          className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold tracking-wide whitespace-nowrap border ${
            isValid
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-amber-500 text-white border-amber-500'
          }`}
        >
          {isValid ? 'HADIR SAH' : 'DI LUAR LOKASI'}
        </span>
      </div>

      {/* Body */}
      <div className="p-5 space-y-5">
        {isDuplicateMessage ? (
          <p className="text-xs text-[#0E6474] bg-[#EDF8FA] border border-[#C6E4EB] rounded-xl px-3.5 py-2.5 leading-relaxed font-medium">
            Kehadiran Anda pada sesi ini sudah tercatat sebelumnya. Berikut bukti kehadiran Anda.
          </p>
        ) : null}

        {/* Event Identity Header */}
        <div className="flex items-center gap-3.5 pb-4 border-b border-[#E3EFF3]">
          <BrandLogo logoUrl={config.logo_url} alt={config.nama_kegiatan} size="md" />
          <div className="min-w-0">
            <p className="text-xs font-extrabold tracking-wide text-[#EA580C] uppercase">
              {EVENT_META.shortTitle}
            </p>
            <p className="text-sm font-bold text-[#0F2C35] leading-snug">
              {config.nama_kegiatan}
            </p>
            <p className="text-xs text-[#567682] mt-0.5">{EVENT_META.venue}</p>
          </div>
        </div>

        {/* Participant & Session Details */}
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="space-y-1">
            <dt className="text-xs font-medium text-[#567682] flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-[#0F7B8E] shrink-0" />
              <span>Nama Peserta</span>
            </dt>
            <dd className="font-bold text-[#0F2C35]">{receipt.nama_lengkap}</dd>
            <dd className="text-xs text-[#567682] tabular-nums">{receipt.nomor_wa}</dd>
          </div>

          <div className="space-y-1">
            <dt className="text-xs font-medium text-[#567682] flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-[#0F7B8E] shrink-0" />
              <span>Departemen</span>
            </dt>
            <dd className="font-bold text-[#0F2C35]">{receipt.departemen}</dd>
          </div>

          <div className="space-y-1">
            <dt className="text-xs font-medium text-[#567682] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
              <span>Sesi / Pleno</span>
            </dt>
            <dd className="font-bold text-[#0E6474]">{receipt.sesi}</dd>
          </div>

          <div className="space-y-1">
            <dt className="text-xs font-medium text-[#567682] flex items-center gap-1.5">
              <CalendarClock className="w-3.5 h-3.5 text-[#0F7B8E] shrink-0" />
              <span>Waktu Hadir</span>
            </dt>
            <dd className="font-bold text-[#0F2C35] tabular-nums">
              {formatDateTimeId(receipt.timestamp)}
            </dd>
          </div>
        </dl>

        {/* Location Breakdown — Jika VALID (di dalam radius), TIDAK menampilkan angka jarak */}
        <div className="pt-4 border-t border-[#E3EFF3] space-y-2.5">
          <div className="text-xs text-[#31515C] bg-[#F5FAFC] border border-[#DCEBF0] rounded-xl p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="flex items-center gap-1.5 text-[#0F7B8E] font-bold">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>{isValid ? 'Di Lokasi Kegiatan' : 'Lokasi Saat Mengisi Daftar Hadir'}</span>
              </span>
              {!isValid ? (
                <span className="font-bold text-amber-700 tabular-nums">
                  Jarak: {formatDistanceId(receipt.jarak_meter)}
                </span>
              ) : null}
            </div>
            <p className="text-[#0F2C35] leading-relaxed">
              Kel./Desa <span className="font-semibold">{receipt.desa_kelurahan}</span>, Kec.{' '}
              <span className="font-semibold">{receipt.kecamatan}</span>,{' '}
              <span className="font-semibold">{receipt.kabupaten_kota}</span>,{' '}
              <span className="font-semibold">{receipt.provinsi}</span>
            </p>
          </div>

          {!isValid ? (
            <p className="text-xs text-amber-800 leading-relaxed">
              Catatan: Karena pengisian dilakukan di luar area kegiatan, kehadiran tercatat namun belum terhitung sebagai hadir sah.
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
};
