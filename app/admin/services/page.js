"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query,
  serverTimestamp, updateDoc, writeBatch,
} from "firebase/firestore";
import { signOut } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { useAdmin } from "@/lib/useAdmin";
import { DEFAULT_SERVICES } from "@/lib/defaultServices";

const EMPTY = { id: null, nama: "", deskripsi: "", harga: "", urutan: "" };

export default function AdminServices() {
  const router = useRouter();
  const state = useAdmin();
  const [items, setItems] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (state === "anon") router.replace("/admin/login");
  }, [state, router]);

  useEffect(() => {
    if (state !== "ok") return;
    const q = query(collection(db, "services"), orderBy("urutan"));
    return onSnapshot(
      q,
      (snap) => {
        setLoadError("");
        setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      },
      () => setLoadError("Gagal memuat layanan. Coba muat ulang halaman.")
    );
  }, [state]);

  async function save(e) {
    e.preventDefault();
    setFormError("");
    setNotice("");

    const nama = form.nama.trim();
    const deskripsi = form.deskripsi.trim();
    const harga = form.harga.trim();
    const urutan = Number(form.urutan === "" ? (items.length + 1) * 10 : form.urutan);

    if (nama.length < 3 || nama.length > 60) return setFormError("Nama layanan harus 3 sampai 60 karakter.");
    if (deskripsi.length > 200) return setFormError("Deskripsi maksimal 200 karakter.");
    if (harga.length > 40) return setFormError("Harga maksimal 40 karakter.");
    if (!Number.isInteger(urutan) || urutan < 0 || urutan > 9999) return setFormError("Urutan harus angka 0 sampai 9999.");

    setBusy(true);
    try {
      const data = { nama, deskripsi, harga, urutan };
      if (form.id) {
        await updateDoc(doc(db, "services", form.id), { ...data, updatedAt: serverTimestamp() });
        setNotice("Layanan diperbarui.");
      } else {
        await addDoc(collection(db, "services"), { ...data, aktif: true, createdAt: serverTimestamp() });
        setNotice("Layanan ditambahkan.");
      }
      setForm(EMPTY);
    } catch (err) {
      setFormError("Gagal menyimpan: " + (err.code || err.message));
    } finally {
      setBusy(false);
    }
  }

  function startEdit(s) {
    setFormError("");
    setNotice("");
    setForm({
      id: s.id,
      nama: s.nama || "",
      deskripsi: s.deskripsi || "",
      harga: s.harga || "",
      urutan: String(s.urutan ?? ""),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function toggleActive(s) {
    setNotice("");
    try {
      await updateDoc(doc(db, "services", s.id), { aktif: !s.aktif, updatedAt: serverTimestamp() });
    } catch (err) {
      setFormError("Gagal mengubah status: " + (err.code || err.message));
    }
  }

  async function removeService(s) {
    if (!window.confirm(`Hapus layanan "${s.nama}"?`)) return;
    setNotice("");
    try {
      await deleteDoc(doc(db, "services", s.id));
      setNotice("Layanan dihapus.");
    } catch (err) {
      setFormError("Gagal menghapus: " + (err.code || err.message));
    }
  }

  async function seedDefaults() {
    setBusy(true);
    setFormError("");
    try {
      const batch = writeBatch(db);
      DEFAULT_SERVICES.forEach((s, i) => {
        const ref = doc(collection(db, "services"));
        batch.set(ref, {
          nama: s.nama,
          deskripsi: s.deskripsi,
          harga: "",
          urutan: (i + 1) * 10,
          aktif: true,
          createdAt: serverTimestamp(),
        });
      });
      await batch.commit();
      setNotice("14 layanan awal ditambahkan. Silakan atur harga masing-masing.");
    } catch (err) {
      setFormError("Gagal menambah layanan awal: " + (err.code || err.message));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await signOut(auth);
    router.replace("/admin/login");
  }

  if (state === "checking") return <Centered>Memeriksa akses...</Centered>;
  if (state === "denied") return <Centered>Akun ini tidak punya akses admin.</Centered>;
  if (state === "anon") return <Centered>Mengalihkan ke halaman login...</Centered>;

  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: 18 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>Layanan</h1>
        <div style={{ display: "flex", gap: 10 }}>
          <a href="/admin/bookings" style={{ ...ghostBtn, textDecoration: "none", display: "inline-flex", alignItems: "center" }}>Booking</a><a href="/admin/gallery" style={{ ...ghostBtn, textDecoration: "none", display: "inline-flex", alignItems: "center" }}>Galeri</a>
          <a href="/admin/settings" style={{ ...ghostBtn, textDecoration: "none", display: "inline-flex", alignItems: "center" }}>Pengaturan</a><button onClick={logout} style={ghostBtn}>Logout</button>
        </div>
      </header>

      <form onSubmit={save} style={{ background: "#1c1d21", border: "1px solid #2b2d33", borderRadius: 14, padding: 16, margin: "18px 0", display: "grid", gap: 12 }}>
        <strong>{form.id ? "Ubah layanan" : "Tambah layanan"}</strong>
        <label style={labelStyle}>
          Nama layanan
          <input value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })} maxLength={60} style={inputStyle} />
        </label>
        <label style={labelStyle}>
          Deskripsi
          <textarea value={form.deskripsi} onChange={(e) => setForm({ ...form, deskripsi: e.target.value })} maxLength={200} rows={2} style={{ ...inputStyle, resize: "vertical" }} />
        </label>
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))" }}>
          <label style={labelStyle}>
            Harga (boleh kosong)
            <input value={form.harga} onChange={(e) => setForm({ ...form, harga: e.target.value })} placeholder="Contoh: Mulai Rp 50.000" maxLength={40} style={inputStyle} />
          </label>
          <label style={labelStyle}>
            Urutan tampil
            <input value={form.urutan} onChange={(e) => setForm({ ...form, urutan: e.target.value.replace(/\D/g, "") })} inputMode="numeric" placeholder="Kosong = otomatis" maxLength={4} style={inputStyle} />
          </label>
        </div>
        {formError && <p role="alert" style={{ margin: 0, color: "#ff6b6b", fontSize: 14 }}>{formError}</p>}
        {notice && <p role="status" style={{ margin: 0, color: "#ffc600", fontSize: 14 }}>{notice}</p>}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="submit" disabled={busy} style={primaryBtn}>{busy ? "Menyimpan..." : form.id ? "Simpan perubahan" : "Tambah layanan"}</button>
          {form.id && <button type="button" onClick={() => setForm(EMPTY)} style={ghostBtn}>Batal</button>}
        </div>
      </form>

      {loadError && <p role="alert" style={{ color: "#ff6b6b" }}>{loadError}</p>}

      {items.length === 0 && !loadError && (
        <div style={{ background: "#1c1d21", border: "1px dashed #3a3d45", borderRadius: 14, padding: 18, display: "grid", gap: 10 }}>
          <p style={{ margin: 0, color: "#b9bcc4" }}>Belum ada layanan. Anda bisa menambah satu per satu, atau memakai 14 layanan awal lalu mengatur harganya.</p>
          <button onClick={seedDefaults} disabled={busy} style={{ ...ghostBtn, justifySelf: "start" }}>Isi 14 layanan awal</button>
        </div>
      )}

      <div style={{ display: "grid", gap: 10 }}>
        {items.map((s) => (
          <article key={s.id} style={{ background: "#1c1d21", border: "1px solid #2b2d33", borderRadius: 14, padding: 14, display: "grid", gap: 6, opacity: s.aktif ? 1 : 0.55 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <strong>{s.nama}</strong>
              <span style={{ color: s.aktif ? "#ffc600" : "#b9bcc4", fontSize: 13 }}>{s.aktif ? "Aktif" : "Nonaktif"}</span>
            </div>
            {s.deskripsi && <div style={{ color: "#b9bcc4", fontSize: 14 }}>{s.deskripsi}</div>}
            <div style={{ color: "#b9bcc4", fontSize: 13 }}>Harga: {s.harga || "belum diisi"} &middot; Urutan: {s.urutan}</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
              <button onClick={() => startEdit(s)} style={smallBtn}>Ubah</button>
              <button onClick={() => toggleActive(s)} style={smallBtn}>{s.aktif ? "Nonaktifkan" : "Aktifkan"}</button>
              <button onClick={() => removeService(s)} style={{ ...smallBtn, borderColor: "#d6161c", color: "#ff6b6b" }}>Hapus</button>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}

function Centered({ children }) {
  return <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 18, color: "#b9bcc4" }}>{children}</main>;
}

const labelStyle = { display: "grid", gap: 6, fontSize: 14, color: "#b9bcc4" };
const inputStyle = { background: "#0b0b0c", border: "1px solid #33363e", color: "#fff", borderRadius: 10, padding: "10px 12px", fontSize: 16, minHeight: 44, fontFamily: "inherit" };
const primaryBtn = { background: "#d6161c", color: "#fff", border: 0, borderRadius: 10, padding: "11px 18px", fontWeight: 700, cursor: "pointer", minHeight: 44 };
const ghostBtn = { background: "transparent", border: "1px solid #6b707a", color: "#fff", borderRadius: 10, padding: "10px 16px", fontWeight: 700, cursor: "pointer", minHeight: 40 };
const smallBtn = { background: "transparent", border: "1px solid #6b707a", color: "#fff", borderRadius: 8, padding: "6px 12px", fontSize: 13, cursor: "pointer" };
