/**
 * ============================================================================
 * BACKEND GOOGLE APPS SCRIPT — DAFTAR HADIR MUSYAWARAH DAERAH V
 * DPD WAHDAH ISLAMIYAH MAKASSAR
 * ============================================================================
 * Fitur Backend:
 * - Penyimpanan file unggahan (Logo, Preview WA, Barcode) ke Google Drive Folder:
 *   https://drive.google.com/drive/folders/1FlawL2oq3i78WI99nOIhSfT6JHhopuPH
 * - Format Nomor WA akhir konsisten 628... (tanpa spasi, +, atau tanda hubung)
 * - Nama lengkap otomatis HURUF BESAR (UPPERCASE)
 * - Multi-sesi aktif bersamaan (toggle aktif/nonaktif per sesi dari /admin)
 * - Pengaturan titik koordinat lokasi (Latitude, Longitude) & radius dari /admin
 * - Daftar pendaftar terbaru (recent_attendees) untuk spotlight realtime di /layar
 * - Registrasi otomatis peserta baru + kunci perangkat 1 HP = 1 Nomor WA
 * - Manajemen daftar departemen (Nama & Singkatan) dari halaman /admin
 * ============================================================================
 */

var CONFIG_APP = {
  // Kosongkan jika script terikat langsung pada Google Spreadsheet
  SPREADSHEET_ID: "",
  // Folder Google Drive tujuan penyimpanan semua file yang diunggah
  DRIVE_FOLDER_ID: "1FlawL2oq3i78WI99nOIhSfT6JHhopuPH",
  DEFAULT_ADMIN_PIN: "2026",
  SHEET_CONFIG: "Config",
  SHEET_DEPARTEMEN: "Departemen",
  SHEET_PESERTA: "Peserta",
  SHEET_PRESENSI: "Presensi"
};

var DEFAULT_RUNDOWN_SESI = [
  {
    nama: "Registrasi Peserta",
    waktu: "07.00 - 08.30",
    durasi_menit: 90,
    aktif: true
  },
  {
    nama: "Sidang Pleno I • Pembahasan Tata Tertib (Tatib) dan Matriks Manual Acara Musda",
    waktu: "11.30 - 12.00",
    durasi_menit: 30,
    aktif: false
  },
  {
    nama: "Sidang Pleno II • Pembacaan dan Pembahasan LPJ Ketua DPD",
    waktu: "13.30 - 14.30",
    durasi_menit: 60,
    aktif: false
  },
  {
    nama: "Sidang Pleno III • Pembahasan Rekomendasi Organisasi",
    waktu: "14.30 - 15.15",
    durasi_menit: 45,
    aktif: false
  },
  {
    nama: "Sidang Pleno IV • Pembahasan Kriteria dan Mekanisme Pemilihan Ketua DPD",
    waktu: "16.00 - 16.30",
    durasi_menit: 30,
    aktif: false
  },
  {
    nama: "Sidang Pleno V • Pemilihan Ketua DPD dan Sekaligus Penetapannya",
    waktu: "16.30 - 17.00",
    durasi_menit: 30,
    aktif: false
  },
  {
    nama: "Sidang Pleno VI • Serah Terima Amanah Ketua DPD dan Pidato Singkat",
    waktu: "17.00 - 18.00",
    durasi_menit: 60,
    aktif: false
  }
];

var DEFAULT_DEPARTEMEN = [
  { nama: "Departemen Dakwah & Kaderisasi", singkatan: "DAKWAH" },
  { nama: "Departemen Pendidikan & Tarbiyah", singkatan: "TARBIYAH" },
  { nama: "Departemen Sosial & Kesehatan", singkatan: "SOSKES" },
  { nama: "Departemen Ekonomi & Keuangan", singkatan: "EKONOMI" },
  { nama: "Departemen Humas & Infokom", singkatan: "INFOKOM" },
  { nama: "Kesekretariatan & Panitia Musda V", singkatan: "SEKRET" }
];

/**
 * Inisialisasi / sinkronisasi otomatis seluruh sheet & kolom konfigurasi.
 * Jalankan fungsi ini satu kali dari editor Apps Script.
 */
function setupDatabase() {
  var ss = getSpreadsheet_();

  // 1. Sheet Config
  var configSheet = ss.getSheetByName(CONFIG_APP.SHEET_CONFIG);
  if (!configSheet) {
    configSheet = ss.insertSheet(CONFIG_APP.SHEET_CONFIG);
  }
  var defaultEnd = new Date(new Date().getTime() + 90 * 60 * 1000).toISOString();
  var daftarSesiStr = DEFAULT_RUNDOWN_SESI.map(function (s) { return s.nama; }).join("|");

  if (configSheet.getLastRow() === 0) {
    var configRows = [
      ["Key", "Value"],
      ["nama_kegiatan", "Musyawarah Daerah V • DPD Wahdah Islamiyah Makassar"],
      ["logo_url", "./assets/aistudio/logo_wi_2155ce6a.png"],
      ["og_image_url", "./assets/aistudio/image_0c4d7685.png"],
      ["sesi_aktif", DEFAULT_RUNDOWN_SESI[0].nama],
      ["sesi_berakhir_iso", defaultEnd],
      ["target_lat", "'-5.15836"],
      ["target_lng", "'119.44684"],
      ["radius_meter", "150"],
      ["admin_pin", CONFIG_APP.DEFAULT_ADMIN_PIN],
      ["daftar_sesi", daftarSesiStr],
      ["daftar_sesi_json", JSON.stringify(DEFAULT_RUNDOWN_SESI)],
      ["daftar_departemen_json", "[]"],
      ["layar_sesi", DEFAULT_RUNDOWN_SESI[0].nama],
      ["layar_link_text", "musda-dpd-mks.wadahdigital.my.id"],
      ["layar_barcode_url", ""]
    ];
    configSheet.getRange(1, 1, configRows.length, 2).setValues(configRows);
    configSheet.setFrozenRows(1);
  } else {
    ensureConfigKey_("daftar_sesi_json", JSON.stringify(DEFAULT_RUNDOWN_SESI));
    ensureConfigKey_("daftar_departemen_json", "[]");
    ensureConfigKey_("layar_sesi", DEFAULT_RUNDOWN_SESI[0].nama);
    ensureConfigKey_("layar_link_text", "musda-dpd-mks.wadahdigital.my.id");
    // Perbaiki otomatis jika target_lat / target_lng di Config sebelumnya kehilangan titik desimal akibat locale Indonesia
    var repairedCfg = readConfigMap_();
    setConfigValue_("target_lat", "'" + String(repairedCfg.target_lat));
    setConfigValue_("target_lng", "'" + String(repairedCfg.target_lng));
    ensureConfigKey_("layar_barcode_url", "");
  }

  // 2. Sheet Departemen (Sumber Tunggal Daftar Departemen)
  var deptSheet = ss.getSheetByName(CONFIG_APP.SHEET_DEPARTEMEN);
  if (!deptSheet) {
    deptSheet = ss.insertSheet(CONFIG_APP.SHEET_DEPARTEMEN);
  }
  if (deptSheet.getLastRow() === 0) {
    deptSheet.getRange(1, 1, 1, 2).setValues([["Nama_Departemen", "Singkatan"]]);
    deptSheet.setFrozenRows(1);

    // Migrasi otomatis jika sebelumnya admin sudah menyimpan daftar_departemen_json di sheet Config
    var cfgData = readSheetAsObjects_(configSheet);
    for (var ci = 0; ci < cfgData.rows.length; ci++) {
      if (String(cfgData.rows[ci]["Key"] || "").trim() === "daftar_departemen_json") {
        try {
          var prevDept = JSON.parse(String(cfgData.rows[ci]["Value"] || "[]"));
          if (Array.isArray(prevDept) && prevDept.length > 0) {
            writeDepartmentsToSheet_(prevDept);
          }
        } catch (migErr) {
          // Biarkan kosong jika JSON tidak valid
        }
        break;
      }
    }
  }

  // 3. Sheet Peserta
  var pesertaSheet = ss.getSheetByName(CONFIG_APP.SHEET_PESERTA);
  if (!pesertaSheet) {
    pesertaSheet = ss.insertSheet(CONFIG_APP.SHEET_PESERTA);
  }
  if (pesertaSheet.getLastRow() === 0) {
    var pesertaHeaders = [
      ["ID_Peserta", "Nama_Lengkap", "Departemen", "Nomor_WA", "Device_ID", "Waktu_Bind"]
    ];
    pesertaSheet.getRange(1, 1, pesertaHeaders.length, 6).setValues(pesertaHeaders);
    pesertaSheet.setFrozenRows(1);
  }

  // 3. Sheet Presensi
  var presensiSheet = ss.getSheetByName(CONFIG_APP.SHEET_PRESENSI);
  if (!presensiSheet) {
    presensiSheet = ss.insertSheet(CONFIG_APP.SHEET_PRESENSI);
  }
  if (presensiSheet.getLastRow() === 0) {
    var presensiHeaders = [[
      "Timestamp",
      "ID_Presensi",
      "Sesi",
      "ID_Peserta",
      "Nama_Lengkap",
      "Departemen",
      "Nomor_WA",
      "Device_ID",
      "Latitude",
      "Longitude",
      "Akurasi_Meter",
      "Jarak_Meter",
      "Desa_Kelurahan",
      "Kecamatan",
      "Kabupaten_Kota",
      "Provinsi",
      "Status_Kehadiran"
    ]];
    presensiSheet.getRange(1, 1, 1, presensiHeaders[0].length).setValues(presensiHeaders);
    presensiSheet.setFrozenRows(1);
  }

  return "Sheet Musda V berhasil disiapkan.";
}

