"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { collection, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAdmin } from "@/lib/useAdmin";
import { rupiah, tanggal } from "@/lib/format";
import Nav from "@/components/Nav";

export default function InvoiceList() {
  const router = useRouter();
  const state = useAdmin();
  const [items, setItems] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [cari, setCari] = useState("");

  useEffect(() => {
    if (state === "anon") router.replace("/login");
  }, [state, router]);

  useEffect(() => {
    if (state !== "ok") return;
    return onSnapshot(
      query(collection(db, "invoices"), orderBy("createdAt", "desc"), limit(100)),
      (snap) => {
        setLoadError("");
        setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      },
      () => setLoadError("Gagal memuat invoice. Coba muat ulang halaman.")
    );
  }, [state]);

  const daftar = useMemo(() => {
    const q = cari.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) =>
      [i.nomor, i.workOrderNomor, i.customer?.nama, i.vehicle?.plat].some((v) => (v || "").toLowerCase().includes(q))
    );
  }, [items, cari]);

  if (state === "checking") return <Centered>Memeriksa akses...</Centered>;
  if (state === "denied") return <Centered>Akun ini tidak punya akses admin.</Centered>;
  if (state === "anon") return <Centered>Mengalihkan ke halaman login...</Centered>;

  return (
    <>
      <Nav />
      <main style={{ maxWidth: 960, margin: "0 auto", padding: 18, display: "grid", gap: 16 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>Invoice</h1>
        <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nomor invoice, WO, nama, atau plat" style={inputStyle} />
        {loadError && <p role="alert" style={{ color: "#ff6b6b" }}>{loadError}</p>}
        {items.length === 0 && !loadError && <p style={muted}>Belum ada invoice.</p>}
        {items.length > 0 && daftar.length === 0 && <p style={muted}>Tidak ada invoice yang cocok.</p>}
        <div style={{ display: "grid", gap: 10 }}>
          {daftar.map((i) => (
            <a key={i.id} href={`/invoice/${i.id}`} style={{ ...card, textDecoration: "none", color: "#fff" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <strong>{i.nomor}</strong>
                <span style={{ color: "#ffc600", fontWeight: 700 }}>{rupiah(i.total)}</span>
              </div>
              <div style={{ color: "#b9bcc4", fontSize: 14 }}>
                {i.customer?.nama || "-"} · {i.vehicle?.plat || "-"} · {i.workOrderNomor || "-"}
              </div>
              <div style={{ color: "#b9bcc4", fontSize: 12 }}>{tanggal(i.createdAt)} · Buka untuk cetak</div>
            </a>
          ))}
        </div>
      </main>
    </>
  );
}

function Centered({ children }) {
  return <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 18, color: "#b9bcc4" }}>{children}</main>;
}

const card = { background: "#1c1d21", border: "1px solid #2b2d33", borderRadius: 14, padding: 14, display: "grid", gap: 6 };
const inputStyle = { background: "#0b0b0c", border: "1px solid #33363e", color: "#fff", borderRadius: 10, padding: "10px 12px", fontSize: 16, minHeight: 44, width: "100%", boxSizing: "border-box" };
const muted = { margin: 0, color: "#b9bcc4", fontSize: 14 };
