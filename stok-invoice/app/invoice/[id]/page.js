"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAdmin } from "@/lib/useAdmin";
import { rupiah, tanggal, nomorTampil } from "@/lib/format";
import Nav from "@/components/Nav";

const GRUP = [
  { tipe: "paket", judul: "Paket layanan" },
  { tipe: "sparepart", judul: "Sparepart" },
  { tipe: "tambahan", judul: "Pekerjaan tambahan" },
];

export default function InvoiceDetail() {
  const { id } = useParams();
  const router = useRouter();
  const state = useAdmin();
  const [inv, setInv] = useState(null);
  const [bengkel, setBengkel] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (state === "anon") router.replace("/login");
  }, [state, router]);

  useEffect(() => {
    if (state !== "ok" || !id) return;
    getDoc(doc(db, "invoices", id))
      .then((snap) => {
        if (!snap.exists()) return setError("Invoice tidak ditemukan.");
        setInv(snap.data());
      })
      .catch(() => setError("Gagal memuat invoice."));
    // Alamat dan kontak bengkel diambil dari Pengaturan website (boleh dibaca publik).
    getDoc(doc(db, "website_settings", "landing"))
      .then((snap) => snap.exists() && setBengkel(snap.data()))
      .catch(() => {});
  }, [state, id]);

  if (state === "checking") return <Centered>Memeriksa akses...</Centered>;
  if (state === "denied") return <Centered>Akun ini tidak punya akses admin.</Centered>;
  if (state === "anon") return <Centered>Mengalihkan ke halaman login...</Centered>;

  return (
    <>
      <Nav />
      <main style={{ maxWidth: 760, margin: "0 auto", padding: 18 }}>
        <div className="no-print" style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
          <a href="/invoice" style={btn}>Kembali</a>
          {inv && <button onClick={() => window.print()} style={primaryBtn}>Cetak / Simpan PDF</button>}
        </div>

        {error && <p role="alert" style={{ color: "#ff6b6b" }}>{error}</p>}
        {!inv && !error && <p style={{ color: "#b9bcc4" }}>Memuat invoice...</p>}

        {inv && (
          <article className="invoice-paper" style={paper}>
            <header style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap", borderBottom: "2px solid #111", paddingBottom: 12 }}>
              <div>
                <div style={{ fontSize: 22, fontWeight: 900 }}>DIKJAYA MOTOR</div>
                <div style={{ fontSize: 13, color: "#444" }}>Bengkel &amp; Perawatan Sepeda Motor</div>
                {bengkel?.alamat && <div style={{ fontSize: 13, color: "#444", maxWidth: 360 }}>{bengkel.alamat}</div>}
                {bengkel?.whatsapp && <div style={{ fontSize: 13, color: "#444" }}>WhatsApp: 0{bengkel.whatsapp.slice(2)}</div>}
              </div>
              <div style={{ textAlign: "right", fontSize: 14 }}>
                <div style={{ fontWeight: 800, fontSize: 16 }}>INVOICE</div>
                <div>No. {inv.nomor}</div>
                <div>Tanggal: {tanggal(inv.createdAt)}</div>
                <div>No. WO: {inv.workOrderNomor || "-"}</div>
              </div>
            </header>

            <section style={{ display: "grid", gap: 4, fontSize: 14, margin: "14px 0" }}>
              <div><strong>Pelanggan:</strong> {inv.customer?.nama || "-"} ({nomorTampil(inv.customer?.wa)})</div>
              <div><strong>Motor:</strong> {inv.vehicle?.merek} {inv.vehicle?.model} {inv.vehicle?.tahun ? `(${inv.vehicle.tahun})` : ""} · {inv.vehicle?.plat}</div>
              {inv.vehicle?.odometer ? <div><strong>Odometer:</strong> {Number(inv.vehicle.odometer).toLocaleString("id-ID")} km</div> : null}
            </section>

            {GRUP.map((g) => {
              const rows = (inv.lines || []).filter((l) => l.tipe === g.tipe);
              if (rows.length === 0) return null;
              return (
                <section key={g.tipe} style={{ marginBottom: 12 }}>
                  <div style={{ fontWeight: 700, fontSize: 14, borderBottom: "1px solid #ccc", paddingBottom: 4, marginBottom: 6 }}>{g.judul}</div>
                  {rows.map((l, i) => (
                    <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 60px 110px 120px", gap: 8, fontSize: 14, padding: "3px 0" }}>
                      <span>{l.nama}</span>
                      <span style={{ textAlign: "right" }}>{l.qty}×</span>
                      <span style={{ textAlign: "right" }}>{rupiah(l.harga)}</span>
                      <span style={{ textAlign: "right" }}>{rupiah(l.subtotal)}</span>
                    </div>
                  ))}
                </section>
              );
            })}

            <section style={{ display: "grid", gap: 4, fontSize: 14, borderTop: "2px solid #111", paddingTop: 10, marginTop: 8 }}>
              <Baris label="Subtotal" value={rupiah(inv.subtotal)} />
              <Baris label="Diskon" value={"- " + rupiah(inv.diskon)} />
              <Baris label="Total" value={rupiah(inv.total)} tebal />
              <Baris label={`Dibayar (${inv.metode || "-"})`} value={rupiah(inv.dibayar)} />
              <Baris label="Kembalian" value={rupiah(inv.kembalian)} />
              <Baris label="Sisa" value={rupiah(inv.sisa)} />
            </section>

            <section style={{ marginTop: 16, fontSize: 13, color: "#333", display: "grid", gap: 2 }}>
              {inv.mekanik && <div>Mekanik: {inv.mekanik}</div>}
              {inv.advisor && <div>Service advisor: {inv.advisor}</div>}
              {inv.garansi && <div>Garansi: {inv.garansi}</div>}
            </section>

            <p style={{ marginTop: 22, textAlign: "center", fontSize: 13, color: "#333" }}>
              Terima kasih sudah mempercayakan motor Anda kepada kami.
            </p>
          </article>
        )}
      </main>
    </>
  );
}

function Baris({ label, value, tebal }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: tebal ? 800 : 400 }}>
      <span>{label}</span><span>{value}</span>
    </div>
  );
}

function Centered({ children }) {
  return <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 18, color: "#b9bcc4" }}>{children}</main>;
}

const paper = { background: "#fff", color: "#111", borderRadius: 12, padding: 22, boxShadow: "0 10px 30px rgba(0,0,0,.4)", fontFamily: "system-ui, Segoe UI, Roboto, Arial, sans-serif" };
const btn = { background: "transparent", border: "1px solid #6b707a", color: "#fff", borderRadius: 10, padding: "10px 16px", fontWeight: 700, textDecoration: "none", display: "inline-flex", alignItems: "center", minHeight: 40 };
const primaryBtn = { background: "#d6161c", color: "#fff", border: 0, borderRadius: 10, padding: "10px 18px", fontWeight: 700, cursor: "pointer", minHeight: 40 };
