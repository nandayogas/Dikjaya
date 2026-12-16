"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, orderBy, query,
  serverTimestamp, updateDoc, where,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAdmin } from "@/lib/useAdmin";
import { STATUS_LIST } from "@/lib/constants";
import { AdminHeader, Centered, S } from "@/components/adminUi";

const KATEGORI = ["Matic", "Bebek", "Sport"];
const EMPTY_CONV = { open: false, kategori: "Matic", tahun: "", odometer: "", busy: false, error: "", notice: "" };

// Nomor WA ke format 08xxxx. Kosong kalau tidak valid.
function normalizeWa(input) {
  let d = String(input || "").replace(/\D/g, "");
  if (d.startsWith("62")) d = "0" + d.slice(2);
  return /^08[0-9]{7,12}$/.test(d) ? d : "";
}

function ymdWib(date = new Date()) {
  return date.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
}

// Memecah "Honda Vario" jadi merek "Honda" dan model "Vario".
function pecahMotor(motor) {
  const bersih = String(motor || "").trim();
  const bagian = bersih.split(/\s+/);
  let merek = bagian[0] || "";
  let model = bagian.slice(1).join(" ");
  if (merek.length < 2) { merek = bersih; model = ""; }
  return { merek: merek.slice(0, 40), model: (model || "-").slice(0, 60) };
}

