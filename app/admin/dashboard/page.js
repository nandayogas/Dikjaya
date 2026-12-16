"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Timestamp, collection, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAdmin } from "@/lib/useAdmin";
import { hitungTotal } from "@/lib/workOrder";
import { AdminHeader, Centered, S } from "@/components/adminUi";

const TZ = "Asia/Jakarta";

// Status work order yang masih dikerjakan (belum selesai dan belum lunas).
const STATUS_AKTIF = ["Menunggu", "Inspeksi", "Menunggu Persetujuan", "Dikerjakan", "Menunggu Sparepart", "Inspeksi Akhir"];

const rupiah = (n) => "Rp " + Number(n || 0).toLocaleString("id-ID");

// Tanggal hari ini di WIB dalam format YYYY-MM-DD (sama dengan kolom tanggal di booking).
function ymdWib(date = new Date()) {
  return date.toLocaleDateString("en-CA", { timeZone: TZ });
}

// Awal hari dan awal bulan dalam WIB, sebagai Date.
function awalHariWib(ymd) {
  return new Date(`${ymd}T00:00:00+07:00`);
}
function awalBulanWib(ymd) {
  return new Date(`${ymd.slice(0, 7)}-01T00:00:00+07:00`);
}

export default function AdminDashboard() {
  const router = useRouter();
  const state = useAdmin();
  const today = useMemo(() => ymdWib(), []);

  const [countCust, setCountCust] = useState(null);
  const [countVeh, setCountVeh] = useState(null);
  const [orders, setOrders] = useState([]);
  const [ordersLoaded, setOrdersLoaded] = useState(false);
  const [bookingHari, setBookingHari] = useState([]);
  const [invHari, setInvHari] = useState([]);
  const [invBulan, setInvBulan] = useState([]);
  const [invTerbaru, setInvTerbaru] = useState([]);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (state === "anon") router.replace("/admin/login");
  }, [state, router]);

  useEffect(() => {
    if (state !== "ok") return;
    const failed = () => setLoadError("Sebagian data gagal dimuat. Coba muat ulang halaman.");
    const unsubs = [
      onSnapshot(collection(db, "customers"), (s) => setCountCust(s.size), failed),
      onSnapshot(collection(db, "vehicles"), (s) => setCountVeh(s.size), failed),
      onSnapshot(
        collection(db, "workOrders"),
        (s) => {
          setOrders(s.docs.map((d) => ({ id: d.id, ...d.data() })));
          setOrdersLoaded(true);
        },
        failed
      ),
      onSnapshot(
        query(collection(db, "bookings"), where("tanggal", "==", today)),
        (s) => setBookingHari(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
        failed
      ),
      onSnapshot(
        query(collection(db, "invoices"), where("createdAt", ">=", Timestamp.fromDate(awalHariWib(today)))),
        (s) => setInvHari(s.docs.map((d) => d.data())),
        failed
      ),
      onSnapshot(
        query(collection(db, "invoices"), where("createdAt", ">=", Timestamp.fromDate(awalBulanWib(today)))),
        (s) => setInvBulan(s.docs.map((d) => d.data())),
        failed
      ),
      onSnapshot(
        query(collection(db, "invoices"), orderBy("createdAt", "desc"), limit(5)),
        (s) => setInvTerbaru(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
        failed
      ),
    ];
    return () => unsubs.forEach((u) => u());
  }, [state, today]);

  const stats = useMemo(() => {
    const sum = (list) => list.reduce((a, i) => a + (Number(i.total) || 0), 0);
    const aktif = orders.filter((o) => STATUS_AKTIF.includes(o.status));
    const selesai = orders.filter((o) => o.status === "Selesai" || o.status === "Lunas");
    const belumBayar = orders.filter((o) => o.status === "Selesai");
    const piutang = belumBayar.reduce((a, o) => a + hitungTotal(o.items).disetujui, 0);
    return {
      omzetHari: sum(invHari),
      omzetBulan: sum(invBulan),
      sedangDiservis: aktif.length,
      servisSelesai: selesai.length,
      belumBayar: belumBayar.length,
      piutang,
      aktifList: aktif.slice(0, 8),
    };
  }, [orders, invHari, invBulan]);

  if (state === "checking") return <Centered>Memeriksa akses...</Centered>;
  if (state === "denied") return <Centered>Akun ini tidak punya akses admin.</Centered>;
  if (state === "anon") return <Centered>Mengalihkan ke halaman login...</Centered>;

  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: 18, display: "grid", gap: 18 }}>
      <AdminHeader title="Dashboard" current="/admin/dashboard" />

      {loadError && <p role="alert" style={S.error}>{loadError}</p>}

      <section style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))" }}>
        <Stat label="Total pelanggan" value={countCust ?? "..."} />
        <Stat label="Total kendaraan" value={countVeh ?? "..."} />
        <Stat label="Booking hari ini" value={bookingHari.length} />
        <Stat label="Sedang diservis" value={ordersLoaded ? stats.sedangDiservis : "..."} />
        <Stat label="Servis selesai" value={ordersLoaded ? stats.servisSelesai : "..."} />
        <Stat label="Omzet hari ini" value={rupiah(stats.omzetHari)} small />
        <Stat label="Omzet bulan ini" value={rupiah(stats.omzetBulan)} small />
        <Stat
          label="Belum dibayar (perkiraan)"
          value={rupiah(stats.piutang)}
          hint={`${stats.belumBayar} work order selesai`}
          small
        />
      </section>

      <section style={{ ...S.card, display: "grid", gap: 10 }}>
        <strong>Booking hari ini</strong>
        {bookingHari.length === 0 && <p style={S.muted}>Belum ada booking untuk hari ini.</p>}
        {bookingHari.map((b) => (
          <div key={b.id} style={{ borderTop: "1px solid #2b2d33", paddingTop: 8, fontSize: 14 }}>
            <span style={{ color: "#fff" }}>{b.nama}</span> &middot; {b.motor} &middot; {b.polisi}
            <div style={S.muted}>{b.layanan} &middot; {b.status}</div>
          </div>
        ))}
      </section>

      <section style={{ ...S.card, display: "grid", gap: 10 }}>
        <strong>Work order yang sedang berjalan</strong>
        {ordersLoaded && stats.aktifList.length === 0 && <p style={S.muted}>Tidak ada work order yang sedang berjalan.</p>}
        {stats.aktifList.map((o) => (
          <div key={o.id} style={{ borderTop: "1px solid #2b2d33", paddingTop: 8, fontSize: 14, display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <span style={{ color: "#fff" }}>{o.nomor}</span>
            <span style={{ color: "#ffc600" }}>{o.status}</span>
          </div>
        ))}
        <a href="/admin/workorders" style={{ ...S.linkBtn, justifySelf: "start" }}>Lihat semua work order</a>
      </section>

      <section style={{ ...S.card, display: "grid", gap: 10 }}>
        <strong>Invoice terbaru</strong>
        {invTerbaru.length === 0 && <p style={S.muted}>Belum ada invoice.</p>}
        {invTerbaru.map((i) => (
          <div key={i.id} style={{ borderTop: "1px solid #2b2d33", paddingTop: 8, fontSize: 14, display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <span>
              <span style={{ color: "#fff" }}>{i.nomor}</span> &middot; {i.customer?.nama}
            </span>
            <span style={{ color: "#fff" }}>{rupiah(i.total)}</span>
          </div>
        ))}
        <a href="/admin/invoices" style={{ ...S.linkBtn, justifySelf: "start" }}>Lihat semua invoice</a>
      </section>
    </main>
  );
}

function Stat({ label, value, hint, small }) {
  return (
    <div style={{ ...S.card, padding: 14, display: "grid", gap: 4 }}>
      <div style={{ color: "#b9bcc4", fontSize: 13 }}>{label}</div>
      <div style={{ fontSize: small ? 18 : 26, fontWeight: 800, color: "#ffc600" }}>{value}</div>
      {hint && <div style={{ color: "#b9bcc4", fontSize: 12 }}>{hint}</div>}
    </div>
  );
}
