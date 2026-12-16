# DIKJAYA API (Cloudflare Worker) — Tahap A

Worker ini menggantikan Cloud Functions. Saat ini baru berisi verifikasi admin.
Endpoint bisnis (paket, work order, stok, invoice) ditambahkan di tahap berikutnya.

## 1. Akun service Firebase
1. Firebase Console → Project settings → Service accounts → **Generate new private key**.
2. Di Google Cloud Console (IAM), berikan role **Cloud Datastore User** (`roles/datastore.user`) ke akun service itu.
   Tanpa role ini Worker tidak bisa membaca Firestore.
3. Jangan commit file JSON itu.

## 2. Pasang secret
```
cd worker
npm install
npx wrangler login
npx wrangler secret put FIREBASE_SERVICE_ACCOUNT
```
Saat diminta, tempel seluruh isi JSON akun service.

## 3. Atur origin admin
Di `wrangler.toml`, isi `ALLOWED_ORIGIN` dengan domain admin (boleh lebih dari satu, dipisah koma).
Untuk pengembangan lokal biarkan `http://localhost:3000`.

## 4. Uji lokal
```
cp .dev.vars.example .dev.vars   # isi dengan akun service
npx wrangler dev
```
- `GET http://localhost:8787/health` → `{"ok":true}`
- `GET http://localhost:8787/me` tanpa token → 401
- `GET /me` dengan `Authorization: Bearer <Firebase ID token>` dari akun admin → `{"uid":"...","role":"admin"}`
- Dengan akun yang **tidak** ada di koleksi `admins` → 403

## 5. Deploy
```
npx wrangler deploy
```

## 6. Aturan Firestore
Dari folder root proyek:
```
firebase deploy --only firestore:rules
```
Koleksi baru (`servicePackages`, `customers`, `vehicles`, `workOrders`, `spareparts`, `inventoryTransactions`,
`invoices`, `payments`, `counters`, `workshopSettings`) sudah ada aturannya. Koleksi `invoices`, `inventoryTransactions`,
`payments`, dan `counters` tidak bisa ditulis dari browser, hanya dari Worker.

## Catatan keamanan
- Token dicek tanda tangannya (RS256) terhadap sertifikat resmi Google, issuer, audience, dan `sub`.
- Admin dicek dari koleksi `admins`, bukan dari klaim di token.
- Pesan error ke browser generik. Detail hanya masuk log Worker.