/**
 * Handler HTTP GET
 */
function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    var action = String(params.action || "dashboard").trim().toLowerCase();

    if (action === "dashboard") {
      return jsonResponse_({
        ok: true,
        data: buildDashboardPayload_()
      });
    }

    if (action === "cek_peserta") {
      var wa = String(params.wa || "").trim();
      var deviceId = String(params.device_id || "").trim();
      var sesi = String(params.sesi || "").trim();
      return jsonResponse_(handleCekPeserta_(wa, deviceId, sesi));
    }

    if (action === "admin_rekap") {
      var pin = String(params.pin || "").trim();
      var filterSesi = String(params.sesi || "").trim();
      return jsonResponse_(handleAdminRekap_(pin, filterSesi));
    }

    return jsonResponse_({
      ok: false,
      error: "Permintaan tidak dikenali."
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: "Kendala memproses permintaan: " + err.message
    });
  }
}

/**
 * Handler HTTP POST (menerima JSON via text/plain;charset=utf-8 agar bebas CORS)
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  var lockAcquired = false;

  try {
    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";
    var body = JSON.parse(rawBody);
    var action = String(body.action || "").trim().toLowerCase();

    lock.waitLock(15000);
    lockAcquired = true;

    if (action === "submit_presensi") {
      return jsonResponse_(handleSubmitPresensi_(body));
    }

    if (action === "admin_reset_device") {
      return jsonResponse_(handleAdminResetDevice_(body));
    }

    if (action === "admin_set_sesi") {
      return jsonResponse_(handleAdminSetSesi_(body));
    }

    if (action === "admin_save_sessions") {
      return jsonResponse_(handleAdminSaveSessions_(body));
    }

    if (action === "admin_save_location") {
      return jsonResponse_(handleAdminSaveLocation_(body));
    }

    if (action === "admin_save_departments") {
      return jsonResponse_(handleAdminSaveDepartments_(body));
    }

    if (action === "admin_save_layar") {
      return jsonResponse_(handleAdminSaveLayar_(body));
    }

    if (action === "admin_save_branding") {
      return jsonResponse_(handleAdminSaveBranding_(body));
    }

    return jsonResponse_({
      ok: false,
      error: "Aksi tidak dikenali."
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: "Kendala menyimpan data: " + err.message
    });
  } finally {
    if (lockAcquired) {
      lock.releaseLock();
    }
  }
}

/* ============================================================================
 * LOGIKA INTI ENDPOINT
 * ============================================================================ */

function handleCekPeserta_(waRaw, deviceId, requestedSesi) {
  var waNorm = normalizeWa_(waRaw);
  if (!waNorm || waNorm.length < 10) {
    return {
      ok: false,
      error: "Nomor WhatsApp belum lengkap. Masukkan nomor WhatsApp aktif Anda."
    };
  }

  var ss = getSpreadsheet_();
  var pesertaSheet = ss.getSheetByName(CONFIG_APP.SHEET_PESERTA);
  if (!pesertaSheet) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Nomor WhatsApp belum tercatat. Silakan lengkapi Nama Lengkap dan Departemen Anda."
    };
  }

  var pesertaData = readSheetAsObjects_(pesertaSheet);
  var found = null;
  for (var i = 0; i < pesertaData.rows.length; i++) {
    if (normalizeWa_(pesertaData.rows[i]["Nomor_WA"]) === waNorm) {
      found = pesertaData.rows[i];
      break;
    }
  }

  if (!found) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Nomor WhatsApp belum tercatat. Silakan lengkapi Nama Lengkap dan Departemen Anda."
    };
  }

  var existingDevice = String(found["Device_ID"] || "").trim();
  if (existingDevice && deviceId && existingDevice !== deviceId) {
    return {
      ok: false,
      code: "DEVICE_MISMATCH",
      error: "Nomor WhatsApp ini sudah digunakan di HP lain. Silakan hubungi panitia jika Anda berganti HP."
    };
  }

  var cfg = readConfigMap_();
  var targetSesi = requestedSesi || cfg.sesi_aktif;
  var existingReceipt = findExistingReceipt_(waNorm, targetSesi);
  var riwayat = buildParticipantHistory_(waNorm, cfg.daftar_sesi);

  return {
    ok: true,
    peserta: {
      id_peserta: String(found["ID_Peserta"] || ""),
      nama_lengkap: String(found["Nama_Lengkap"] || "").toUpperCase(),
      departemen: String(found["Departemen"] || ""),
      nomor_wa: formatDisplayWa_(found["Nomor_WA"]),
      device_locked: Boolean(existingDevice)
    },
    sudah_presensi: Boolean(existingReceipt),
    bukti_presensi: existingReceipt,
    riwayat_peserta: riwayat
  };
}

