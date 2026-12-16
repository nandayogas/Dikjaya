"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  addDoc, collection, deleteDoc, doc, getDoc, onSnapshot, orderBy, query,
  serverTimestamp, updateDoc, writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAdmin } from "@/lib/useAdmin";
import { DEFAULT_PACKAGES, KATEGORI_PAKET } from "@/lib/servicePackages";
import { JASA_BENGKEL } from "@/lib/jasaBengkel";
import { AdminHeader, Centered, S } from "@/components/adminUi";

const EMPTY = {
  id: null, nama: "", deskripsi: "", hargaDasar: "", estimasiMenit: "",
  kategori: "Semua", butirKerja: "", urutan: "", aktif: true,
};

const rupiah = (n) => "Rp " + Number(n || 0).toLocaleString("id-ID");

export default function AdminPackages() {
  const router = useRouter();
  const state = useAdmin();
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [filterKat, setFilterKat] = useState("");
  const [impor, setImpor] = useState("");
  const [imporNotice, setImporNotice] = useState("");
  const [imporError, setImporError] = useState("");
  const [imporBusy, setImporBusy] = useState(false);

  useEffect(() => {
    if (state === "anon") router.replace("/admin/login");
  }, [state, router]);

  useEffect(() => {
    if (state !== "ok") return;
    const q = query(collection(db, "servicePackages"), orderBy("urutan"));
    return onSnapshot(
      q,
      (snap) => {
        setLoadError("");
        setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoaded(true);
      },
      () => setLoadError("Gagal memuat paket. Coba muat ulang halaman.")
    );
  }, [state]);

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter(
      (p) =>
        (!filterKat || p.kategori === filterKat) &&
        (!term || (p.nama || "").toLowerCase().includes(term))
    );
  }, [items, search, filterKat]);

  // Validasi sama dengan aturan Firestore. Harga selalu angka bulat.
  function buildPayload() {
    const nama = form.nama.trim();
    const deskripsi = form.deskripsi.trim();
    const digitsHarga = form.hargaDasar.replace(/\D/g, "");
    const hargaDasar = digitsHarga === "" ? NaN : Number(digitsHarga);
    const estimasiMenit = form.estimasiMenit === "" ? 0 : Number(form.estimasiMenit);
    const urutan = form.urutan === "" ? (items.length + 1) * 10 : Number(form.urutan);
    const butirKerja = form.butirKerja.split("\n").map((s) => s.trim()).filter(Boolean);

    if (nama.length < 3 || nama.length > 100) return { error: "Nama paket harus 3 sampai 100 karakter." };
    if (deskripsi.length > 500) return { error: "Deskripsi maksimal 500 karakter." };
    if (!Number.isInteger(hargaDasar) || hargaDasar < 0 || hargaDasar > 100000000) {
      return { error: "Harga harus angka 0 sampai 100.000.000." };
    }
    if (!Number.isInteger(estimasiMenit) || estimasiMenit < 0 || estimasiMenit > 1440) {
      return { error: "Estimasi harus angka 0 sampai 1440 menit." };
    }
    if (!KATEGORI_PAKET.includes(form.kategori)) return { error: "Kategori tidak valid." };
    if (butirKerja.length > 30) return { error: "Maksimal 30 butir pekerjaan." };
    if (butirKerja.some((b) => b.length > 120)) return { error: "Satu butir pekerjaan maksimal 120 karakter." };
    if (!Number.isInteger(urutan) || urutan < 0 || urutan > 9999) return { error: "Urutan harus angka 0 sampai 9999." };

    return {
      data: { nama, deskripsi, hargaDasar, estimasiMenit, kategori: form.kategori, butirKerja, urutan, aktif: form.aktif },
    };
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
        await updateDoc(doc(db, "servicePackages", form.id), { ...data, updatedAt: serverTimestamp() });
        setNotice("Paket diperbarui.");
      } else {
        await addDoc(collection(db, "servicePackages"), {
          ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
        });
        setNotice("Paket ditambahkan.");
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
      deskripsi: p.deskripsi || "",
      hargaDasar: String(p.hargaDasar ?? ""),
      estimasiMenit: String(p.estimasiMenit ?? ""),
      kategori: p.kategori || "Semua",
      butirKerja: (p.butirKerja || []).join("\n"),
      urutan: String(p.urutan ?? ""),
      aktif: p.aktif !== false,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function toggleActive(p) {
    setNotice("");
    setFormError("");
    try {
      await updateDoc(doc(db, "servicePackages", p.id), { aktif: !p.aktif, updatedAt: serverTimestamp() });
    } catch (err) {
      setFormError("Gagal mengubah status: " + (err.code || err.message));
    }
  }

  async function removePackage(p) {
    if (!window.confirm(`Hapus paket "${p.nama}"? Invoice lama tidak terpengaruh.`)) return;
    setNotice("");
    try {
      await deleteDoc(doc(db, "servicePackages", p.id));
      setNotice("Paket dihapus.");
    } catch (err) {
      setFormError("Gagal menghapus: " + (err.code || err.message));
    }
  }

  // Menambah paket awal. ID tetap, jadi paket yang sudah ada tidak dibuat ulang.
  async function seedDefaults() {
    setBusy(true);
    setFormError("");
    setNotice("");
    try {
      const existing = await Promise.all(
        DEFAULT_PACKAGES.map((p) => getDoc(doc(db, "servicePackages", p.id)))
      );
      const batch = writeBatch(db);
      let added = 0;
      DEFAULT_PACKAGES.forEach((p, i) => {
        if (existing[i].exists()) return;
        const { id, ...data } = p;
        batch.set(doc(db, "servicePackages", id), {
          ...data, aktif: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
        });
        added++;
      });
      if (added === 0) {
        setNotice("Semua paket awal sudah ada. Tidak ada yang ditambahkan.");
        return;
      }
      await batch.commit();
      setNotice(`${added} paket awal ditambahkan. Atur harga sesuai bengkel Anda.`);
    } catch (err) {
      setFormError("Gagal menambah paket awal: " + (err.code || err.message));
    } finally {
      setBusy(false);
    }
  }

  // Format tiap baris: nama | harga. Nama yang sudah ada dilewati.
  async function importBulk() {
    setImporError("");
    setImporNotice("");
    const baris = impor.split("\n").map((x) => x.trim()).filter(Boolean);
    if (baris.length === 0) return setImporError("Isi daftar dulu, satu baris satu jasa.");

    const existing = new Set(items.map((p) => (p.nama || "").toLowerCase()));
    const baru = [];
    const salah = [];
    baris.forEach((line, i) => {
      const idx = line.lastIndexOf("|");
      if (idx < 0) return salah.push(`baris ${i + 1}: harus berbentuk nama | harga`);
      const nama = line.slice(0, idx).trim();
      const harga = Number(line.slice(idx + 1).replace(/\D/g, ""));
      if (nama.length < 3 || nama.length > 100) return salah.push(`baris ${i + 1}: nama 3 sampai 100 karakter`);
      if (!Number.isInteger(harga) || harga < 0 || harga > 100000000) return salah.push(`baris ${i + 1}: harga tidak valid`);
      if (existing.has(nama.toLowerCase())) return;
      existing.add(nama.toLowerCase());
      baru.push({ nama, harga });
    });
    if (salah.length) return setImporError("Ada yang salah: " + salah.join("; "));
    if (baru.length === 0) return setImporNotice("Semua jasa dalam daftar sudah ada. Tidak ada yang ditambahkan.");

    setImporBusy(true);
    try {
      const batch = writeBatch(db);
      const mulai = items.length;
      baru.forEach((x, i) => {
        const ref = doc(collection(db, "servicePackages"));
        batch.set(ref, {
          nama: x.nama,
          deskripsi: "",
          hargaDasar: x.harga,
          estimasiMenit: 30,
          kategori: "Semua",
          butirKerja: [x.nama],
          urutan: (mulai + i + 1) * 10,
          aktif: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
      setImporNotice(`${baru.length} jasa ditambahkan. Cek harganya di daftar di bawah.`);
      setImpor("");
    } catch (err) {
      setImporError("Gagal impor: " + (err.code || err.message));
    } finally {
      setImporBusy(false);
    }
  }

  if (state === "checking") return <Centered>Memeriksa akses...</Centered>;
  if (state === "denied") return <Centered>Akun ini tidak punya akses admin.</Centered>;
  if (state === "anon") return <Centered>Mengalihkan ke halaman login...</Centered>;

  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: 18, display: "grid", gap: 16 }}>
      <AdminHeader title="Paket Layanan" current="/admin/packages" />

      <form onSubmit={save} style={{ ...S.card, display: "grid", gap: 12 }}>
        <strong>{form.id ? "Ubah paket" : "Tambah paket"}</strong>
        <label style={S.label}>
          Nama paket
          <input value={form.nama} maxLength={100} onChange={(e) => setForm({ ...form, nama: e.target.value })} style={S.input} />
        </label>
        <label style={S.label}>
          Deskripsi
          <textarea value={form.deskripsi} maxLength={500} rows={2} onChange={(e) => setForm({ ...form, deskripsi: e.target.value })} style={{ ...S.input, resize: "vertical" }} />
        </label>
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))" }}>
          <label style={S.label}>
            Harga jasa (Rp)
            <input inputMode="numeric" value={form.hargaDasar} placeholder="50000" onChange={(e) => setForm({ ...form, hargaDasar: e.target.value.replace(/\D/g, "") })} style={S.input} />
          </label>
          <label style={S.label}>
            Estimasi (menit)
            <input inputMode="numeric" value={form.estimasiMenit} placeholder="60" onChange={(e) => setForm({ ...form, estimasiMenit: e.target.value.replace(/\D/g, "") })} style={S.input} />
          </label>
          <label style={S.label}>
            Kategori motor
            <select value={form.kategori} onChange={(e) => setForm({ ...form, kategori: e.target.value })} style={S.input}>
              {KATEGORI_PAKET.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </label>
          <label style={S.label}>
            Urutan tampil
            <input inputMode="numeric" value={form.urutan} placeholder="Kosong = otomatis" onChange={(e) => setForm({ ...form, urutan: e.target.value.replace(/\D/g, "") })} style={S.input} />
          </label>
        </div>
        <label style={S.label}>
          Isi pekerjaan (satu baris satu butir)
          <textarea value={form.butirKerja} rows={4} onChange={(e) => setForm({ ...form, butirKerja: e.target.value })} style={{ ...S.input, resize: "vertical" }} />
        </label>
        <label style={{ ...S.label, gridAutoFlow: "column", justifyContent: "start", alignItems: "center" }}>
          <input type="checkbox" checked={form.aktif} onChange={(e) => setForm({ ...form, aktif: e.target.checked })} />
          Tampilkan di website (aktif)
        </label>
        {formError && <p role="alert" style={S.error}>{formError}</p>}
        {notice && <p role="status" style={S.notice}>{notice}</p>}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="submit" disabled={busy} style={S.primaryBtn}>
            {busy ? "Menyimpan..." : form.id ? "Simpan perubahan" : "Tambah paket"}
          </button>
          {form.id && <button type="button" onClick={() => setForm(EMPTY)} style={S.ghostBtn}>Batal</button>}
        </div>
      </form>

      <section style={{ ...S.card, display: "grid", gap: 10 }}>
        <strong>Impor daftar jasa</strong>
        <p style={S.hint}>Satu baris satu jasa, format: nama | harga. Nama yang sudah ada tidak akan dobel.</p>
        <textarea value={impor} rows={6} onChange={(e) => setImpor(e.target.value)} placeholder="Tambal Ban | 10000" style={{ ...S.input, resize: "vertical", fontFamily: "monospace" }} />
        {imporError && <p role="alert" style={S.error}>{imporError}</p>}
        {imporNotice && <p role="status" style={S.notice}>{imporNotice}</p>}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="button" onClick={() => setImpor(JASA_BENGKEL)} style={S.ghostBtn}>Isi daftar bengkel</button>
          <button type="button" onClick={importBulk} disabled={imporBusy} style={S.primaryBtn}>{imporBusy ? "Mengimpor..." : "Impor"}</button>
        </div>
      </section>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <input placeholder="Cari nama paket" value={search} onChange={(e) => setSearch(e.target.value)} style={{ ...S.input, flex: "1 1 200px" }} />
        <select value={filterKat} onChange={(e) => setFilterKat(e.target.value)} style={{ ...S.input, flex: "0 0 auto" }}>
          <option value="">Semua kategori</option>
          {KATEGORI_PAKET.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
      </div>

      {loadError && <p role="alert" style={S.error}>{loadError}</p>}

      {loaded && items.length === 0 && !loadError && (
        <div style={{ ...S.card, borderStyle: "dashed", display: "grid", gap: 10 }}>
          <p style={{ margin: 0, color: "#b9bcc4" }}>Belum ada paket. Tambah satu per satu, atau pakai 7 paket awal lalu atur harganya.</p>
          <button onClick={seedDefaults} disabled={busy} style={{ ...S.ghostBtn, justifySelf: "start" }}>Isi paket awal</button>
        </div>
      )}

      {!loaded && !loadError && <p style={S.muted}>Memuat paket...</p>}

      {loaded && items.length > 0 && shown.length === 0 && (
        <p style={S.muted}>Tidak ada paket yang cocok dengan pencarian.</p>
      )}

      <div style={{ display: "grid", gap: 10 }}>
        {shown.map((p) => (
          <article key={p.id} style={{ ...S.card, display: "grid", gap: 6, opacity: p.aktif ? 1 : 0.55 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <strong>{p.nama}</strong>
              <span style={{ color: p.aktif ? "#ffc600" : "#b9bcc4", fontSize: 13 }}>{p.aktif ? "Aktif" : "Nonaktif"}</span>
            </div>
            {p.deskripsi && <div style={S.muted}>{p.deskripsi}</div>}
            <div style={{ color: "#fff", fontSize: 15, fontWeight: 700 }}>{rupiah(p.hargaDasar)}</div>
            <div style={{ color: "#b9bcc4", fontSize: 13 }}>
              Kategori: {p.kategori} &middot; Estimasi: {p.estimasiMenit} menit &middot; Urutan: {p.urutan}
            </div>
            {(p.butirKerja || []).length > 0 && (
              <ul style={{ margin: "4px 0", paddingLeft: 18, color: "#b9bcc4", fontSize: 14 }}>
                {p.butirKerja.map((b, i) => <li key={i}>{b}</li>)}
              </ul>
            )}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
              <button onClick={() => startEdit(p)} style={S.smallBtn}>Ubah</button>
              <button onClick={() => toggleActive(p)} style={S.smallBtn}>{p.aktif ? "Nonaktifkan" : "Aktifkan"}</button>
              <button onClick={() => removePackage(p)} style={{ ...S.smallBtn, ...S.dangerBtn }}>Hapus</button>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
