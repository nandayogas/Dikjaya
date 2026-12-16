"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  getDownloadURL, ref as sref, uploadBytes, deleteObject,
} from "firebase/storage";
import {
  onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, deleteDoc as removeDoc,
  collection as fsCollection, doc as fsDoc,
} from "firebase/firestore";
import { signOut } from "firebase/auth";
import { auth, db, storage } from "@/lib/firebase";
import { useAdmin } from "@/lib/useAdmin";

const MAX_SIDE = 1600;
const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

// Perkecil foto di browser sebelum diunggah, supaya foto HP yang besar tetap bisa dipakai.
function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Foto gagal diproses"))), "image/jpeg", 0.85);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Foto tidak bisa dibaca"));
    };
    img.src = url;
  });
}

const EMPTY = { keterangan: "", urutan: "" };

export default function AdminGallery() {
  const router = useRouter();
  const state = useAdmin();
  const [items, setItems] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);

  useEffect(() => {
    if (state === "anon") router.replace("/admin/login");
  }, [state, router]);

  useEffect(() => {
    if (state !== "ok") return;
    const q = query(fsCollection(db, "gallery"), orderBy("urutan"));
    return onSnapshot(
      q,
      (snap) => {
        setLoadError("");
        setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      },
      () => setLoadError("Gagal memuat galeri. Coba muat ulang halaman.")
    );
  }, [state]);

  async function upload(e) {
    e.preventDefault();
    setFormError("");
    setNotice("");
    if (!file) return setFormError("Pilih foto terlebih dahulu.");
    if (!ALLOWED.includes(file.type)) return setFormError("Format foto harus JPG, PNG, atau WebP.");
    const keterangan = form.keterangan.trim();
    if (keterangan.length > 120) return setFormError("Keterangan maksimal 120 karakter.");
    const urutan = Number(form.urutan === "" ? (items.length + 1) * 10 : form.urutan);
    if (!Number.isInteger(urutan) || urutan < 0 || urutan > 9999) return setFormError("Urutan harus angka 0 sampai 9999.");

    setBusy(true);
    try {
      const blob = await resizeImage(file);
      const id = fsDoc(fsCollection(db, "gallery")).id;
      const path = `public/gallery/${id}.jpg`;
      await uploadBytes(sref(storage, path), blob, { contentType: "image/jpeg" });
      const url = await getDownloadURL(sref(storage, path));
      await setDoc(fsDoc(db, "gallery", id), {
        url, path, keterangan, urutan, aktif: true, createdAt: serverTimestamp(),
      });
      setForm(EMPTY);
      setFile(null);
      setNotice("Foto berhasil ditambahkan.");
    } catch (err) {
      setFormError("Gagal mengunggah: " + (err.code || err.message));
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(item) {
    setFormError("");
    setNotice("");
    const urutan = Number(editing.urutan);
    if (!Number.isInteger(urutan) || urutan < 0 || urutan > 9999) return setFormError("Urutan harus angka 0 sampai 9999.");
    if (editing.keterangan.trim().length > 120) return setFormError("Keterangan maksimal 120 karakter.");
    try {
      await updateDoc(fsDoc(db, "gallery", item.id), {
        keterangan: editing.keterangan.trim(), urutan, updatedAt: serverTimestamp(),
      });
      setEditing(null);
      setNotice("Foto diperbarui.");
    } catch (err) {
      setFormError("Gagal menyimpan: " + (err.code || err.message));
    }
  }

  async function toggleActive(item) {
    setNotice("");
    try {
      await updateDoc(fsDoc(db, "gallery", item.id), { aktif: !item.aktif, updatedAt: serverTimestamp() });
    } catch (err) {
      setFormError("Gagal mengubah status: " + (err.code || err.message));
    }
  }

  async function removePhoto(item) {
    if (!window.confirm("Hapus foto ini?")) return;
    setNotice("");
    try {
      if (item.path) {
        await deleteObject(sref(storage, item.path)).catch(() => {});
      }
      await removeDoc(fsDoc(db, "gallery", item.id));
      setNotice("Foto dihapus.");
    } catch (err) {
      setFormError("Gagal menghapus: " + (err.code || err.message));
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
        <h1 style={{ margin: 0, fontSize: 22 }}>Galeri</h1>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <a href="/admin/bookings" style={linkBtn}>Booking</a>
          <a href="/admin/services" style={linkBtn}>Layanan</a>
          <button onClick={logout} style={ghostBtn}>Logout</button>
        </div>
      </header>

      <form onSubmit={upload} style={{ background: "#1c1d21", border: "1px solid #2b2d33", borderRadius: 14, padding: 16, margin: "18px 0", display: "grid", gap: 12 }}>
        <strong>Tambah foto</strong>
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files[0] || null)} style={{ color: "#b9bcc4" }} />
        <label style={labelStyle}>
          Keterangan (boleh kosong)
          <input value={form.keterangan} onChange={(e) => setForm({ ...form, keterangan: e.target.value })} maxLength={120} placeholder="Contoh: Area servis" style={inputStyle} />
        </label>
        <label style={labelStyle}>
          Urutan tampil
          <input value={form.urutan} onChange={(e) => setForm({ ...form, urutan: e.target.value.replace(/\D/g, "") })} inputMode="numeric" placeholder="Kosong = otomatis" maxLength={4} style={inputStyle} />
        </label>
        {formError && <p role="alert" style={{ margin: 0, color: "#ff6b6b", fontSize: 14 }}>{formError}</p>}
        {notice && <p role="status" style={{ margin: 0, color: "#ffc600", fontSize: 14 }}>{notice}</p>}
        <button type="submit" disabled={busy} style={{ ...primaryBtn, justifySelf: "start" }}>{busy ? "Mengunggah..." : "Unggah foto"}</button>
      </form>

      {loadError && <p role="alert" style={{ color: "#ff6b6b" }}>{loadError}</p>}
      {items.length === 0 && !loadError && <p style={{ color: "#b9bcc4" }}>Belum ada foto di galeri.</p>}

      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))" }}>
        {items.map((item) => (
          <article key={item.id} style={{ background: "#1c1d21", border: "1px solid #2b2d33", borderRadius: 14, overflow: "hidden", opacity: item.aktif ? 1 : 0.5 }}>
            <img src={item.url} alt={item.keterangan || "Foto bengkel"} style={{ width: "100%", aspectRatio: "1", objectFit: "cover", display: "block" }} />
            <div style={{ padding: 10, display: "grid", gap: 6 }}>
              <div style={{ fontSize: 14 }}>{item.keterangan || <span style={{ color: "#6b707a" }}>Tanpa keterangan</span>}</div>
              <div style={{ fontSize: 12, color: "#b9bcc4" }}>Urutan: {item.urutan} &middot; {item.aktif ? "Tampil" : "Disembunyikan"}</div>
              {editing && editing.id === item.id ? (
                <div style={{ display: "grid", gap: 6 }}>
                  <input value={editing.keterangan} onChange={(e) => setEditing({ ...editing, keterangan: e.target.value })} maxLength={120} style={inputStyle} />
                  <input value={editing.urutan} onChange={(e) => setEditing({ ...editing, urutan: e.target.value.replace(/\D/g, "") })} inputMode="numeric" maxLength={4} style={inputStyle} />
                  <div style={{ display: "flex", gap: 6 }}>
                    <button onClick={() => saveEdit(item)} style={smallBtn}>Simpan</button>
                    <button onClick={() => setEditing(null)} style={smallBtn}>Batal</button>
                  </div>
                </div>
              ) : (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button onClick={() => setEditing({ id: item.id, keterangan: item.keterangan || "", urutan: String(item.urutan ?? "") })} style={smallBtn}>Ubah</button>
                  <button onClick={() => toggleActive(item)} style={smallBtn}>{item.aktif ? "Sembunyikan" : "Tampilkan"}</button>
                  <button onClick={() => removePhoto(item)} style={{ ...smallBtn, borderColor: "#d6161c", color: "#ff6b6b" }}>Hapus</button>
                </div>
              )}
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
const inputStyle = { background: "#0b0b0c", border: "1px solid #33363e", color: "#fff", borderRadius: 10, padding: "10px 12px", fontSize: 16, minHeight: 44, fontFamily: "inherit", width: "100%", boxSizing: "border-box" };
const primaryBtn = { background: "#d6161c", color: "#fff", border: 0, borderRadius: 10, padding: "11px 18px", fontWeight: 700, cursor: "pointer", minHeight: 44 };
const ghostBtn = { background: "transparent", border: "1px solid #6b707a", color: "#fff", borderRadius: 10, padding: "10px 16px", fontWeight: 700, cursor: "pointer", minHeight: 40 };
const linkBtn = { ...ghostBtn, textDecoration: "none", display: "inline-flex", alignItems: "center" };
const smallBtn = { background: "transparent", border: "1px solid #6b707a", color: "#fff", borderRadius: 8, padding: "6px 10px", fontSize: 13, cursor: "pointer" };