function handleAdminRekap_(pin, filterSesi) {
  var cfg = readConfigMap_();
  if (String(pin || "").trim() !== String(cfg.admin_pin)) {
    return { ok: false, error: "PIN Admin tidak cocok." };
  }

  var ss = getSpreadsheet_();
  var presensiSheet = ss.getSheetByName(CONFIG_APP.SHEET_PRESENSI);
  if (!presensiSheet) {
    return { ok: true, records: [] };
  }

  var rows = readSheetAsObjects_(presensiSheet).rows;
  var records = [];
  for (var i = rows.length - 1; i >= 0; i--) {
    var rec = rows[i];
    var sesiVal = String(rec["Sesi"] || "").trim();
    if (filterSesi && filterSesi !== "ALL" && sesiVal !== filterSesi) {
      continue;
    }
    records.push(rowToReceipt_(rec));
  }

  return {
    ok: true,
    records: records
  };
}

function handleSubmitPresensi_(body) {
  var waNorm = normalizeWa_(body.wa || body.nomor_wa || "");
  var deviceId = String(body.device_id || "").trim();
  var inputNama = String(body.nama_lengkap || "").trim().toUpperCase();
  var inputDept = String(body.departemen || "").trim();

  if (!waNorm || waNorm.length < 10 || !deviceId) {
    return { ok: false, error: "Masukkan Nomor WhatsApp yang valid." };
  }

  var ss = getSpreadsheet_();
  var pesertaSheet = ss.getSheetByName(CONFIG_APP.SHEET_PESERTA);
  var presensiSheet = ss.getSheetByName(CONFIG_APP.SHEET_PRESENSI);
  if (!pesertaSheet || !presensiSheet) {
    return { ok: false, error: "Lembar peserta atau kehadiran belum siap. Jalankan setupDatabase() di Apps Script." };
  }

  var cfg = readConfigMap_();
  var sesiDipilih = String(body.sesi || cfg.sesi_aktif || DEFAULT_RUNDOWN_SESI[0].nama).trim();

  // Pastikan sesi yang dipilih sedang berstatus aktif
  var sesiDef = null;
  for (var s = 0; s < cfg.daftar_sesi_detail.length; s++) {
    if (cfg.daftar_sesi_detail[s].nama === sesiDipilih) {
      sesiDef = cfg.daftar_sesi_detail[s];
      break;
    }
  }
  if (sesiDef && sesiDef.aktif === false) {
    return { ok: false, error: "Sesi '" + sesiDipilih + "' sedang tidak aktif." };
  }

  var pesertaData = readSheetAsObjects_(pesertaSheet);
  var matchedRow = null;
  var matchedRowIndex = -1;
  for (var i = 0; i < pesertaData.rows.length; i++) {
    if (normalizeWa_(pesertaData.rows[i]["Nomor_WA"]) === waNorm) {
      matchedRow = pesertaData.rows[i];
      matchedRowIndex = pesertaData.rows[i]._rowNumber;
      break;
    }
  }

  // Pastikan perangkat ini tidak dipakai peserta lain
  for (var j = 0; j < pesertaData.rows.length; j++) {
    var other = pesertaData.rows[j];
    if (String(other["Device_ID"] || "").trim() === deviceId && normalizeWa_(other["Nomor_WA"]) !== waNorm) {
      return {
        ok: false,
        code: "DEVICE_USED_BY_OTHER",
        error: "HP ini sudah digunakan atas nama " + other["Nama_Lengkap"] + "."
      };
    }
  }

  var now = new Date();
  var nowIso = now.toISOString();
  var finalIdPeserta = "";
  var finalNama = "";
  var finalDept = "";
  var finalDisplayWa = formatDisplayWa_(waNorm);

  if (!matchedRow) {
    if (!inputNama) {
      return { ok: false, error: "Silakan isi Nama Lengkap Anda terlebih dahulu." };
    }
    if (!inputDept) {
      return { ok: false, error: "Silakan pilih Departemen Anda terlebih dahulu." };
    }

    var nextNum = pesertaData.rows.length + 1;
    var padNum = nextNum < 10 ? "00" + nextNum : (nextNum < 100 ? "0" + nextNum : String(nextNum));
    finalIdPeserta = "MUSDA-" + padNum;
    finalNama = inputNama;
    finalDept = inputDept;

    appendRowByHeaders_(pesertaSheet, {
      "ID_Peserta": "'" + finalIdPeserta,
      "Nama_Lengkap": finalNama,
      "Departemen": finalDept,
      "Nomor_WA": "'" + finalDisplayWa,
      "Device_ID": "'" + deviceId,
      "Waktu_Bind": nowIso
    });
  } else {
    var lockedDevice = String(matchedRow["Device_ID"] || "").trim();
    if (lockedDevice && lockedDevice !== deviceId) {
      return {
        ok: false,
        code: "DEVICE_MISMATCH",
        error: "Nomor WA ini sudah digunakan di HP lain. Hubungi panitia jika Anda berganti HP."
      };
    }

    finalIdPeserta = String(matchedRow["ID_Peserta"] || "");
    finalNama = String(matchedRow["Nama_Lengkap"] || inputNama).trim().toUpperCase();
    finalDept = String(matchedRow["Departemen"] || inputDept).trim();
    finalDisplayWa = formatDisplayWa_(matchedRow["Nomor_WA"]);

    var headerMap = pesertaData.headerMap;
    if (!lockedDevice && matchedRowIndex > 1) {
      if (headerMap["Device_ID"]) {
        pesertaSheet.getRange(matchedRowIndex, headerMap["Device_ID"]).setValue("'" + deviceId);
      }
      if (headerMap["Waktu_Bind"]) {
        pesertaSheet.getRange(matchedRowIndex, headerMap["Waktu_Bind"]).setValue(nowIso);
      }
    }
    if (!matchedRow["Nama_Lengkap"] && inputNama && headerMap["Nama_Lengkap"] && matchedRowIndex > 1) {
      pesertaSheet.getRange(matchedRowIndex, headerMap["Nama_Lengkap"]).setValue(inputNama);
    }
    if (!matchedRow["Departemen"] && inputDept && headerMap["Departemen"] && matchedRowIndex > 1) {
      pesertaSheet.getRange(matchedRowIndex, headerMap["Departemen"]).setValue(inputDept);
    }
  }

  var existingReceipt = findExistingReceipt_(waNorm, sesiDipilih);
  if (existingReceipt) {
    return {
      ok: true,
      duplicate: true,
      message: "Kehadiran Anda pada sesi " + sesiDipilih + " sudah tercatat.",
      peserta: {
        id_peserta: finalIdPeserta,
        nama_lengkap: finalNama,
        departemen: finalDept,
        nomor_wa: finalDisplayWa,
        device_locked: true
      },
      bukti_presensi: existingReceipt,
      riwayat_peserta: buildParticipantHistory_(waNorm, cfg.daftar_sesi),
      dashboard: buildDashboardPayload_()
    };
  }

  var lat = Number(body.latitude);
  var lng = Number(body.longitude);
  var akurasi = Number(body.akurasi_meter || 0);
  var jarakMeter = (!isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0)
    ? Math.round(haversineMeters_(lat, lng, cfg.target_lat, cfg.target_lng))
    : Math.round(Number(body.jarak_meter || 99999));

  var statusKehadiran = jarakMeter <= cfg.radius_meter ? "VALID" : "DI LUAR LOKASI";
  var idPresensi = "HDR-" + Utilities.formatDate(now, Session.getScriptTimeZone(), "yyyyMMdd-HHmmss") + "-" + Math.floor(100 + Math.random() * 900);

  var recordMap = {
    "Timestamp": nowIso,
    "ID_Presensi": "'" + idPresensi,
    "Sesi": sesiDipilih,
    "ID_Peserta": "'" + finalIdPeserta,
    "Nama_Lengkap": finalNama,
    "Departemen": finalDept,
    "Nomor_WA": "'" + finalDisplayWa,
    "Device_ID": "'" + deviceId,
    "Latitude": isNaN(lat) ? "" : lat,
    "Longitude": isNaN(lng) ? "" : lng,
    "Akurasi_Meter": isNaN(akurasi) ? "" : Math.round(akurasi),
    "Jarak_Meter": jarakMeter,
    "Desa_Kelurahan": String(body.desa_kelurahan || "-"),
    "Kecamatan": String(body.kecamatan || "-"),
    "Kabupaten_Kota": String(body.kabupaten_kota || "-"),
    "Provinsi": String(body.provinsi || "-"),
    "Status_Kehadiran": statusKehadiran
  };

  appendRowByHeaders_(presensiSheet, recordMap);

  var receipt = {
    id_presensi: idPresensi,
    timestamp: nowIso,
    sesi: sesiDipilih,
    id_peserta: finalIdPeserta,
    nama_lengkap: finalNama,
    departemen: finalDept,
    nomor_wa: finalDisplayWa,
    jarak_meter: jarakMeter,
    akurasi_meter: Math.round(akurasi),
    desa_kelurahan: String(body.desa_kelurahan || "-"),
    kecamatan: String(body.kecamatan || "-"),
    kabupaten_kota: String(body.kabupaten_kota || "-"),
    provinsi: String(body.provinsi || "-"),
    status: statusKehadiran
  };

  return {
    ok: true,
    duplicate: false,
    message: statusKehadiran === "VALID"
      ? "Alhamdulillah, kehadiran Anda tercatat sah."
      : "Catatan masuk, namun lokasi berada di luar area acara.",
    peserta: {
      id_peserta: finalIdPeserta,
      nama_lengkap: finalNama,
      departemen: finalDept,
      nomor_wa: finalDisplayWa,
      device_locked: true
    },
    bukti_presensi: receipt,
    riwayat_peserta: buildParticipantHistory_(waNorm, cfg.daftar_sesi),
    dashboard: buildDashboardPayload_()
  };
}

