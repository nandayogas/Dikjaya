"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { collection, doc, getDoc, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAdmin } from "@/lib/useAdmin";
import { AdminHeader, Centered, S } from "@/components/adminUi";

const rupiah = (n) => "Rp " + Number(n || 0).toLocaleString("id-ID");

// Data bengkel bawaan (sama dengan landing). Dipakai kalau kolomnya di Pengaturan belum diisi.
const SHOP_DEFAULT = {
  alamat: "Bengkel DIKJAYA MOTOR, RT.5/RW.3 Menggungan, Soropadan, Tawangsari, Kec. Pengasih, Kab. Kulon Progo, DI Yogyakarta 55652",
  whatsapp: "6285877678180",
  jam: "Senin sampai Minggu, 08.00 sampai 17.00. Jumat libur.",
};

// Pengaturan di Firestore menimpa bawaan, tapi hanya untuk kolom yang terisi.
function mergeShop(data) {
  const out = { ...SHOP_DEFAULT };
  Object.keys(SHOP_DEFAULT).forEach((k) => {
    if (data && data[k]) out[k] = data[k];
  });
  return out;
}

// Ukuran cetak. Struk thermal memakai lebar kertas, A4 memakai ukuran penuh.
const FORMAT = {
  "58": { label: "Struk 58mm", width: "58mm", page: "58mm auto", margin: "2mm" },
  "80": { label: "Struk 80mm", width: "80mm", page: "80mm auto", margin: "2mm" },
  A4: { label: "A4", width: "190mm", page: "A4", margin: "12mm" },
};

function printCss(f) {
  const cfg = FORMAT[f];
  return `
    .print-area { width: ${cfg.width}; max-width: 100%; margin: 0 auto; background: #fff; color: #000; }
    @media print {
      @page { size: ${cfg.page}; margin: ${cfg.margin}; }
      body * { visibility: hidden !important; }
      .print-area, .print-area * { visibility: visible !important; }
      .print-area { position: absolute; left: 0; top: 0; width: ${cfg.width} !important; max-width: none !important; margin: 0 !important; }
      .no-print { display: none !important; }
    }
  `;
}

function nomorWa(wa62) {
  if (!wa62) return "";
  return wa62.startsWith("62") ? "0" + wa62.slice(2) : wa62;
}

