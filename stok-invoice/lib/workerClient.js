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
    default:
      return "Permintaan gagal. Coba lagi.";
  }
}