function handleAdminResetDevice_(body) {
  var cfg = readConfigMap_();
  if (String(body.pin || "").trim() !== String(cfg.admin_pin)) {
    return { ok: false, error: "PIN Admin tidak valid." };
  }

  var waNorm = normalizeWa_(body.wa || "");
  if (!waNorm) {
    return { ok: false, error: "Masukkan Nomor WhatsApp peserta yang akan di-reset." };
  }

  var ss = getSpreadsheet_();
  var pesertaSheet = ss.getSheetByName(CONFIG_APP.SHEET_PESERTA);
  var pesertaData = readSheetAsObjects_(pesertaSheet);

  for (var i = 0; i < pesertaData.rows.length; i++) {
    var row = pesertaData.rows[i];
    if (normalizeWa_(row["Nomor_WA"]) === waNorm) {
      if (pesertaData.headerMap["Device_ID"]) {
        pesertaSheet.getRange(row._rowNumber, pesertaData.headerMap["Device_ID"]).setValue("");
      }
      if (pesertaData.headerMap["Waktu_Bind"]) {
        pesertaSheet.getRange(row._rowNumber, pesertaData.headerMap["Waktu_Bind"]).setValue("");
      }
      return {
        ok: true,
        message: "Kunci HP untuk " + row["Nama_Lengkap"] + " (" + formatDisplayWa_(row["Nomor_WA"]) + ") berhasil di-reset."
      };
    }
  }

  return { ok: false, error: "Nomor WhatsApp tidak ditemukan di sheet Peserta." };
}

function handleAdminSetSesi_(body) {
  var cfg = readConfigMap_();
  if (String(body.pin || "").trim() !== String(cfg.admin_pin)) {
    return { ok: false, error: "PIN Admin tidak valid." };
  }

  var sesiBaru = String(body.sesi || "").trim();
  var durasiMenit = Number(body.durasi_menit || 30);
  if (!sesiBaru) {
    return { ok: false, error: "Nama sesi wajib dipilih." };
  }
  if (isNaN(durasiMenit) || durasiMenit < 1 || durasiMenit > 720) {
    return { ok: false, error: "Durasi presensi harus antara 1 hingga 720 menit." };
  }

  var endTime = new Date(new Date().getTime() + durasiMenit * 60 * 1000).toISOString();
  setConfigValue_("sesi_aktif", sesiBaru);
  setConfigValue_("sesi_berakhir_iso", endTime);

  if (body.radius_meter !== undefined && !isNaN(Number(body.radius_meter)) && Number(body.radius_meter) >= 10) {
    setConfigValue_("radius_meter", String(Math.round(Number(body.radius_meter))));
  }
  if (body.target_lat !== undefined && !isNaN(Number(body.target_lat))) {
    setConfigValue_("target_lat", "'" + String(parseCoordinate_(body.target_lat, "lat", cfg.target_lat)));
  }
  if (body.target_lng !== undefined && !isNaN(Number(body.target_lng))) {
    setConfigValue_("target_lng", "'" + String(parseCoordinate_(body.target_lng, "lng", cfg.target_lng)));
  }

  return {
    ok: true,
    message: "Sesi '" + sesiBaru + "' aktif selama " + durasiMenit + " menit.",
    dashboard: buildDashboardPayload_()
  };
}

function handleAdminSaveSessions_(body) {
  var cfg = readConfigMap_();
  if (String(body.pin || "").trim() !== String(cfg.admin_pin)) {
    return { ok: false, error: "PIN Admin tidak valid." };
  }

  var list = body.sessions;
  if (!Array.isArray(list) || list.length === 0) {
    return { ok: false, error: "Minimal harus ada 1 sesi/pleno." };
  }

  var cleaned = [];
  for (var i = 0; i < list.length; i++) {
    var item = list[i];
    var nama = String(item.nama || "").trim();
    if (!nama) continue;
    var dur = Math.max(1, Math.min(720, Math.round(Number(item.durasi_menit || 30))));
    cleaned.push({
      nama: nama,
      waktu: String(item.waktu || "").trim(),
      durasi_menit: dur,
      aktif: Boolean(item.aktif)
    });
  }

  if (cleaned.length === 0) {
    return { ok: false, error: "Nama sesi tidak boleh kosong semua." };
  }

  var names = cleaned.map(function (s) { return s.nama; });
  setConfigValue_("daftar_sesi", names.join("|"));
  setConfigValue_("daftar_sesi_json", JSON.stringify(cleaned));

  var activeList = cleaned.filter(function (s) { return s.aktif; });
  var primaryActive = activeList.length > 0 ? activeList[0] : cleaned[0];
  setConfigValue_("sesi_aktif", primaryActive.nama);
  setConfigValue_(
    "sesi_berakhir_iso",
    new Date(new Date().getTime() + primaryActive.durasi_menit * 60 * 1000).toISOString()
  );

  if (cfg.layar_sesi && names.indexOf(cfg.layar_sesi) === -1) {
    setConfigValue_("layar_sesi", primaryActive.nama);
  }

  return {
    ok: true,
    message: "Daftar sesi diperbarui (" + activeList.length + " sesi aktif dari " + cleaned.length + " sesi).",
    dashboard: buildDashboardPayload_()
  };
}