export default function AdminInvoices() {
  const router = useRouter();
  const state = useAdmin();
  const [invoices, setInvoices] = useState([]);
  const [shop, setShop] = useState(SHOP_DEFAULT);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState(null);
  const [format, setFormat] = useState("80");

  useEffect(() => {
    if (state === "anon") router.replace("/admin/login");
  }, [state, router]);

  useEffect(() => {
    if (state !== "ok") return;
    const unsub = onSnapshot(
      query(collection(db, "invoices"), orderBy("createdAt", "desc"), limit(100)),
      (snap) => {
        setLoadError("");
        setInvoices(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoaded(true);
      },
      () => setLoadError("Gagal memuat invoice. Coba muat ulang halaman.")
    );
    getDoc(doc(db, "website_settings", "landing"))
      .then((s) => setShop(mergeShop(s.exists() ? s.data() : null)))
      .catch(() => setShop(mergeShop(null)));
    return () => unsub();
  }, [state]);

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return invoices;
    return invoices.filter((i) =>
      [i.nomor, i.workOrderNomor, i.customer?.nama, i.vehicle?.plat]
        .some((v) => (v || "").toLowerCase().includes(term))
    );
  }, [invoices, search]);

  const inv = invoices.find((i) => i.id === openId) || null;

  if (state === "checking") return <Centered>Memeriksa akses...</Centered>;
  if (state === "denied") return <Centered>Akun ini tidak punya akses admin.</Centered>;
  if (state === "anon") return <Centered>Mengalihkan ke halaman login...</Centered>;

  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: 18, display: "grid", gap: 16 }}>
      <AdminHeader title="Invoice" current="/admin/invoices" />

      <input placeholder="Cari nomor invoice, WO, nama, atau plat" value={search} onChange={(e) => setSearch(e.target.value)} style={S.input} />

      {loadError && <p role="alert" style={S.error}>{loadError}</p>}
      {!loaded && !loadError && <p style={S.muted}>Memuat invoice...</p>}
      {loaded && invoices.length === 0 && <p style={S.muted}>Belum ada invoice. Buat dari halaman Work Order.</p>}

      <div style={{ display: "grid", gap: 10 }}>
        {shown.map((i) => (
          <article key={i.id} style={{ ...S.card, display: "grid", gap: 6, borderColor: openId === i.id ? "#d6161c" : "#2b2d33" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <strong>{i.nomor}</strong>
              <span style={{ color: "#e6e8ec", fontSize: 13 }}>{i.status}</span>
            </div>
            <div style={S.muted}>
              {i.customer?.nama} &middot; {i.vehicle?.plat} &middot; WO {i.workOrderNomor}
            </div>
            <div style={{ color: "#fff", fontWeight: 700 }}>{rupiah(i.total)}</div>
            <div>
              <button onClick={() => setOpenId(openId === i.id ? null : i.id)} style={S.smallBtn}>
                {openId === i.id ? "Tutup" : "Lihat & cetak"}
              </button>
            </div>
          </article>
        ))}
      </div>

      {inv && (
        <section style={{ ...S.card, display: "grid", gap: 12 }}>
          <style>{printCss(format)}</style>

          <div className="no-print" style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            {Object.keys(FORMAT).map((k) => (
              <label key={k} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14 }}>
                <input type="radio" name="fmt" checked={format === k} onChange={() => setFormat(k)} />
                {FORMAT[k].label}
              </label>
            ))}
            <button onClick={() => window.print()} style={S.primaryBtn}>Cetak / Simpan PDF</button>
          </div>

          <div className="print-area" style={{ padding: 12, fontFamily: "monospace", fontSize: 12, lineHeight: 1.5 }}>
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 16, fontWeight: 700 }}>DIKJAYA MOTOR</div>
              <div>Bengkel &amp; Perawatan Sepeda Motor</div>
              {shop?.alamat && <div>{shop.alamat}</div>}
              {shop?.whatsapp && <div>WA: {nomorWa(shop.whatsapp)}</div>}
              {shop?.jam && <div>{shop.jam}</div>}
            </div>
            <hr />
            <div>No. Invoice: {inv.nomor}</div>
            <div>Tanggal: {inv.createdAt?.toDate ? inv.createdAt.toDate().toLocaleString("id-ID") : inv.tanggal}</div>
            <div>No. Work order: {inv.workOrderNomor}</div>
            <div>Pelanggan: {inv.customer?.nama} ({nomorWa(inv.customer?.wa)})</div>
            <div>
              Motor: {inv.vehicle?.merek} {inv.vehicle?.model} · {inv.vehicle?.plat}
            </div>
            <div>Odometer: {Number(inv.vehicle?.odometer || 0).toLocaleString("id-ID")} km</div>
            <hr />

            {[
              ["paket", "Paket layanan"],
              ["sparepart", "Sparepart"],
              ["tambahan", "Pekerjaan tambahan (disetujui pelanggan)"],
            ].map(([tipe, judul]) => {
              const rows = (inv.lines || []).filter((l) => l.tipe === tipe);
              if (rows.length === 0) return null;
              return (
                <div key={tipe} style={{ marginBottom: 6 }}>
                  <div style={{ fontWeight: 700 }}>{judul}</div>
                  {rows.map((l, idx) => (
                    <div key={idx} style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                      <span>{l.nama} {l.qty > 1 ? `x${l.qty}` : ""}</span>
                      <span>{rupiah(l.subtotal)}</span>
                    </div>
                  ))}
                </div>
              );
            })}

            <hr />
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>Subtotal</span><span>{rupiah(inv.subtotal)}</span></div>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>Diskon</span><span>- {rupiah(inv.diskon)}</span></div>
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700 }}><span>Total</span><span>{rupiah(inv.total)}</span></div>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>Dibayar ({inv.metode})</span><span>{rupiah(inv.dibayar)}</span></div>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>Kembalian</span><span>{rupiah(inv.kembalian)}</span></div>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>Sisa</span><span>{rupiah(inv.sisa)}</span></div>
            <hr />
            {inv.mekanik && <div>Mekanik: {inv.mekanik}</div>}
            {inv.advisor && <div>Service advisor: {inv.advisor}</div>}
            {inv.garansi && <div>Garansi: {inv.garansi}</div>}
            <div style={{ textAlign: "center", marginTop: 8 }}>Terima kasih sudah mempercayakan motor Anda kepada kami.</div>
          </div>
        </section>
      )}
    </main>
  );
}
