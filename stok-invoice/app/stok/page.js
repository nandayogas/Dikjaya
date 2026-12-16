"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { collection, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAdmin } from "@/lib/useAdmin";
import { callWorker } from "@/lib/workerClient";
import { rupiah, tanggal } from "@/lib/format";
import Nav from "@/components/Nav";

export default function StokPage() {
  const router = useRouter();
  const state = useAdmin();
  const [parts, setParts] = useState([]);
  const [riwayat, setRiwayat] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [cari, setCari] = useState("");
  const [hanyaMenipis, setHanyaMenipis] = useState(false);
  const [masuk, setMasuk] = useState({ partId: "", qty: "1", catatan: "" });
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (state === "anon") router.replace("/login");
  }, [state, router]);

  useEffect(() => {
    if (state !== "ok") return;
    const unsubParts = onSnapshot(
      collection(db, "spareparts"),
      (snap) => {
        setLoadError("");
        setParts(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.nama || "").localeCompare(b.nama || "")));
      },
      () => setLoadError("Gagal memuat sparepart. Coba muat ulang halaman.")
    );
    const unsubRiwayat = onSnapshot(
      query(collection(db, "inventoryTransactions"), orderBy("createdAt", "desc"), limit(30)),
      (snap) => setRiwayat(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => {}
    );
    return () => { unsubParts(); unsubRiwayat(); };
  }, [state]);

  const aktif = useMemo(() => parts.filter((p) => p.aktif !== false), [parts]);
  const menipis = (p) => Number(p.stok) <= Number(p.stokMinimum || 0);

  const ringkasan = useMemo(() => ({
    jenis: aktif.length,
    menipis: aktif.filter(menipis).length,
    nilai: aktif.reduce((sum, p) => sum + (Number(p.stok) || 0) * (Number(p.hargaBeli) || 0), 0),
  }), [aktif]);

  const daftar = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return parts.filter((p) => {
      if (hanyaMenipis && !(p.aktif !== false && menipis(p))) return false;
      if (!q) return true;
      return [p.nama, p.kode, p.merek, p.modelKompatibel].some((v) => (v || "").toLowerCase().includes(q));
    });
  }, [parts, cari, hanyaMenipis]);

  async function stokMasuk(e) {
    e.preventDefault();
    setFormError("");
    setNotice("");
    const qty = Number(masuk.qty);
    if (!masuk.partId) return setFormError("Pilih sparepart dulu.");
    if (!Number.isInteger(qty) || qty < 1) return setFormError("Jumlah harus bilangan bulat, minimal 1.");
    setBusy(true);
    try {
      const hasil = await callWorker("/inventory/stock-in", { partId: masuk.partId, qty, catatan: masuk.catatan.trim() });
      const part = parts.find((p) => p.id === masuk.partId);
      setNotice(`Stok ${part?.nama || ""} bertambah ${qty}. Stok sebelumnya ${hasil.stokSebelum}.`);
      setMasuk({ partId: "", qty: "1", catatan: "" });
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (state === "checking") return <Centered>Memeriksa akses...</Centered>;
  if (state === "denied") return <Centered>Akun ini tidak punya akses admin.</Centered>;
  if (state === "anon") return <Centered>Mengalihkan ke halaman login...</Centered>;

  return (
    <>
      <Nav />
      <main style={{ maxWidth: 960, margin: "0 auto", padding: 18, display: "grid", gap: 18 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>Hitung stok</h1>

        <section style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))" }}>
          <Stat label="Jenis sparepart aktif" value={ringkasan.jenis} />
          <Stat label="Stok menipis" value={ringkasan.menipis} merah={ringkasan.menipis > 0} />
          <Stat label="Nilai stok (harga beli)" value={rupiah(ringkasan.nilai)} />
        </section>

        <section style={card}>
          <strong>Stok masuk</strong>
          <form onSubmit={stokMasuk} style={{ display: "grid", gap: 10 }}>
            <select value={masuk.partId} onChange={(e) => setMasuk({ ...masuk, partId: e.target.value })} style={inputStyle}>
              <option value="">Pilih sparepart</option>
              {aktif.map((p) => <option key={p.id} value={p.id}>{p.nama} · stok {p.stok}</option>)}
            </select>
            <div style={{ display: "grid", gap: 10, gridTemplateColumns: "120px 1fr" }}>
              <input inputMode="numeric" value={masuk.qty} onChange={(e) => setMasuk({ ...masuk, qty: e.target.value.replace(/\D/g, "") })} placeholder="Jumlah" style={inputStyle} />
              <input value={masuk.catatan} maxLength={200} onChange={(e) => setMasuk({ ...masuk, catatan: e.target.value })} placeholder="Catatan (boleh kosong)" style={inputStyle} />
            </div>
            {formError && <p role="alert" style={errText}>{formError}</p>}
            {notice && <p role="status" style={okText}>{notice}</p>}
            <button type="submit" disabled={busy} style={{ ...primaryBtn, justifySelf: "start" }}>{busy ? "Menyimpan..." : "Catat stok masuk"}</button>
          </form>
        </section>

        <section style={card}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari nama, kode, atau merek" style={{ ...inputStyle, flex: "1 1 220px" }} />
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14, color: "#b9bcc4" }}>
              <input type="checkbox" checked={hanyaMenipis} onChange={(e) => setHanyaMenipis(e.target.checked)} /> Hanya yang menipis
            </label>
          </div>
          {loadError && <p role="alert" style={errText}>{loadError}</p>}
          {daftar.length === 0 && !loadError && <p style={muted}>Tidak ada sparepart yang cocok.</p>}
          <div style={{ display: "grid", gap: 8 }}>
            {daftar.map((p) => (
              <div key={p.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", borderTop: "1px solid #2b2d33", paddingTop: 8, opacity: p.aktif === false ? 0.5 : 1 }}>
                <div>
                  <div style={{ fontWeight: 700 }}>{p.nama}</div>
                  <div style={{ color: "#b9bcc4", fontSize: 13 }}>{p.kode || "-"} · {p.merek || "-"} · minimum {p.stokMinimum ?? 0} {p.satuan || ""}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontWeight: 800, fontSize: 18, color: p.aktif !== false && menipis(p) ? "#ff6b6b" : "#ffc600" }}>{p.stok} {p.satuan || ""}</div>
                  {p.aktif !== false && menipis(p) && <div style={{ color: "#ff6b6b", fontSize: 12 }}>Menipis</div>}
                  {p.aktif === false && <div style={{ color: "#b9bcc4", fontSize: 12 }}>Nonaktif</div>}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section style={card}>
          <strong>Riwayat stok masuk (30 terakhir)</strong>
          {riwayat.length === 0 && <p style={muted}>Belum ada riwayat.</p>}
          <div style={{ display: "grid", gap: 8 }}>
            {riwayat.map((r) => (
              <div key={r.id} style={{ borderTop: "1px solid #2b2d33", paddingTop: 8, fontSize: 14 }}>
                <div><strong>{r.namaPart}</strong> · +{r.qty} (stok sebelumnya {r.stokSebelum})</div>
                <div style={{ color: "#b9bcc4", fontSize: 12 }}>{tanggal(r.createdAt)}{r.catatan ? ` · ${r.catatan}` : ""}</div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}

function Stat({ label, value, merah }) {
  return (
    <div style={card}>
      <div style={{ color: "#b9bcc4", fontSize: 13 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 800, color: merah ? "#ff6b6b" : "#ffc600" }}>{value}</div>
    </div>
  );
}

function Centered({ children }) {
  return <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 18, color: "#b9bcc4" }}>{children}</main>;
}

const card = { background: "#1c1d21", border: "1px solid #2b2d33", borderRadius: 14, padding: 16, display: "grid", gap: 12 };
const inputStyle = { background: "#0b0b0c", border: "1px solid #33363e", color: "#fff", borderRadius: 10, padding: "10px 12px", fontSize: 16, minHeight: 44, fontFamily: "inherit", width: "100%", boxSizing: "border-box" };
const primaryBtn = { background: "#d6161c", color: "#fff", border: 0, borderRadius: 10, padding: "11px 18px", fontWeight: 700, cursor: "pointer", minHeight: 44 };
const errText = { margin: 0, color: "#ff6b6b", fontSize: 14 };
const okText = { margin: 0, color: "#ffc600", fontSize: 14 };
const muted = { margin: 0, color: "#b9bcc4", fontSize: 14 };