function handleAdminSaveLocation_(body) {
  var cfg = readConfigMap_();
  if (String(body.pin || "").trim() !== String(cfg.admin_pin)) {
    return { ok: false, error: "PIN Admin tidak valid." };
  }

  var lat = Number(body.target_lat);
  var lng = Number(body.target_lng);
  var radius = Math.round(Number(body.radius_meter));

  if (isNaN(lat) || lat < -90 || lat > 90) {
    return { ok: false, error: "Nilai Latitude tidak valid (antara -90 hingga 90)." };
  }
  if (isNaN(lng) || lng < -180 || lng > 180) {
    return { ok: false, error: "Nilai Longitude tidak valid (antara -180 hingga 180)." };
  }
  if (isNaN(radius) || radius < 10 || radius > 50000) {
    return { ok: false, error: "Radius lokasi harus antara 10 hingga 50.000 meter." };
  }

  // Simpan dengan awalan apostrof (') agar Google Sheets Locale Indonesia tidak mengubah titik desimal menjadi pemisah ribuan
  setConfigValue_("target_lat", "'" + String(lat));
  setConfigValue_("target_lng", "'" + String(lng));
  setConfigValue_("radius_meter", String(radius));

  return {
    ok: true,
    message: "Titik lokasi kegiatan (" + lat.toFixed(5) + ", " + lng.toFixed(5) + ") & radius " + radius + " m berhasil disimpan.",
    dashboard: buildDashboardPayload_()
  };
}

function handleAdminSaveDepartments_(body) {
  var cfg = readConfigMap_();
  if (String(body.pin || "").trim() !== String(cfg.admin_pin)) {
    return { ok: false, error: "PIN Admin tidak valid." };
  }

  var list = body.departments;
  if (!Array.isArray(list) || list.length === 0) {
    return { ok: false, error: "Minimal harus ada 1 departemen." };
  }

  var cleaned = [];
  for (var i = 0; i < list.length; i++) {
    var item = list[i];
    var nama = String(item.nama || "").trim();
    if (!nama) continue;
    var singkatan = String(item.singkatan || "").trim() || makeDefaultAbbrev_(nama);
    cleaned.push({
      nama: nama,
      singkatan: singkatan.toUpperCase()
    });
  }

  if (cleaned.length === 0) {
    return { ok: false, error: "Nama departemen tidak boleh kosong semua." };
  }

  writeDepartmentsToSheet_(cleaned);
  setConfigValue_("daftar_departemen_json", JSON.stringify(cleaned));

  return {
    ok: true,
    message: "Daftar departemen berhasil disimpan ke sheet Departemen (" + cleaned.length + " departemen).",
    dashboard: buildDashboardPayload_()
  };
}

function handleAdminSaveLayar_(body) {
  var cfg = readConfigMap_();
  if (String(body.pin || "").trim() !== String(cfg.admin_pin)) {
    return { ok: false, error: "PIN Admin tidak valid." };
  }

  var layarSesi = String(body.layar_sesi || cfg.sesi_aktif).trim();
  var layarLink = String(body.layar_link_text || "").trim();
  var finalBarcodeUrl = saveOptionalDriveAsset_(body.layar_barcode_base64, body.layar_barcode_url, "barcode_layar");

  setConfigValue_("layar_sesi", layarSesi);
  setConfigValue_("layar_link_text", layarLink);
  if (body.layar_barcode_url !== undefined || body.layar_barcode_base64 !== undefined) {
    setConfigValue_("layar_barcode_url", finalBarcodeUrl);
  }

  return {
    ok: true,
    message: "Pengaturan tampilan /layar berhasil disimpan.",
    layar_barcode_url: finalBarcodeUrl,
    dashboard: buildDashboardPayload_()
  };
}

function handleAdminSaveBranding_(body) {
  var cfg = readConfigMap_();
  if (String(body.pin || "").trim() !== String(cfg.admin_pin)) {
    return { ok: false, error: "PIN Admin tidak valid." };
  }

  var namaKegiatan = String(body.nama_kegiatan || "").trim();
  if (!namaKegiatan) {
    return { ok: false, error: "Nama kegiatan tidak boleh kosong." };
  }

  var finalLogoUrl = saveOptionalDriveAsset_(body.logo_base64, body.logo_url, "logo_kegiatan");
  var finalOgUrl = saveOptionalDriveAsset_(body.og_image_base64, body.og_image_url, "preview_wa");

  setConfigValue_("nama_kegiatan", namaKegiatan);
  if (body.logo_url !== undefined || body.logo_base64) {
    setConfigValue_("logo_url", finalLogoUrl);
  }
  if (body.og_image_url !== undefined || body.og_image_base64) {
    setConfigValue_("og_image_url", finalOgUrl);
  }

  return {
    ok: true,
    message: "Logo, nama kegiatan, dan gambar preview link WhatsApp berhasil disimpan ke Google Drive.",
    logo_url: finalLogoUrl,
    og_image_url: finalOgUrl,
    dashboard: buildDashboardPayload_()
  };
}

function saveOptionalDriveAsset_(base64Data, fallbackUrl, filePrefix) {
  var resultUrl = String(fallbackUrl || "").trim();
  if (base64Data && CONFIG_APP.DRIVE_FOLDER_ID) {
    try {
      var dataUri = String(base64Data);
      var match = dataUri.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (match) {
        var mimeType = match[1];
        var ext = mimeType.split("/")[1].replace("jpeg", "jpg");
        var bytes = Utilities.base64Decode(match[2]);
        var blob = Utilities.newBlob(bytes, mimeType, filePrefix + "_" + new Date().getTime() + "." + ext);
        var folder = DriveApp.getFolderById(CONFIG_APP.DRIVE_FOLDER_ID);
        var file = folder.createFile(blob);
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        return "https://drive.google.com/thumbnail?id=" + file.getId() + "&sz=w1200";
      }
    } catch (driveErr) {
      if (String(base64Data).length < 48000) {
        return String(base64Data);
      }
    }
  } else if (base64Data && String(base64Data).length < 48000) {
    return String(base64Data);
  }
  return resultUrl;
}

/* ============================================================================
 * AGREGASI DASHBOARD & RIWAYAT PRIBADI PESERTA
 * ============================================================================ */

function buildParticipantHistory_(waNorm, daftarSesi) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(CONFIG_APP.SHEET_PRESENSI);
  var rows = sheet ? readSheetAsObjects_(sheet).rows : [];
  var bySession = {};

  for (var i = 0; i < rows.length; i++) {
    if (normalizeWa_(rows[i]["Nomor_WA"]) === waNorm) {
      var rec = rowToReceipt_(rows[i]);
      bySession[rec.sesi] = rec;
    }
  }

  return daftarSesi.map(function (sesiName) {
    var match = bySession[sesiName] || null;
    return {
      sesi: sesiName,
      status: match ? match.status : "BELUM HADIR",
      timestamp: match ? match.timestamp : "",
      receipt: match
    };
  });
}

