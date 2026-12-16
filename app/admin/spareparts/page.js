"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query,
  serverTimestamp, updateDoc,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAdmin } from "@/lib/useAdmin";
import { callWorker } from "@/lib/workerClient";
import { AdminHeader, Centered, S } from "@/components/adminUi";

const EMPTY = {
  id: null, nama: "", kode: "", merek: "", modelKompatibel: "",
  hargaBeli: "", hargaJual: "", stokMinimum: "0", satuan: "pcs", aktif: true,
};
const EMPTY_MASUK = { partId: "", qty: "", catatan: "" };

const rupiah = (n) => "Rp " + Number(n || 0).toLocaleString("id-ID");

export default function AdminSpareparts() {
  const router = useRouter();
  const state = useAdmin();
  const [items, setItems] = useState([]);
  const [riwayat, setRiwayat] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [masuk, setMasuk] = useState(EMPTY_MASUK);
  const [masukError, setMasukError] = useState("");
  const [masukNotice, setMasukNotice] = useState("");
  const [masukBusy, setMasukBusy] = useState(false);

  useEffect(() => {
    if (state === "anon") router.replace("/admin/login");
  }, [state, router]);

  useEffect(() => {
    if (state !== "ok") return;
    const unsubP = onSnapshot(
      collection(db, "spareparts"),
      (snap) => {
        setLoadError("");
        setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoaded(true);
      },
      () => setLoadError("Gagal memuat sparepart. Coba muat ulang halaman.")
    );
    const unsubR = onSnapshot(
      query(collection(db, "inventoryTransactions"), orderBy("createdAt", "desc"), limit(30)),
      (snap) => setRiwayat(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => {}
    );
    return () => { unsubP(); unsubR(); };
  }, [state]);

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = [...items].sort((a, b) => (a.nama || "").localeCompare(b.nama || ""));
    if (!term) return list;
    return list.filter(
      (p) =>
        (p.nama || "").toLowerCase().includes(term) ||
        (p.kode || "").toLowerCase().includes(term) ||
        (p.modelKompatibel || "").toLowerCase().includes(term)
    );
  }, [items, search]);

  const menipis = items.filter((p) => p.aktif && Number(p.stok) <= Number(p.stokMinimum));

  // ---------- Data master ----------

  function buildPayload() {
    const nama = form.nama.trim();
    const kode = form.kode.trim().toUpperCase();
    const merek = form.merek.trim();
    const modelKompatibel = form.modelKompatibel.trim();
    const satuan = form.satuan.trim() || "pcs";
    const hargaBeli = form.hargaBeli === "" ? NaN : Number(form.hargaBeli);
    const hargaJual = form.hargaJual === "" ? NaN : Number(form.hargaJual);
    const stokMinimum = form.stokMinimum === "" ? 0 : Number(form.stokMinimum);

    if (nama.length < 2 || nama.length > 120) return { error: "Nama sparepart harus 2 sampai 120 karakter." };
    if (kode.length > 40) return { error: "Kode maksimal 40 karakter." };
    if (merek.length > 40) return { error: "Merek maksimal 40 karakter." };
    if (modelKompatibel.length > 200) return { error: "Model kompatibel maksimal 200 karakter." };
    if (satuan.length > 12) return { error: "Satuan maksimal 12 karakter." };
    if (!Number.isInteger(hargaBeli) || hargaBeli < 0) return { error: "Harga beli harus angka 0 atau lebih." };
    if (!Number.isInteger(hargaJual) || hargaJual < 0) return { error: "Harga jual harus angka 0 atau lebih." };
    if (!Number.isInteger(stokMinimum) || stokMinimum < 0) return { error: "Stok minimum harus angka 0 atau lebih." };

    return { data: { nama, kode, merek, modelKompatibel, hargaBeli, hargaJual, stokMinimum, satuan, aktif: form.aktif } };
  }

  async function save(e) {
    e.preventDefault();
    setFormError("");
    setNotice("");
    const { data, error } = buildPayload();
    if (error) return setFormError(error);

    setBusy(true);
    try {
      if (form.id) {
        // Stok TIDAK ikut disimpan di sini. Stok hanya berubah lewat "Stok masuk".
        await updateDoc(doc(db, "spareparts", form.id), { ...data, updatedAt: serverTimestamp() });
        setNotice("Sparepart diperbarui.");
      } else {
        await addDoc(collection(db, "spareparts"), {
          ...data, stok: 0, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
        });
        setNotice("Sparepart ditambahkan. Isi stok lewat \"Stok masuk\".");
      }
      setForm(EMPTY);
    } catch (err) {
      setFormError("Gagal menyimpan: " + (err.code || err.message));
    } finally {
      setBusy(false);
    }
  }

  function startEdit(p) {
    setFormError("");
    setNotice("");
    setForm({
      id: p.id,
      nama: p.nama || "",
      kode: p.kode || "",
      merek: p.merek || "",
      modelKompatibel: p.modelKompatibel || "",
      hargaBeli: String(p.hargaBeli ?? ""),
      hargaJual: String(p.hargaJual ?? ""),
      stokMinimum: String(p.stokMinimum ?? 0),
      satuan: p.satuan || "pcs",
      aktif: p.aktif !== false,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function toggleActive(p) {
    setFormError("");
    try {
      await updateDoc(doc(db, "spareparts", p.id), { aktif: !p.aktif, updatedAt: serverTimestamp() });
    } catch (err) {
      setFormError("Gagal mengubah status: " + (err.code || err.message));
    }
  }

  async function removePart(p) {
    if (!window.confirm(`Hapus sparepart "${p.nama}"? Riwayat stok tetap tersimpan.`)) return;
    try {
      await deleteDoc(doc(db, "spareparts", p.id));
      setNotice("Sparepart dihapus.");
    } catch (err) {
      setFormError("Gagal menghapus: " + (err.code || err.message));
    }
  }

  // ---------- Stok masuk (lewat Worker) ----------

  async function submitMasuk(e) {
    e.preventDefault();
    setMasukError("");
    setMasukNotice("");
    if (!masuk.partId) return setMasukError("Pilih sparepart dulu.");
    const qty = Number(masuk.qty);
    if (!Number.isInteger(qty) || qty < 1) return setMasukError("Jumlah harus bilangan bulat, minimal 1.");
    if (masuk.catatan.length > 200) return setMasukError("Catatan maksimal 200 karakter.");

    setMasukBusy(true);
    try {
      const part = items.find((p) => p.id === masuk.partId);
      await callWorker("/inventory/stock-in", { partId: masuk.partId, qty, catatan: masuk.catatan.trim() });
      setMasukNotice(`Stok ${part ? part.nama : ""} ditambah ${qty} ${part ? part.satuan : ""}.`);
      setMasuk({ ...EMPTY_MASUK, partId: masuk.partId });
    } catch (err) {
      setMasukError(err.message);
    } finally {
      setMasukBusy(false);
    }
  }

  if (state === "checking") return <Centered>Memeriksa akses...</Centered>;
  if (state === "denied") return <Centered>Akun ini tidak punya akses admin.</Centered>;
  if (state === "anon") return <Centered>Mengalihkan ke halaman login...</Centered>;

  const partAktif = items.filter((p) => p.aktif);

  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: 18, display: "grid", gap: 16 }}>
      <AdminHeader title="Sparepart & Stok" current="/admin/spareparts" />

      {menipis.length > 0 && (
        <div style={{ ...S.card, borderColor: "#e6e8ec" }}>
          <strong style={{ color: "#e6e8ec" }}>Stok menipis ({menipis.length})</strong>
          <div style={{ ...S.muted, marginTop: 6 }}>
            {menipis.map((p) => `${p.nama} (sisa ${p.stok} ${p.satuan || ""})`).join(" · ")}
          </div>
        </div>
      )}

      <form onSubmit={submitMasuk} style={{ ...S.card, display: "grid", gap: 12 }}>
        <strong>Stok masuk</strong>
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))" }}>
          <label style={S.label}>
            Sparepart
            <select value={masuk.partId} onChange={(e) => setMasuk({ ...masuk, partId: e.target.value })} style={S.input}>
              <option value="">Pilih sparepart</option>
              {partAktif.map((p) => (
                <option key={p.id} value={p.id}>{p.nama} (stok {p.stok})</option>
              ))}
            </select>
          </label>
          <label style={S.label}>
            Jumlah masuk
            <input inputMode="numeric" value={masuk.qty} placeholder="10" onChange={(e) => setMasuk({ ...masuk, qty: e.target.value.replace(/\D/g, "") })} style={S.input} />
          </label>
          <label style={S.label}>
            Catatan (opsional)
            <input value={masuk.catatan} maxLength={200} placeholder="Pembelian dari supplier" onChange={(e) => setMasuk({ ...masuk, catatan: e.target.value })} style={S.input} />
          </label>
        </div>
        {masukError && <p role="alert" style={S.error}>{masukError}</p>}
        {masukNotice && <p role="status" style={S.notice}>{masukNotice}</p>}
        <button type="submit" disabled={masukBusy} style={{ ...S.primaryBtn, justifySelf: "start" }}>
          {masukBusy ? "Menyimpan..." : "Catat stok masuk"}
        </button>
      </form>

      <form onSubmit={save} style={{ ...S.card, display: "grid", gap: 12 }}>
        <strong>{form.id ? "Ubah sparepart" : "Tambah sparepart"}</strong>
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))" }}>
          <label style={S.label}>
            Nama
            <input value={form.nama} maxLength={120} onChange={(e) => setForm({ ...form, nama: e.target.value })} style={S.input} />
          </label>
          <label style={S.label}>
            Kode / SKU
            <input value={form.kode} maxLength={40} onChange={(e) => setForm({ ...form, kode: e.target.value })} style={S.input} />
          </label>
          <label style={S.label}>
            Merek
            <input value={form.merek} maxLength={40} onChange={(e) => setForm({ ...form, merek: e.target.value })} style={S.input} />
          </label>
          <label style={S.label}>
            Satuan
            <input value={form.satuan} maxLength={12} placeholder="pcs" onChange={(e) => setForm({ ...form, satuan: e.target.value })} style={S.input} />
          </label>
          <label style={S.label}>
            Harga beli (Rp)
            <input inputMode="numeric" value={form.hargaBeli} onChange={(e) => setForm({ ...form, hargaBeli: e.target.value.replace(/\D/g, "") })} style={S.input} />
          </label>
          <label style={S.label}>
            Harga jual (Rp)
            <input inputMode="numeric" value={form.hargaJual} onChange={(e) => setForm({ ...form, hargaJual: e.target.value.replace(/\D/g, "") })} style={S.input} />
          </label>
          <label style={S.label}>
            Stok minimum
            <input inputMode="numeric" value={form.stokMinimum} onChange={(e) => setForm({ ...form, stokMinimum: e.target.value.replace(/\D/g, "") })} style={S.input} />
          </label>
        </div>
        <label style={S.label}>
          Cocok untuk motor (opsional)
          <input value={form.modelKompatibel} maxLength={200} placeholder="Beat, Vario, Scoopy" onChange={(e) => setForm({ ...form, modelKompatibel: e.target.value })} style={S.input} />
        </label>
        <label style={{ ...S.label, gridAutoFlow: "column", justifyContent: "start", alignItems: "center" }}>
          <input type="checkbox" checked={form.aktif} onChange={(e) => setForm({ ...form, aktif: e.target.checked })} />
          Aktif (bisa dipakai di work order)
        </label>
        {formError && <p role="alert" style={S.error}>{formError}</p>}
        {notice && <p role="status" style={S.notice}>{notice}</p>}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="submit" disabled={busy} style={S.primaryBtn}>
            {busy ? "Menyimpan..." : form.id ? "Simpan perubahan" : "Tambah sparepart"}
          </button>
          {form.id && <button type="button" onClick={() => setForm(EMPTY)} style={S.ghostBtn}>Batal</button>}
        </div>
      </form>

      <input placeholder="Cari nama, kode, atau motor" value={search} onChange={(e) => setSearch(e.target.value)} style={S.input} />

      {loadError && <p role="alert" style={S.error}>{loadError}</p>}
      {!loaded && !loadError && <p style={S.muted}>Memuat sparepart...</p>}
      {loaded && items.length === 0 && <p style={S.muted}>Belum ada sparepart.</p>}

      <div style={{ display: "grid", gap: 10 }}>
        {shown.map((p) => {
          const low = p.aktif && Number(p.stok) <= Number(p.stokMinimum);
          return (
            <article key={p.id} style={{ ...S.card, display: "grid", gap: 6, opacity: p.aktif ? 1 : 0.55 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <strong>{p.nama}</strong>
                <span style={{ color: low ? "#ff6b6b" : "#e6e8ec", fontSize: 13 }}>
                  Stok {p.stok} {p.satuan} {low ? "· menipis" : ""}
                </span>
              </div>
              <div style={S.muted}>
                {p.kode && `Kode: ${p.kode} · `}{p.merek && `${p.merek} · `}Minimum: {p.stokMinimum}
              </div>
              <div style={S.muted}>Beli {rupiah(p.hargaBeli)} · Jual {rupiah(p.hargaJual)}</div>
              {p.modelKompatibel && <div style={S.muted}>Cocok untuk: {p.modelKompatibel}</div>}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                <button onClick={() => startEdit(p)} style={S.smallBtn}>Ubah</button>
                <button onClick={() => toggleActive(p)} style={S.smallBtn}>{p.aktif ? "Nonaktifkan" : "Aktifkan"}</button>
                <button onClick={() => removePart(p)} style={{ ...S.smallBtn, ...S.dangerBtn }}>Hapus</button>
              </div>
            </article>
          );
        })}
      </div>

      <section style={{ ...S.card, display: "grid", gap: 10 }}>
        <strong>Riwayat stok (30 terakhir)</strong>
        {riwayat.length === 0 && <p style={S.muted}>Belum ada riwayat.</p>}
        {riwayat.map((r) => (
          <div key={r.id} style={{ borderTop: "1px solid #2b2d33", paddingTop: 8, fontSize: 14, color: "#b9bcc4" }}>
            <span style={{ color: "#fff" }}>{r.namaPart}</span> &middot; {r.tipe === "masuk" ? "+" : "-"}{r.qty} &middot; sebelumnya {r.stokSebelum}
            {r.catatan && <div>{r.catatan}</div>}
          </div>
        ))}
      </section>
    </main>
  );
}
