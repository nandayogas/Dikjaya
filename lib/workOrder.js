// Status yang bisa dipilih admin. "Lunas" hanya diset oleh Worker saat invoice difinalisasi.
export const STATUS_WO = [
  "Menunggu",
  "Inspeksi",
  "Menunggu Persetujuan",
  "Dikerjakan",
  "Menunggu Sparepart",
  "Inspeksi Akhir",
  "Selesai",
];

export const STATUS_WO_TERKUNCI = "Lunas";

// Nomor unik: WO-YYYYMMDD-XXXX. Dipakai sebagai ID dokumen supaya tidak mungkin dobel.
export function buatNomorWO(now = new Date()) {
  const ymd = now.toISOString().slice(0, 10).replace(/-/g, "");
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `WO-${ymd}-${rand}`;
}

// Total perkiraan: paket dan sparepart selalu dihitung.
// Pekerjaan tambahan hanya dihitung kalau sudah disetujui pelanggan.
export function hitungTotal(items = []) {
  let disetujui = 0;
  let belumDisetujui = 0;
  items.forEach((it) => {
    const subtotal = (Number(it.harga) || 0) * (Number(it.qty) || 1);
    if (it.tipe === "tambahan" && !it.disetujui) belumDisetujui += subtotal;
    else disetujui += subtotal;
  });
  return { disetujui, belumDisetujui };
}