function buildDashboardPayload_() {
  var ss = getSpreadsheet_();
  var cfg = readConfigMap_();
  var pesertaSheet = ss.getSheetByName(CONFIG_APP.SHEET_PESERTA);
  var presensiSheet = ss.getSheetByName(CONFIG_APP.SHEET_PRESENSI);

  var pesertaRows = pesertaSheet ? readSheetAsObjects_(pesertaSheet).rows : [];
  var presensiRows = presensiSheet ? readSheetAsObjects_(presensiSheet).rows : [];

  var totalTerdaftar = pesertaRows.length;

  var deptAbbrevMap = {};
  var orderedDeptNames = [];
  for (var d = 0; d < cfg.daftar_departemen.length; d++) {
    var def = cfg.daftar_departemen[d];
    deptAbbrevMap[def.nama] = def.singkatan;
    orderedDeptNames.push(def.nama);
  }

  // Hitung total terdaftar hanya untuk departemen yang ada di sheet Departemen
  var deptTotals = {};
  for (var i = 0; i < pesertaRows.length; i++) {
    var dept = String(pesertaRows[i]["Departemen"] || "").trim();
    if (dept && orderedDeptNames.indexOf(dept) !== -1) {
      deptTotals[dept] = (deptTotals[dept] || 0) + 1;
    }
  }

  var sesiValidMap = {};
  var sesiLuarMap = {};
  var sesiDeptValidMap = {};
  var uniqueValidAll = {};
  var recentAttendees = [];

  for (var j = 0; j < presensiRows.length; j++) {
    var rec = presensiRows[j];
    var sesi = String(rec["Sesi"] || "").trim();
    var waKey = normalizeWa_(rec["Nomor_WA"]);
    var status = String(rec["Status_Kehadiran"] || "").trim().toUpperCase();
    var recDept = String(rec["Departemen"] || "").trim();

    if (!sesiValidMap[sesi]) sesiValidMap[sesi] = {};
    if (!sesiLuarMap[sesi]) sesiLuarMap[sesi] = {};
    if (!sesiDeptValidMap[sesi]) sesiDeptValidMap[sesi] = {};
    if (recDept && orderedDeptNames.indexOf(recDept) !== -1 && !sesiDeptValidMap[sesi][recDept]) {
      sesiDeptValidMap[sesi][recDept] = {};
    }

    if (status === "VALID") {
      sesiValidMap[sesi][waKey] = true;
      if (recDept && orderedDeptNames.indexOf(recDept) !== -1) {
        sesiDeptValidMap[sesi][recDept][waKey] = true;
      }
      uniqueValidAll[waKey] = true;
    } else {
      sesiLuarMap[sesi][waKey] = true;
    }
  }

  // Ambil 25 pendaftar terbaru (dari paling baru) untuk spotlight nama di /layar
  for (var k = presensiRows.length - 1; k >= 0 && recentAttendees.length < 25; k--) {
    var r = presensiRows[k];
    var rStatus = String(r["Status_Kehadiran"] || "").trim().toUpperCase();
    if (rStatus !== "VALID") continue;
    var rDept = String(r["Departemen"] || "Lainnya").trim();
    recentAttendees.push({
      id_presensi: String(r["ID_Presensi"] || ("REC-" + k)),
      nama_lengkap: String(r["Nama_Lengkap"] || "").toUpperCase(),
      departemen: rDept,
      singkatan: deptAbbrevMap[rDept] || makeDefaultAbbrev_(rDept),
      sesi: String(r["Sesi"] || "").trim(),
      timestamp: String(r["Timestamp"] || "")
    });
  }

  var activeValidCount = sesiValidMap[cfg.sesi_aktif] ? Object.keys(sesiValidMap[cfg.sesi_aktif]).length : 0;
  var activeLuarCount = sesiLuarMap[cfg.sesi_aktif] ? Object.keys(sesiLuarMap[cfg.sesi_aktif]).length : 0;

  var rekapSesi = cfg.daftar_sesi_detail.map(function (sesiObj) {
    var namaSesi = sesiObj.nama;
    var hadirValid = sesiValidMap[namaSesi] ? Object.keys(sesiValidMap[namaSesi]).length : 0;
    var luarLokasi = sesiLuarMap[namaSesi] ? Object.keys(sesiLuarMap[namaSesi]).length : 0;
    var persen = totalTerdaftar > 0 ? Math.round((hadirValid / totalTerdaftar) * 1000) / 10 : 0;
    return {
      nama: namaSesi,
      waktu: sesiObj.waktu || "",
      durasi_menit: sesiObj.durasi_menit || 30,
      hadir_valid: hadirValid,
      luar_lokasi: luarLokasi,
      total_terdaftar: totalTerdaftar,
      persentase: persen,
      aktif: Boolean(sesiObj.aktif)
    };
  });

  var rekapDepartemenPerSesi = {};
  for (var sIdx = 0; sIdx < cfg.daftar_sesi_detail.length; sIdx++) {
    var sName = cfg.daftar_sesi_detail[sIdx].nama;
    rekapDepartemenPerSesi[sName] = orderedDeptNames.map(function (deptName) {
      var total = deptTotals[deptName] || 0;
      var hadir = (sesiDeptValidMap[sName] && sesiDeptValidMap[sName][deptName])
        ? Object.keys(sesiDeptValidMap[sName][deptName]).length
        : 0;
      var persen = total > 0 ? Math.round((hadir / total) * 1000) / 10 : 0;
      return {
        departemen: deptName,
        singkatan: deptAbbrevMap[deptName] || makeDefaultAbbrev_(deptName),
        hadir: hadir,
        total: total,
        persentase: persen
      };
    });
  }

  var rekapDepartemen = rekapDepartemenPerSesi[cfg.sesi_aktif] || orderedDeptNames.map(function (deptName) {
    return {
      departemen: deptName,
      singkatan: deptAbbrevMap[deptName] || makeDefaultAbbrev_(deptName),
      hadir: 0,
      total: deptTotals[deptName] || 0,
      persentase: 0
    };
  });

  var persentaseAktif = totalTerdaftar > 0 ? Math.round((activeValidCount / totalTerdaftar) * 1000) / 10 : 0;

  return {
    config: {
      nama_kegiatan: cfg.nama_kegiatan,
      logo_url: cfg.logo_url,
      og_image_url: cfg.og_image_url,
      sesi_aktif: cfg.sesi_aktif,
      sesi_berakhir_iso: cfg.sesi_berakhir_iso,
      target_lat: cfg.target_lat,
      target_lng: cfg.target_lng,
      radius_meter: cfg.radius_meter,
      daftar_sesi: cfg.daftar_sesi,
      daftar_sesi_detail: cfg.daftar_sesi_detail,
      daftar_departemen: cfg.daftar_departemen,
      layar_sesi: cfg.layar_sesi,
      layar_link_text: cfg.layar_link_text,
      layar_barcode_url: cfg.layar_barcode_url
    },
    total_terdaftar: totalTerdaftar,
    hadir_valid_sesi_aktif: activeValidCount,
    hadir_luar_lokasi_sesi_aktif: activeLuarCount,
    persentase_sesi_aktif: persentaseAktif,
    total_hadir_unik_keseluruhan: Object.keys(uniqueValidAll).length,
    rekap_sesi: rekapSesi,
    rekap_departemen: rekapDepartemen,
    rekap_departemen_per_sesi: rekapDepartemenPerSesi,
    recent_attendees: recentAttendees,
    sparkline: buildSparklinePoints_(presensiRows, cfg.sesi_aktif),
    server_time: new Date().toISOString()
  };
}

