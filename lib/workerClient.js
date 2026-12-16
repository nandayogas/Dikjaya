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
  if (!res.ok) throw new Error(errorText(data.error));
  return data;
}

function errorText(code) {
  const map = {
    unauthorized: "Sesi tidak valid. Login ulang.",
    invalid_token: "Sesi tidak valid. Login ulang.",
    forbidden: "Akun ini tidak punya akses admin.",
    invalid_part: "Sparepart tidak valid.",
    invalid_qty: "Jumlah harus bilangan bulat antara 1 dan 100.000.",
    part_not_found: "Sparepart tidak ditemukan.",
  };
  return map[code] || "Permintaan gagal. Coba lagi.";
}
