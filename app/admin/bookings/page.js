"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { collection, deleteDoc, doc, getDoc, onSnapshot, orderBy, query, updateDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { STATUS_LIST } from "@/lib/constants";

export default function AdminBookings() {
  const router = useRouter();
  const [state, setState] = useState("checking"); // checking | ok | denied
  const [bookings, setBookings] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let unsubBookings = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace("/admin/login");
        return;
      }
      // Cek apakah akun ini terdaftar sebagai admin.
      const adminSnap = await getDoc(doc(db, "admins", user.uid));
      if (!adminSnap.exists()) {
        setState("denied");
        await signOut(auth);
        return;
      }
      setState("ok");
      const q = query(collection(db, "bookings"), orderBy("createdAt", "desc"));
      unsubBookings = onSnapshot(
        q,
        (snap) => {
          setLoadError("");
          setBookings(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        },
        () => setLoadError("Gagal memuat booking. Coba muat ulang halaman.")
      );
    });

    return () => {
      unsubAuth();
      if (unsubBookings) unsubBookings();
    };
  }, [router]);

  async function changeStatus(id, status) {
    setBusyId(id);
    setNotice("");
    try {
      await updateDoc(doc(db, "bookings", id), { status });
      setNotice("Status diperbarui.");
    } catch {
      setNotice("Gagal memperbarui status.");
    } finally {
      setBusyId(null);
    }
  }

  async function removeBooking(id) {
    if (!window.confirm("Hapus booking ini?")) return;
    setBusyId(id);
    setNotice("");
    try {
      await deleteDoc(doc(db, "bookings", id));
      setNotice("Booking dihapus.");
    } catch {
      setNotice("Gagal menghapus booking.");
    } finally {
      setBusyId(null);
    }
  }

  async function logout() {
    await signOut(auth);
    router.replace("/admin/login");
  }

  if (state === "checking") return <Centered>Memeriksa akses...</Centered>;
  if (state === "denied") return <Centered>Akun ini tidak punya akses admin.</Centered>;

  const today = new Date().toISOString().slice(0, 10);
  const todayCount = bookings.filter((b) => b.tanggal === today).length;

  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: 18 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>Booking Servis</h1>
        <div style={{ display: "flex", gap: 10 }}><a href="/admin/services" style={{ ...ghostBtn, textDecoration: "none", display: "inline-flex", alignItems: "center" }}>Layanan</a><a href="/admin/gallery" style={{ ...ghostBtn, textDecoration: "none", display: "inline-flex", alignItems: "center" }}>Galeri</a><a href="/admin/settings" style={{ ...ghostBtn, textDecoration: "none", display: "inline-flex", alignItems: "center" }}>Pengaturan</a><button onClick={logout} style={ghostBtn}>Logout</button></div>
      </header>

      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, margin: "18px 0" }}>
        <Stat label="Total booking" value={bookings.length} />
        <Stat label="Booking hari ini" value={todayCount} />
      </section>

      {notice && <p role="status" style={{ color: "#e6e8ec", fontSize: 14 }}>{notice}</p>}
      {loadError && <p role="alert" style={{ color: "#ff6b6b" }}>{loadError}</p>}

      {bookings.length === 0 && !loadError && (
        <p style={{ color: "#b9bcc4" }}>Belum ada booking masuk.</p>
      )}

      <div style={{ display: "grid", gap: 12 }}>
        {bookings.map((b) => (
          <article key={b.id} style={{ background: "#1c1d21", border: "1px solid #2b2d33", borderRadius: 14, padding: 16, display: "grid", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 16 }}>{b.nama}</strong>
              <span style={{ color: "#e6e8ec", fontSize: 14 }}>{b.tanggal}</span>
            </div>
            <div style={{ color: "#b9bcc4", fontSize: 14, lineHeight: 1.6 }}>
              <div>WhatsApp: {b.wa}</div>
              <div>Motor: {b.motor} &middot; {b.polisi}</div>
              <div>Layanan: {b.layanan}</div>
              {b.keluhan && <div>Keluhan: {b.keluhan}</div>}
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <select
                aria-label="Ubah status"
                value={b.status}
                disabled={busyId === b.id}
                onChange={(e) => changeStatus(b.id, e.target.value)}
                style={{ ...inputStyle, minHeight: 40, width: "auto" }}
              >
                {STATUS_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <button onClick={() => removeBooking(b.id)} disabled={busyId === b.id} style={{ ...ghostBtn, borderColor: "#d6161c", color: "#ff6b6b" }}>
                Hapus
              </button>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}

function Stat({ label, value }) {
  return (
    <div style={{ background: "#1c1d21", border: "1px solid #2b2d33", borderRadius: 12, padding: 14 }}>
      <div style={{ color: "#b9bcc4", fontSize: 13 }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 800, color: "#e6e8ec" }}>{value}</div>
    </div>
  );
}

function Centered({ children }) {
  return <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 18, color: "#b9bcc4" }}>{children}</main>;
}

const inputStyle = { background: "#0b0b0c", border: "1px solid #33363e", color: "#fff", borderRadius: 10, padding: "10px 12px" };
const ghostBtn = { background: "transparent", border: "1px solid #6b707a", color: "#fff", borderRadius: 10, padding: "10px 16px", fontWeight: 700, cursor: "pointer", minHeight: 40 };