function buildSparklinePoints_(presensiRows, sesiAktif) {
  var validInSession = 0;
  for (var i = 0; i < presensiRows.length; i++) {
    if (String(presensiRows[i]["Sesi"] || "") === sesiAktif && String(presensiRows[i]["Status_Kehadiran"] || "").toUpperCase() === "VALID") {
      validInSession++;
    }
  }
  if (validInSession === 0) {
    return [0, 0, 0, 0, 0, 0, 0, 0];
  }
  var result = [];
  for (var k = 1; k <= 8; k++) {
    result.push(Math.min(validInSession, Math.round((validInSession * k) / 8)));
  }
  return result;
}

/* ============================================================================
 * UTILITAS HELPER SPREADSHEET & GEO
 * ============================================================================ */

function makeDefaultAbbrev_(name) {
  var clean = String(name || "").replace(/^departemen\s+/i, "").trim();
  if (!clean) return "DEPT";
  var words = clean.split(/[\s&/-]+/).filter(Boolean);
  if (words.length === 1) return words[0].substring(0, 7).toUpperCase();
  return words.map(function (w) { return w.charAt(0); }).join("").substring(0, 6).toUpperCase();
}

function rowToReceipt_(rec) {
  return {
    id_presensi: String(rec["ID_Presensi"] || ""),
    timestamp: String(rec["Timestamp"] || ""),
    sesi: String(rec["Sesi"] || ""),
    id_peserta: String(rec["ID_Peserta"] || ""),
    nama_lengkap: String(rec["Nama_Lengkap"] || "").toUpperCase(),
    departemen: String(rec["Departemen"] || ""),
    nomor_wa: formatDisplayWa_(rec["Nomor_WA"]),
    jarak_meter: Number(rec["Jarak_Meter"] || 0),
    akurasi_meter: Number(rec["Akurasi_Meter"] || 0),
    desa_kelurahan: String(rec["Desa_Kelurahan"] || "-"),
    kecamatan: String(rec["Kecamatan"] || "-"),
    kabupaten_kota: String(rec["Kabupaten_Kota"] || "-"),
    provinsi: String(rec["Provinsi"] || "-"),
    status: String(rec["Status_Kehadiran"] || "VALID")
  };
}

function getSpreadsheet_() {
  if (CONFIG_APP.SPREADSHEET_ID) {
    return SpreadsheetApp.openById(CONFIG_APP.SPREADSHEET_ID);
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

function readSheetAsObjects_(sheet) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 1 || lastCol < 1) {
    return { headerMap: {}, headers: [], rows: [] };
  }
  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0].map(function (h) { return String(h).trim(); });
  var headerMap = {};
  for (var c = 0; c < headers.length; c++) {
    if (headers[c]) {
      headerMap[headers[c]] = c + 1;
    }
  }
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var rowVals = values[r];
    var isEmpty = rowVals.every(function (cell) { return String(cell).trim() === ""; });
    if (isEmpty) continue;
    var obj = { _rowNumber: r + 1 };
    for (var col = 0; col < headers.length; col++) {
      if (headers[col]) {
        obj[headers[col]] = rowVals[col];
      }
    }
    rows.push(obj);
  }
  return { headerMap: headerMap, headers: headers, rows: rows };
}

function appendRowByHeaders_(sheet, recordMap) {
  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h).trim();
  });
  var rowArray = headers.map(function (headerName) {
    return recordMap.hasOwnProperty(headerName) ? recordMap[headerName] : "";
  });
  sheet.appendRow(rowArray);
}

function ensureConfigKey_(key, defaultValue) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(CONFIG_APP.SHEET_CONFIG);
  if (!sheet) return;
  var data = readSheetAsObjects_(sheet);
  for (var i = 0; i < data.rows.length; i++) {
    if (String(data.rows[i]["Key"] || "").trim() === key) {
      return;
    }
  }
  appendRowByHeaders_(sheet, { Key: key, Value: defaultValue });
}

function readConfigMap_() {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(CONFIG_APP.SHEET_CONFIG);
  var raw = {};
  if (sheet) {
    var data = readSheetAsObjects_(sheet);
    for (var i = 0; i < data.rows.length; i++) {
      var k = String(data.rows[i]["Key"] || "").trim();
      if (k) {
        raw[k] = data.rows[i]["Value"];
      }
    }
  }

  var rawSesiAktif = String(raw["sesi_aktif"] || DEFAULT_RUNDOWN_SESI[0].nama);

  var detailList = [];
  if (raw["daftar_sesi_json"]) {
    try {
      var parsed = JSON.parse(String(raw["daftar_sesi_json"]));
      if (Array.isArray(parsed) && parsed.length > 0) {
        detailList = parsed.map(function (item) {
          var n = String(item.nama || "").trim();
          return {
            nama: n,
            waktu: String(item.waktu || "").trim(),
            durasi_menit: Math.max(1, Number(item.durasi_menit || 30)),
            aktif: item.aktif !== undefined ? Boolean(item.aktif) : (n === rawSesiAktif)
          };
        }).filter(function (item) { return item.nama.length > 0; });
      }
    } catch (e) {
      detailList = [];
    }
  }

  if (detailList.length === 0) {
    if (raw["daftar_sesi"]) {
      detailList = String(raw["daftar_sesi"]).split("|").map(function (s) {
        var n = s.trim();
        return { nama: n, waktu: "", durasi_menit: 30, aktif: n === rawSesiAktif };
      }).filter(function (item) { return item.nama.length > 0; });
    } else {
      detailList = DEFAULT_RUNDOWN_SESI;
    }
  }

  // Baca daftar departemen SECARA KETAT hanya dari sheet "Departemen"
  // (tidak pernah menambahkan/menampilkan departemen bawaan di luar isi sheet)
  var deptList = readDepartmentsFromSheet_(raw["daftar_departemen_json"]);

  var daftarSesi = detailList.map(function (s) { return s.nama; });
  var firstActive = detailList.filter(function (s) { return s.aktif; })[0];
  var sesiAktif = firstActive ? firstActive.nama : String(rawSesiAktif || daftarSesi[0]);

  return {
    nama_kegiatan: String(raw["nama_kegiatan"] || "Musyawarah Daerah V • DPD Wahdah Islamiyah Makassar"),
    logo_url: String(raw["logo_url"] || "./assets/aistudio/logo_wi_2155ce6a.png"),
    og_image_url: String(raw["og_image_url"] || "./assets/aistudio/image_0c4d7685.png"),
    sesi_aktif: sesiAktif,
    sesi_berakhir_iso: String(raw["sesi_berakhir_iso"] || new Date(new Date().getTime() + 90 * 60 * 1000).toISOString()),
    target_lat: parseCoordinate_(raw["target_lat"], "lat", -5.15836),
    target_lng: parseCoordinate_(raw["target_lng"], "lng", 119.44684),
    radius_meter: Number(raw["radius_meter"] || 150),
    admin_pin: String(raw["admin_pin"] || CONFIG_APP.DEFAULT_ADMIN_PIN),
    daftar_sesi: daftarSesi,
    daftar_sesi_detail: detailList,
    daftar_departemen: deptList,
    layar_sesi: String(raw["layar_sesi"] || sesiAktif),
    layar_link_text: String(raw["layar_link_text"] || "musda-dpd-mks.wadahdigital.my.id"),
    layar_barcode_url: String(raw["layar_barcode_url"] || "")
  };
}

