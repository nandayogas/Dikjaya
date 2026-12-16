// Memanggil Worker dengan token Firebase admin yang sedang login.
import { auth } from "@/lib/firebase";

const WORKER_URL = process.env.NEXT_PUBLIC_WORKER_URL;

export async function callWorker(path, body) {
  if (!WORKER_URL) throw new Error("NEXT_PUBLIC_WORKER_URL belum diisi di Vercel.");
  const user = auth.currentUser;
  if (!user) throw new Error("Sesi login habis. Login ulang.");

  const token = await user.getIdToken();
  const res = await fetch(WORKER_URL + path, {
    method: "POST",
    headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(errorText(data.error, data.detail));
  return data;
}

function errorText(code, detail) {
  const rp = (n) => "Rp " + Number(n || 0).toLocaleString("id-ID");
  switch (code) {
    case "unauthorized":
    case "invalid_token":
      return "Sesi tidak valid. Login ulang.";
    case "forbidden":
      return "Akun ini tidak punya akses admin.";
    case "invalid_part":
      return "Sparepart tidak valid.";
    case "invalid_qty":
      return "Jumlah harus bilangan bulat antara 1 dan 100.000.";
    case "part_not_found":
      return "Sparepart tidak ditemukan.";
    case "invalid_order":
      return "Nomor work order tidak valid.";
    case "invalid_discount":
      return "Diskon harus angka bulat, 0 atau lebih.";
    case "invalid_payment":
      return "Jumlah bayar tidak valid.";
    case "invalid_method":
      return "Metode bayar tidak valid.";
    case "order_not_found":
      return "Work order tidak ditemukan.";
    case "order_not_ready":
      return "Work order harus berstatus Inspeksi Akhir atau Selesai sebelum dibuatkan invoice.";
    case "order_empty":
      return "Work order belum punya item.";
    case "unapproved_extra":
      return "Ada pekerjaan tambahan yang belum disetujui pelanggan.";
    case "package_inactive":
      return "Ada paket yang sudah nonaktif. Hapus dari work order atau aktifkan lagi paketnya.";
    case "part_inactive":
      return "Ada sparepart yang sudah nonaktif. Hapus dari work order atau aktifkan lagi.";
    case "stock_short":
      return `Stok ${detail?.nama || "sparepart"} tidak cukup (tersedia ${detail?.tersedia ?? 0}, dibutuhkan ${detail?.dibutuhkan ?? 0}).`;
    case "discount_too_large":
      return "Diskon lebih besar dari subtotal.";
    case "payment_short":
      return `Pembayaran kurang. Total ${rp(detail?.total)}.`;
    case "customer_or_vehicle_missing":
      return "Pelanggan atau kendaraan pada work order sudah dihapus.";
    case "invalid_item":
    case "invalid_price":
      return "Ada item yang datanya tidak valid.";
    case "invalid_stock_part":
      return "Sparepart tidak valid.";
    default:
      return "Permintaan gagal. Coba lagi.";
  }
}
