# DIKJAYA MOTOR - Admin Dashboard (tahap 1)

Tahap ini berisi login admin, daftar booking, ubah status, dan hapus booking.
Layanan, galeri, dan pengaturan konten menyusul di tahap berikutnya.

## Setup Firebase (sekali saja)
1. Buka console.firebase.google.com, buat project baru, misalnya `dikjaya-motor`.
2. Authentication: aktifkan **Email/Password**, lalu tambahkan user admin.
3. Firestore Database: buat database, pilih mode production.
4. Salin config web app (Project settings → Your apps) ke file `.env.local` berdasarkan `.env.example`.
5. Buat dokumen admin: di Firestore, koleksi `admins`, dokumen ID = UID user admin (dari tab Authentication). Isi satu field apa saja, misalnya `nama: "Admin"`.
6. Deploy rules: `firebase deploy --only firestore:rules,storage` (pakai Firebase CLI).

## Menjalankan
```
npm install
npm run dev
```
Buka http://localhost:3000/admin/login.

## Deploy
Import repo ke Vercel, isi environment variable dari `.env.example`, lalu deploy.

## Catatan
- Rules Firestore tidak membuka seluruh database. Pengunjung hanya bisa membuat booking yang valid.
- Halaman landing publik (`index.html`) belum terhubung ke Firestore. Itu dikerjakan setelah admin ini diuji.
- Kode ini belum diuji di lingkungan Anda. Jalankan `npm run build` dan kirim errornya jika ada.

## Tahap A (fondasi sistem bengkel)
- `firestore.rules` diperluas untuk koleksi baru. Aturan untuk koleksi lama tidak berubah.
- `worker/` berisi kerangka Cloudflare Worker: verifikasi Firebase ID token, pengecekan admin, dan CORS.
  Lihat `worker/README.md`.
- Belum ada perubahan UI admin atau landing. Itu tahap berikutnya.

## Tahap B (paket layanan, pelanggan, kendaraan)
- `app/admin/packages/`: paket layanan. Tambah, ubah, aktif/nonaktif, hapus. Tombol "Isi paket awal" membuat 7 paket dengan ID tetap, jadi tidak ada duplikat.
- `app/admin/customers/`: pelanggan dan kendaraan. Satu pelanggan bisa punya banyak kendaraan. Pelanggan yang masih punya kendaraan tidak bisa dihapus.
- `components/adminUi.js`: header dan gaya bersama untuk halaman admin baru.
- `lib/servicePackages.js`: daftar paket awal.
- Aturan Firestore tidak berubah. Halaman ini sudah sesuai dengan aturan yang ada di Tahap A.
- Worker tidak dipakai di Tahap B.

## Tahap C (sparepart, stok, work order)
- `app/admin/spareparts/`: master sparepart, stok minimum, peringatan stok menipis, stok masuk, dan riwayat stok.
- `app/admin/workorders/`: work order dengan nomor unik (WO-YYYYMMDD-XXXX), perubahan status, item paket, sparepart, dan pekerjaan tambahan.
- Pekerjaan tambahan hanya dihitung ke total yang disetujui kalau sudah ditandai "disetujui pelanggan".
- Stok sekarang hanya bisa berubah lewat Worker (`POST /inventory/stock-in`). Browser tidak bisa mengubah `stok` langsung.
- Aturan Firestore: ditambah kolom `modelKompatibel` pada sparepart. Harus di-deploy ulang.
- Env baru di Vercel: `NEXT_PUBLIC_WORKER_URL` = URL Worker, contoh `https://dikjaya-api.nandayoga711.workers.dev` (tanpa garis miring di akhir).

## Belum ada di Tahap C
- Pengurangan stok saat invoice dibuat (Tahap D).
- Nomor work order masih acak, belum berurutan. Penomoran berurutan dibuat di Tahap D lewat counter di Worker.
- Invoice dan total final (Tahap D).

## Tahap H (landing immersive)
- Font Montserrat untuk judul dan Inter untuk teks.
- Hero layar penuh dengan latar merah berpendar, garis grid, dan kilatan yang bergerak pelan.
- Banner hero bergerak paralaks saat di-scroll. Judul dan tombol masuk berurutan saat halaman dibuka.
- Ticker merah berjalan di bawah hero.
- Kartu layanan, paket, keunggulan, dan info masuk dengan animasi saat terlihat. Kartu yang dibuat dari Firestore ikut dianimasikan.
- Di perangkat dengan mouse, kartu miring dan memantulkan cahaya mengikuti kursor.
- GSAP 3.12.5 dan ScrollTrigger dimuat dari cdnjs. Kalau gagal dimuat, halaman tetap jalan tanpa animasi.
- Animasi dimatikan otomatis kalau perangkat meminta "kurangi gerakan".
