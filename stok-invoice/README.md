# DIKJAYA Stok & Invoice

Aplikasi terpisah untuk menghitung stok dan mencetak invoice hasil pengerjaan.
Memakai database Firebase dan Worker yang sama dengan dashboard admin.

## Fitur
- Login admin (akun yang terdaftar di koleksi `admins`).
- Hitung stok: jumlah jenis sparepart, stok menipis, dan nilai stok.
- Stok masuk lewat Worker, dan riwayat 30 transaksi terakhir.
- Daftar invoice dengan pencarian, dan halaman cetak invoice.

## Setup di Vercel
- Project baru, Root Directory: `stok-invoice`.
- Isi environment variable dari `.env.example`, termasuk `NEXT_PUBLIC_WORKER_URL`.
- Tambahkan domain Vercel aplikasi ini ke Firebase Authentication → Authorized domains.
- Tambahkan domain ini ke `ALLOWED_ORIGIN` di Worker (pisahkan dengan koma).

## Catatan
- Aturan Firestore tidak perlu diubah. Aplikasi ini hanya membaca spareparts,
  inventoryTransactions, dan invoices, serta website_settings.
- Stok tidak bisa diubah langsung dari browser. Penambahan lewat Worker saja.
- Koreksi stok (stok opname) belum ada. Perlu endpoint Worker baru.
