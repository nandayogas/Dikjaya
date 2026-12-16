"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { signOut, updatePassword } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { useAdmin } from "@/lib/useAdmin";

const EMPTY = {
  heroHeadline: "", heroDesc: "", tentangDesc: "",
  alamat: "", whatsapp: "", jam: "", mapsUrl: "",
};

// Ubah 08xxxx menjadi 628xxxx. Kembalikan "" kalau tidak valid.
function normalizeWa(input) {
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  return /^62[0-9]{8,13}$/.test(digits) ? digits : "";
}

export default function AdminSettings() {
  const router = useRouter();
  const state = useAdmin();
  const [form, setForm] = useState(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState({ next: "", confirm: "" });
  const [pwError, setPwError] = useState("");
  const [pwNotice, setPwNotice] = useState("");

  useEffect(() => {
    if (state === "anon") router.replace("/admin/login");
  }, [state, router]);

  useEffect(() => {
    if (state !== "ok") return;
    getDoc(doc(db, "website_settings", "landing"))
      .then((snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setForm({ ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, d[k] || ""])), whatsapp: d.whatsapp ? "0" + d.whatsapp.slice(2) : "" });
        }
      })
      .catch(() => setError("Gagal memuat pengaturan."))
      .finally(() => setLoaded(true));
  }, [state]);

  async function save(e) {
    e.preventDefault();
    setError("");
    setNotice("");

    const f = {
      heroHeadline: form.heroHeadline.trim(),
      heroDesc: form.heroDesc.trim(),
      tentangDesc: form.tentangDesc.trim(),
      alamat: form.alamat.trim(),
      jam: form.jam.trim(),
      mapsUrl: form.mapsUrl.trim(),
      whatsapp: "",
    };
    if (f.heroHeadline.length > 80) return setError("Judul hero maksimal 80 karakter.");
    if (f.heroDesc.length > 200) return setError("Deskripsi hero maksimal 200 karakter.");
    if (f.tentangDesc.length > 600) return setError("Profil bengkel maksimal 600 karakter.");
    if (f.alamat.length > 200) return setError("Alamat maksimal 200 karakter.");
    if (f.jam.length > 120) return setError("Jam operasional maksimal 120 karakter.");
    if (f.mapsUrl && !/^https:\/\/(maps\.app\.goo\.gl|www\.google\.com\/maps|goo\.gl\/maps)/.test(f.mapsUrl)) {
      return setError("Link Google Maps harus dimulai https:// dari Google Maps.");
    }
    if (form.whatsapp.trim()) {
      f.whatsapp = normalizeWa(form.whatsapp);
      if (!f.whatsapp) return setError("Nomor WhatsApp tidak valid, contoh 08xxxxxxxxxx.");
    }

    setBusy(true);
    try {
      await setDoc(doc(db, "website_settings", "landing"), { ...f, updatedAt: serverTimestamp() }, { merge: true });
      setNotice("Perubahan disimpan. Refresh landing untuk melihat hasilnya.");
    } catch (err) {
      setError("Gagal menyimpan: " + (err.code || err.message));
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(e) {
    e.preventDefault();
    setPwError("");
    setPwNotice("");
    if (pw.next.length < 6) return setPwError("Password baru minimal 6 karakter.");
    if (pw.next !== pw.confirm) return setPwError("Konfirmasi password tidak sama.");
    try {
      await updatePassword(auth.currentUser, pw.next);
      setPw({ next: "", confirm: "" });
      setPwNotice("Password berhasil diubah.");
    } catch (err) {
      if (err.code === "auth/requires-recent-login") {
        setPwError("Demi keamanan, logout lalu login lagi, kemudian ulangi.");
      } else {
        setPwError("Gagal mengubah password: " + (err.code || err.message));
      }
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
    <main style={{ maxWidth: 760, margin: "0 auto", padding: 18, display: "grid", gap: 18 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>Pengaturan</h1>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <a href="/admin/bookings" style={linkBtn}>Booking</a>
          <a href="/admin/services" style={linkBtn}>Layanan</a>
          <a href="/admin/gallery" style={linkBtn}>Galeri</a>
          <button onClick={logout} style={ghostBtn}>Logout</button>
        </div>
      </header>

      <form onSubmit={save} style={card}>
        <strong style={{ fontSize: 17 }}>Konten landing</strong>
        <p style={hint}>Kosongkan kolom yang tidak ingin diubah. Teks default di halaman akan tetap dipakai.</p>
        {!loaded && <p style={hint}>Memuat pengaturan...</p>}

        <label style={labelStyle}>
          Judul hero
          <input value={form.heroHeadline} onChange={(e) => setForm({ ...form, heroHeadline: e.target.value })} maxLength={80} placeholder="Solusi Perawatan dan Perbaikan Motor Anda." style={inputStyle} />
        </label>
        <label style={labelStyle}>
          Deskripsi hero
          <textarea value={form.heroDesc} onChange={(e) => setForm({ ...form, heroDesc: e.target.value })} maxLength={200} rows={3} style={{ ...inputStyle, resize: "vertical" }} />
        </label>
        <label style={labelStyle}>
          Profil bengkel
          <textarea value={form.tentangDesc} onChange={(e) => setForm({ ...form, tentangDesc: e.target.value })} maxLength={600} rows={4} style={{ ...inputStyle, resize: "vertical" }} />
        </label>

        <strong style={{ fontSize: 17, marginTop: 8 }}>Kontak</strong>
        <label style={labelStyle}>
          Alamat
          <textarea value={form.alamat} onChange={(e) => setForm({ ...form, alamat: e.target.value })} maxLength={200} rows={2} style={{ ...inputStyle, resize: "vertical" }} />
        </label>
        <label style={labelStyle}>
          Nomor WhatsApp
          <input value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} inputMode="tel" placeholder="08xxxxxxxxxx" maxLength={20} style={inputStyle} />
        </label>
        <label style={labelStyle}>
          Jam operasional
          <input value={form.jam} onChange={(e) => setForm({ ...form, jam: e.target.value })} maxLength={120} placeholder="Senin sampai Minggu, 08.00 sampai 17.00. Jumat libur." style={inputStyle} />
        </label>
        <label style={labelStyle}>
          Link Google Maps
          <input value={form.mapsUrl} onChange={(e) => setForm({ ...form, mapsUrl: e.target.value })} placeholder="https://maps.app.goo.gl/..." maxLength={300} style={inputStyle} />
        </label>

        {error && <p role="alert" style={errText}>{error}</p>}
        {notice && <p role="status" style={okText}>{notice}</p>}
        <button type="submit" disabled={busy || !loaded} style={{ ...primaryBtn, justifySelf: "start" }}>{busy ? "Menyimpan..." : "Simpan konten"}</button>
      </form>

      <form onSubmit={changePassword} style={card}>
        <strong style={{ fontSize: 17 }}>Ubah password</strong>
        <label style={labelStyle}>
          Password baru
          <input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" style={inputStyle} />
        </label>
        <label style={labelStyle}>
          Ulangi password baru
          <input type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" style={inputStyle} />
        </label>
        {pwError && <p role="alert" style={errText}>{pwError}</p>}
        {pwNotice && <p role="status" style={okText}>{pwNotice}</p>}
        <button type="submit" style={{ ...primaryBtn, justifySelf: "start" }}>Ubah password</button>
      </form>
    </main>
  );
}

function Centered({ children }) {
  return <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 18, color: "#b9bcc4" }}>{children}</main>;
}

const card = { background: "#1c1d21", border: "1px solid #2b2d33", borderRadius: 14, padding: 16, display: "grid", gap: 12 };
const hint = { margin: 0, color: "#b9bcc4", fontSize: 13 };
const labelStyle = { display: "grid", gap: 6, fontSize: 14, color: "#b9bcc4" };
const inputStyle = { background: "#0b0b0c", border: "1px solid #33363e", color: "#fff", borderRadius: 10, padding: "10px 12px", fontSize: 16, minHeight: 44, fontFamily: "inherit", width: "100%", boxSizing: "border-box" };
const primaryBtn = { background: "#d6161c", color: "#fff", border: 0, borderRadius: 10, padding: "11px 18px", fontWeight: 700, cursor: "pointer", minHeight: 44 };
const ghostBtn = { background: "transparent", border: "1px solid #6b707a", color: "#fff", borderRadius: 10, padding: "10px 16px", fontWeight: 700, cursor: "pointer", minHeight: 40 };
const linkBtn = { ...ghostBtn, textDecoration: "none", display: "inline-flex", alignItems: "center" };
const errText = { margin: 0, color: "#ff6b6b", fontSize: 14 };
const okText = { margin: 0, color: "#e6e8ec", fontSize: 14 };