/**
 * Mengurai koordinat secara aman dan memperbaiki otomatis nilai yang sempat
 * kehilangan titik desimal akibat pemisah ribuan pada Google Sheets Locale Indonesia
 * (contoh: -5156836 -> -5.156836, 119448944 -> 119.448944).
 */
function parseCoordinate_(rawVal, type, fallback) {
  var maxAbs = type === "lat" ? 90 : 180;
  var num;
  if (typeof rawVal === "number") {
    num = rawVal;
  } else {
    var str = String(rawVal === undefined || rawVal === null ? "" : rawVal).trim().replace(/^'+/, "");
    if (!str) return fallback;
    if (str.indexOf(",") !== -1 && str.indexOf(".") === -1) {
      str = str.replace(",", ".");
    }
    num = Number(str);
  }
  if (isNaN(num) || !isFinite(num)) return fallback;
  if (Math.abs(num) <= maxAbs) return num;

  var exps = [6, 3, 9, 5, 4, 7, 8, 2, 1];
  for (var i = 0; i < exps.length; i++) {
    var c1 = num / Math.pow(10, exps[i]);
    if (type === "lat" ? (c1 >= -12 && c1 <= 7) : (c1 >= 94 && c1 <= 142)) {
      return c1;
    }
  }
  for (var j = 0; j < exps.length; j++) {
    var c2 = num / Math.pow(10, exps[j]);
    if (Math.abs(c2) <= maxAbs) {
      return c2;
    }
  }
  return fallback;
}

function setConfigValue_(key, value) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(CONFIG_APP.SHEET_CONFIG);
  if (!sheet) return;
  var data = readSheetAsObjects_(sheet);
  var isCoordKey = key === "target_lat" || key === "target_lng";
  for (var i = 0; i < data.rows.length; i++) {
    if (String(data.rows[i]["Key"] || "").trim() === key) {
      var cell = sheet.getRange(data.rows[i]._rowNumber, data.headerMap["Value"]);
      if (isCoordKey) {
        cell.setNumberFormat("@");
      }
      cell.setValue(value);
      return;
    }
  }
  appendRowByHeaders_(sheet, { Key: key, Value: value });
}

/**
 * Baca daftar departemen secara ketat dari sheet "Departemen" (pemetaan kolom dinamis).
 * Tidak pernah menyisipkan departemen default di luar isi sheet tersebut.
 */
function readDepartmentsFromSheet_(fallbackConfigJson) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(CONFIG_APP.SHEET_DEPARTEMEN);

  if (sheet) {
    var data = readSheetAsObjects_(sheet);
    var list = [];
    var seen = {};
    for (var i = 0; i < data.rows.length; i++) {
      var row = data.rows[i];
      var nama = String(
        row["Nama_Departemen"] !== undefined
          ? row["Nama_Departemen"]
          : (row["Nama"] !== undefined ? row["Nama"] : (row["Departemen"] || ""))
      ).trim();
      if (!nama) continue;
      var keyLower = nama.toLowerCase();
      if (seen[keyLower]) continue;
      seen[keyLower] = true;
      var singkatanRaw = String(
        row["Singkatan"] !== undefined ? row["Singkatan"] : ""
      ).trim();
      list.push({
        nama: nama,
        singkatan: (singkatanRaw || makeDefaultAbbrev_(nama)).toUpperCase()
      });
    }
    return list;
  }

  // Fallback transisi hanya jika sheet "Departemen" belum sempat dibuat lewat setupDatabase()
  if (fallbackConfigJson) {
    try {
      var parsed = JSON.parse(String(fallbackConfigJson));
      if (Array.isArray(parsed)) {
        return parsed
          .map(function (item) {
            var n = String(item.nama || "").trim();
            return {
              nama: n,
              singkatan: (String(item.singkatan || "").trim() || makeDefaultAbbrev_(n)).toUpperCase()
            };
          })
          .filter(function (item) { return item.nama.length > 0; });
      }
    } catch (e) {
      return [];
    }
  }
  return [];
}

/**
 * Tulis ulang daftar departemen ke sheet "Departemen" menggunakan pemetaan nama header dinamis.
 */
function writeDepartmentsToSheet_(deptList) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(CONFIG_APP.SHEET_DEPARTEMEN);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG_APP.SHEET_DEPARTEMEN);
  }

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, 2).setValues([["Nama_Departemen", "Singkatan"]]);
    sheet.setFrozenRows(1);
  }

  var lastCol = Math.max(2, sheet.getLastColumn());
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h).trim();
  });

  // Pastikan header Nama_Departemen dan Singkatan tersedia
  if (headers.indexOf("Nama_Departemen") === -1 && headers.indexOf("Nama") === -1) {
    sheet.getRange(1, 1, 1, 2).setValues([["Nama_Departemen", "Singkatan"]]);
    headers = ["Nama_Departemen", "Singkatan"];
    lastCol = 2;
  }

  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, lastCol).clearContent();
  }

  if (!Array.isArray(deptList) || deptList.length === 0) {
    return;
  }

  var rowsToWrite = [];
  for (var i = 0; i < deptList.length; i++) {
    var item = deptList[i];
    var nama = String(item.nama || "").trim();
    if (!nama) continue;
    var singkatan = (String(item.singkatan || "").trim() || makeDefaultAbbrev_(nama)).toUpperCase();
    var rowArr = headers.map(function (h) {
      if (h === "Nama_Departemen" || h === "Nama" || h === "Departemen") return nama;
      if (h === "Singkatan") return singkatan;
      return "";
    });
    rowsToWrite.push(rowArr);
  }

  if (rowsToWrite.length > 0) {
    sheet.getRange(2, 1, rowsToWrite.length, headers.length).setValues(rowsToWrite);
  }
}

function findExistingReceipt_(waNorm, sesiName) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(CONFIG_APP.SHEET_PRESENSI);
  if (!sheet) return null;
  var data = readSheetAsObjects_(sheet);
  for (var i = data.rows.length - 1; i >= 0; i--) {
    var rec = data.rows[i];
    if (normalizeWa_(rec["Nomor_WA"]) === waNorm && String(rec["Sesi"] || "").trim() === sesiName) {
      return rowToReceipt_(rec);
    }
  }
  return null;
}

function normalizeWa_(input) {
  var digits = String(input || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.indexOf("0") === 0) {
    return "62" + digits.substring(1);
  }
  if (digits.indexOf("8") === 0) {
    return "62" + digits;
  }
  return digits;
}

/**
 * Format akhir WA: 6285342576682 (tanpa spasi, tanda +, atau tanda hubung)
 */
function formatDisplayWa_(input) {
  return normalizeWa_(input);
}

function haversineMeters_(lat1, lon1, lat2, lon2) {
  var R = 6371000;
  var toRad = function (deg) { return (deg * Math.PI) / 180; };
  var dLat = toRad(lat2 - lat1);
  var dLon = toRad(lon2 - lon1);
  var a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