export default function AdminBookings() {
  const router = useRouter();
  const state = useAdmin();
  const [bookings, setBookings] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState("");
  const [conv, setConv] = useState({});
  const today = useMemo(() => ymdWib(), []);

  useEffect(() => {
    if (state === "anon") router.replace("/admin/login");
  }, [state, router]);

  useEffect(() => {
    if (state !== "ok") return;
    return onSnapshot(
      query(collection(db, "bookings"), orderBy("createdAt", "desc")),
      (snap) => {
        setLoadError("");
        setBookings(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      },
      () => setLoadError("Gagal memuat booking. Coba muat ulang halaman.")
    );
  }, [state]);

  const todayCount = bookings.filter((b) => b.tanggal === today).length;

  function getC(id) { return conv[id] || EMPTY_CONV; }
  function setC(id, patch) {
    setConv((c) => ({ ...c, [id]: { ...(c[id] || EMPTY_CONV), ...patch } }));
  }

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

  // Dari booking ke pelanggan + kendaraan. Data diambil dari booking, admin hanya isi yang belum ada.
  async function jadikanPelanggan(b) {
    const c = getC(b.id);
    const wa = normalizeWa(b.wa);
    const plat = String(b.polisi || "").toUpperCase().replace(/\s+/g, " ").trim();
    const tahun = Number(c.tahun);
    const odometer = c.odometer === "" ? 0 : Number(c.odometer);

    if (!wa) return setC(b.id, { error: "Nomor WhatsApp booking tidak valid." });
    if (plat.length < 4 || plat.length > 12) return setC(b.id, { error: "Nomor polisi tidak valid." });
    if (!KATEGORI.includes(c.kategori)) return setC(b.id, { error: "Pilih kategori motor." });
    if (!Number.isInteger(tahun) || tahun < 1950 || tahun > 2100) {
      return setC(b.id, { error: "Isi tahun produksi (1950 sampai 2100)." });
    }
    if (!Number.isInteger(odometer) || odometer < 0 || odometer > 9999999) {
      return setC(b.id, { error: "Odometer harus angka 0 atau lebih." });
    }

    setC(b.id, { busy: true, error: "", notice: "" });
    try {
      // 1. Cek pelanggan yang sudah ada dengan nomor WA yang sama.
      const custSnap = await getDocs(query(collection(db, "customers"), where("wa", "==", wa)));
      const existingCustomerId = custSnap.empty ? null : custSnap.docs[0].id;

      // 2. Cek plat sebelum membuat apa pun, supaya tidak ada data setengah jadi.
      const vehSnap = await getDocs(query(collection(db, "vehicles"), where("plat", "==", plat)));
      if (!vehSnap.empty) {
        const milik = vehSnap.docs[0].data().customerId;
        if (existingCustomerId && milik === existingCustomerId) {
          return setC(b.id, { busy: false, notice: "Kendaraan dengan plat ini sudah ada di pelanggan ini." });
        }
        return setC(b.id, { busy: false, error: "Plat ini sudah terdaftar atas pelanggan lain. Cek di menu Pelanggan." });
      }

      // 3. Buat pelanggan kalau belum ada, lalu kendaraannya.
      let customerId = existingCustomerId;
      let pelangganBaru = false;
      if (!customerId) {
        const nama = String(b.nama || "").trim();
        if (nama.length < 3 || nama.length > 80) {
          return setC(b.id, { busy: false, error: "Nama di booking harus 3 sampai 80 karakter." });
        }
        const ref = await addDoc(collection(db, "customers"), {
          nama, wa, alamat: "", catatan: "", createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
        });
        customerId = ref.id;
        pelangganBaru = true;
      }

      const { merek, model } = pecahMotor(b.motor);
      await addDoc(collection(db, "vehicles"), {
        customerId, merek, model, kategori: c.kategori, tahun, plat, odometer,
        noMesin: "", noRangka: "", createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });

      setC(b.id, {
        busy: false,
        open: false,
        notice: pelangganBaru
          ? "Pelanggan dan kendaraan dibuat. Lihat di menu Pelanggan."
          : "Kendaraan ditambahkan ke pelanggan yang sudah ada.",
      });
    } catch (err) {
      setC(b.id, { busy: false, error: "Gagal membuat pelanggan: " + (err.code || err.message) });
    }
  }

  if (state === "checking") return <Centered>Memeriksa akses...</Centered>;
  if (state === "denied") return <Centered>Akun ini tidak punya akses admin.</Centered>;
  if (state === "anon") return <Centered>Mengalihkan ke halaman login...</Centered>;

  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: 18, display: "grid", gap: 16 }}>
      <AdminHeader title="Booking Servis" />

      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12 }}>
        <div style={{ ...S.card, padding: 14 }}>
          <div style={S.muted}>Total booking</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: "#e8eaee" }}>{bookings.length}</div>
        </div>
        <div style={{ ...S.card, padding: 14 }}>
          <div style={S.muted}>Booking hari ini</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: "#e8eaee" }}>{todayCount}</div>
        </div>
      </section>

      {notice && <p role="status" style={S.notice}>{notice}</p>}
      {loadError && <p role="alert" style={S.error}>{loadError}</p>}
      {bookings.length === 0 && !loadError && <p style={S.muted}>Belum ada booking masuk.</p>}

      <div style={{ display: "grid", gap: 12 }}>
        {bookings.map((b) => {
          const c = getC(b.id);
          const bisaJadikan = b.status !== "Dibatalkan";
          return (
            <article key={b.id} style={{ ...S.card, display: "grid", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <strong style={{ fontSize: 16 }}>{b.nama}</strong>
                <span style={{ color: "#b9bcc4", fontSize: 14 }}>{b.tanggal}</span>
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
                  style={{ ...S.input, minHeight: 40, width: "auto" }}
                >
                  {STATUS_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                {bisaJadikan && (
                  <button onClick={() => setC(b.id, { open: !c.open, error: "", notice: "" })} style={S.smallBtn}>
                    {c.open ? "Tutup" : "Jadikan pelanggan"}
                  </button>
                )}
                <button onClick={() => removeBooking(b.id)} disabled={busyId === b.id} style={{ ...S.smallBtn, ...S.dangerBtn }}>
                  Hapus
                </button>
              </div>

              {c.notice && <p role="status" style={S.notice}>{c.notice}</p>}

              {c.open && (
                <div style={{ borderTop: "1px solid #2b2d33", paddingTop: 10, display: "grid", gap: 10 }}>
                  <p style={S.hint}>Nama, WhatsApp, motor, dan plat diambil dari booking. Isi yang belum ada di sini.</p>
                  <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))" }}>
                    <label style={S.label}>
                      Kategori motor
                      <select value={c.kategori} onChange={(e) => setC(b.id, { kategori: e.target.value })} style={S.input}>
                        {KATEGORI.map((k) => <option key={k} value={k}>{k}</option>)}
                      </select>
                    </label>
                    <label style={S.label}>
                      Tahun produksi
                      <input inputMode="numeric" value={c.tahun} maxLength={4} placeholder="2020"
                        onChange={(e) => setC(b.id, { tahun: e.target.value.replace(/\D/g, "") })} style={S.input} />
                    </label>
                    <label style={S.label}>
                      Odometer (km)
                      <input inputMode="numeric" value={c.odometer} maxLength={7} placeholder="0"
                        onChange={(e) => setC(b.id, { odometer: e.target.value.replace(/\D/g, "") })} style={S.input} />
                    </label>
                  </div>
                  {c.error && <p role="alert" style={S.error}>{c.error}</p>}
                  <div>
                    <button onClick={() => jadikanPelanggan(b)} disabled={c.busy} style={S.primaryBtn}>
                      {c.busy ? "Menyimpan..." : "Simpan jadi pelanggan"}
                    </button>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </main>
  );
}
