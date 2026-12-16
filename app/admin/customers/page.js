"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query,
  serverTimestamp, updateDoc,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAdmin } from "@/lib/useAdmin";
import { AdminHeader, Centered, S } from "@/components/adminUi";

const EMPTY_C = { id: null, nama: "", wa: "", alamat: "", catatan: "" };
const EMPTY_V = { id: null, merek: "", model: "", kategori: "Matic", tahun: "", plat: "", odometer: "", noMesin: "", noRangka: "" };
const KATEGORI_MOTOR = ["Matic", "Bebek", "Sport"];

// Ubah 62xxxx atau +62xxxx menjadi 08xxxx. Kembalikan "" kalau tidak valid.
function normalizeWa(input) {
  let d = input.replace(/\D/g, "");
  if (d.startsWith("62")) d = "0" + d.slice(2);
  return /^08[0-9]{7,12}$/.test(d) ? d : "";
}

export default function AdminCustomers() {
  const router = useRouter();
  const state = useAdmin();
  const [customers, setCustomers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(null);

  const [cForm, setCForm] = useState(EMPTY_C);
  const [cError, setCError] = useState("");
  const [cNotice, setCNotice] = useState("");
  const [cBusy, setCBusy] = useState(false);

  const [vForm, setVForm] = useState(EMPTY_V);
  const [vError, setVError] = useState("");
  const [vNotice, setVNotice] = useState("");
  const [vBusy, setVBusy] = useState(false);

  useEffect(() => {
    if (state === "anon") router.replace("/admin/login");
  }, [state, router]);

  useEffect(() => {
    if (state !== "ok") return;
    const unsubC = onSnapshot(
      query(collection(db, "customers"), orderBy("nama")),
      (snap) => {
        setLoadError("");
        setCustomers(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoaded(true);
      },
      () => setLoadError("Gagal memuat pelanggan. Coba muat ulang halaman.")
    );
    const unsubV = onSnapshot(
      collection(db, "vehicles"),
      (snap) => setVehicles(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => setLoadError("Gagal memuat kendaraan. Coba muat ulang halaman.")
    );
    return () => { unsubC(); unsubV(); };
  }, [state]);

  const vehiclesByCustomer = useMemo(() => {
    const map = {};
    vehicles.forEach((v) => {
      (map[v.customerId] = map[v.customerId] || []).push(v);
    });
    return map;
  }, [vehicles]);

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return customers;
    return customers.filter(
      (c) => (c.nama || "").toLowerCase().includes(term) || (c.wa || "").includes(term)
    );
  }, [customers, search]);

  const selected = customers.find((c) => c.id === selectedId) || null;
  const selectedVehicles = selected ? vehiclesByCustomer[selected.id] || [] : [];

  // ---------- Pelanggan ----------

  async function saveCustomer(e) {
    e.preventDefault();
    setCError("");
    setCNotice("");
    const nama = cForm.nama.trim();
    const wa = normalizeWa(cForm.wa);
    const alamat = cForm.alamat.trim();
    const catatan = cForm.catatan.trim();

    if (nama.length < 3 || nama.length > 80) return setCError("Nama harus 3 sampai 80 karakter.");
    if (!wa) return setCError("Nomor WhatsApp tidak valid, contoh 08xxxxxxxxxx.");
    if (alamat.length > 200) return setCError("Alamat maksimal 200 karakter.");
    if (catatan.length > 500) return setCError("Catatan maksimal 500 karakter.");

    const data = { nama, wa, alamat, catatan };
    setCBusy(true);
    try {
      if (cForm.id) {
        await updateDoc(doc(db, "customers", cForm.id), { ...data, updatedAt: serverTimestamp() });
        setCNotice("Pelanggan diperbarui.");
      } else {
        await addDoc(collection(db, "customers"), {
          ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
        });
        setCNotice("Pelanggan ditambahkan.");
      }
      setCForm(EMPTY_C);
    } catch (err) {
      setCError("Gagal menyimpan: " + (err.code || err.message));
    } finally {
      setCBusy(false);
    }
  }

  function startEditCustomer(c) {
    setCError("");
    setCNotice("");
    setCForm({
      id: c.id,
      nama: c.nama || "",
      wa: c.wa || "",
      alamat: c.alamat || "",
      catatan: c.catatan || "",
    });
  }

  async function removeCustomer(c) {
    setCError("");
    setCNotice("");
    const count = (vehiclesByCustomer[c.id] || []).length;
    if (count > 0) {
      return setCError(`${c.nama} masih punya ${count} kendaraan. Hapus kendaraannya dulu.`);
    }
    if (!window.confirm(`Hapus pelanggan "${c.nama}"?`)) return;
    try {
      await deleteDoc(doc(db, "customers", c.id));
      if (selectedId === c.id) setSelectedId(null);
      setCNotice("Pelanggan dihapus.");
    } catch (err) {
      setCError("Gagal menghapus: " + (err.code || err.message));
    }
  }

  // ---------- Kendaraan ----------

  async function saveVehicle(e) {
    e.preventDefault();
    setVError("");
    setVNotice("");
    if (!selected) return;

    const merek = vForm.merek.trim();
    const model = vForm.model.trim();
    const plat = vForm.plat.toUpperCase().replace(/\s+/g, " ").trim();
    const tahun = Number(vForm.tahun);
    const odometer = vForm.odometer === "" ? NaN : Number(vForm.odometer);
    const noMesin = vForm.noMesin.trim();
    const noRangka = vForm.noRangka.trim();

    if (merek.length < 2 || merek.length > 40) return setVError("Merek harus 2 sampai 40 karakter.");
    if (model.length < 1 || model.length > 60) return setVError("Model wajib diisi, maksimal 60 karakter.");
    if (!KATEGORI_MOTOR.includes(vForm.kategori)) return setVError("Kategori tidak valid.");
    if (!Number.isInteger(tahun) || tahun < 1950 || tahun > 2100) return setVError("Tahun harus antara 1950 sampai 2100.");
    if (plat.length < 4 || plat.length > 12) return setVError("Nomor polisi harus 4 sampai 12 karakter.");
    if (!Number.isInteger(odometer) || odometer < 0 || odometer > 9999999) {
      return setVError("Odometer harus angka 0 sampai 9.999.999.");
    }
    if (noMesin.length > 40 || noRangka.length > 40) return setVError("No. mesin dan no. rangka maksimal 40 karakter.");

    const data = { merek, model, kategori: vForm.kategori, tahun, plat, odometer, noMesin, noRangka };
    setVBusy(true);
    try {
      if (vForm.id) {
        await updateDoc(doc(db, "vehicles", vForm.id), { ...data, updatedAt: serverTimestamp() });
        setVNotice("Kendaraan diperbarui.");
      } else {
        await addDoc(collection(db, "vehicles"), {
          ...data, customerId: selected.id, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
        });
        setVNotice("Kendaraan ditambahkan.");
      }
      setVForm(EMPTY_V);
    } catch (err) {
      setVError("Gagal menyimpan: " + (err.code || err.message));
    } finally {
      setVBusy(false);
    }
  }

  function startEditVehicle(v) {
    setVError("");
    setVNotice("");
    setVForm({
      id: v.id,
      merek: v.merek || "",
      model: v.model || "",
      kategori: v.kategori || "Matic",
      tahun: String(v.tahun ?? ""),
      plat: v.plat || "",
      odometer: String(v.odometer ?? ""),
      noMesin: v.noMesin || "",
      noRangka: v.noRangka || "",
    });
  }

  async function removeVehicle(v) {
    setVError("");
    setVNotice("");
    if (!window.confirm(`Hapus kendaraan ${v.merek} ${v.model} (${v.plat})?`)) return;
    try {
      await deleteDoc(doc(db, "vehicles", v.id));
      setVNotice("Kendaraan dihapus.");
    } catch (err) {
      setVError("Gagal menghapus: " + (err.code || err.message));
    }
  }

  if (state === "checking") return <Centered>Memeriksa akses...</Centered>;
  if (state === "denied") return <Centered>Akun ini tidak punya akses admin.</Centered>;
  if (state === "anon") return <Centered>Mengalihkan ke halaman login...</Centered>;

  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: 18, display: "grid", gap: 16 }}>
      <AdminHeader title="Pelanggan & Kendaraan" current="/admin/customers" />

      <form onSubmit={saveCustomer} style={{ ...S.card, display: "grid", gap: 12 }}>
        <strong>{cForm.id ? "Ubah pelanggan" : "Tambah pelanggan"}</strong>
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))" }}>
          <label style={S.label}>
            Nama
            <input value={cForm.nama} maxLength={80} onChange={(e) => setCForm({ ...cForm, nama: e.target.value })} style={S.input} />
          </label>
          <label style={S.label}>
            WhatsApp
            <input inputMode="tel" value={cForm.wa} placeholder="08xxxxxxxxxx" maxLength={20} onChange={(e) => setCForm({ ...cForm, wa: e.target.value })} style={S.input} />
          </label>
        </div>
        <label style={S.label}>
          Alamat (opsional)
          <input value={cForm.alamat} maxLength={200} onChange={(e) => setCForm({ ...cForm, alamat: e.target.value })} style={S.input} />
        </label>
        <label style={S.label}>
          Catatan (opsional)
          <textarea value={cForm.catatan} maxLength={500} rows={2} onChange={(e) => setCForm({ ...cForm, catatan: e.target.value })} style={{ ...S.input, resize: "vertical" }} />
        </label>
        {cError && <p role="alert" style={S.error}>{cError}</p>}
        {cNotice && <p role="status" style={S.notice}>{cNotice}</p>}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="submit" disabled={cBusy} style={S.primaryBtn}>
            {cBusy ? "Menyimpan..." : cForm.id ? "Simpan perubahan" : "Tambah pelanggan"}
          </button>
          {cForm.id && <button type="button" onClick={() => setCForm(EMPTY_C)} style={S.ghostBtn}>Batal</button>}
        </div>
      </form>

      <input placeholder="Cari nama atau nomor WhatsApp" value={search} onChange={(e) => setSearch(e.target.value)} style={S.input} />

      {loadError && <p role="alert" style={S.error}>{loadError}</p>}
      {!loaded && !loadError && <p style={S.muted}>Memuat pelanggan...</p>}
      {loaded && customers.length === 0 && (
        <p style={S.muted}>Belum ada pelanggan. Tambahkan pelanggan pertama di form atas.</p>
      )}
      {loaded && customers.length > 0 && shown.length === 0 && (
        <p style={S.muted}>Tidak ada pelanggan yang cocok dengan pencarian.</p>
      )}

      <div style={{ display: "grid", gap: 10 }}>
        {shown.map((c) => {
          const count = (vehiclesByCustomer[c.id] || []).length;
          const isOpen = selectedId === c.id;
          return (
            <article key={c.id} style={{ ...S.card, display: "grid", gap: 6, borderColor: isOpen ? "#d6161c" : "#2b2d33" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <strong>{c.nama}</strong>
                <span style={{ color: "#e6e8ec", fontSize: 13 }}>{count} kendaraan</span>
              </div>
              <div style={S.muted}>WhatsApp: {c.wa}</div>
              {c.alamat && <div style={S.muted}>Alamat: {c.alamat}</div>}
              {c.catatan && <div style={S.muted}>Catatan: {c.catatan}</div>}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                <button onClick={() => { setSelectedId(isOpen ? null : c.id); setVForm(EMPTY_V); setVError(""); setVNotice(""); }} style={S.smallBtn}>
                  {isOpen ? "Tutup kendaraan" : "Kelola kendaraan"}
                </button>
                <button onClick={() => startEditCustomer(c)} style={S.smallBtn}>Ubah</button>
                <button onClick={() => removeCustomer(c)} style={{ ...S.smallBtn, ...S.dangerBtn }}>Hapus</button>
              </div>
            </article>
          );
        })}
      </div>

      {selected && (
        <section style={{ ...S.card, display: "grid", gap: 12, borderColor: "#d6161c" }}>
          <strong>Kendaraan milik {selected.nama}</strong>

          <form onSubmit={saveVehicle} style={{ display: "grid", gap: 12 }}>
            <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))" }}>
              <label style={S.label}>
                Merek
                <input value={vForm.merek} maxLength={40} placeholder="Honda" onChange={(e) => setVForm({ ...vForm, merek: e.target.value })} style={S.input} />
              </label>
              <label style={S.label}>
                Model
                <input value={vForm.model} maxLength={60} placeholder="Beat" onChange={(e) => setVForm({ ...vForm, model: e.target.value })} style={S.input} />
              </label>
              <label style={S.label}>
                Kategori
                <select value={vForm.kategori} onChange={(e) => setVForm({ ...vForm, kategori: e.target.value })} style={S.input}>
                  {KATEGORI_MOTOR.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              </label>
              <label style={S.label}>
                Tahun produksi
                <input inputMode="numeric" value={vForm.tahun} maxLength={4} placeholder="2020" onChange={(e) => setVForm({ ...vForm, tahun: e.target.value.replace(/\D/g, "") })} style={S.input} />
              </label>
              <label style={S.label}>
                Nomor polisi
                <input value={vForm.plat} maxLength={12} placeholder="B 1234 ABC" onChange={(e) => setVForm({ ...vForm, plat: e.target.value.toUpperCase() })} style={S.input} />
              </label>
              <label style={S.label}>
                Odometer (km)
                <input inputMode="numeric" value={vForm.odometer} maxLength={7} placeholder="12000" onChange={(e) => setVForm({ ...vForm, odometer: e.target.value.replace(/\D/g, "") })} style={S.input} />
              </label>
              <label style={S.label}>
                No. mesin (opsional)
                <input value={vForm.noMesin} maxLength={40} onChange={(e) => setVForm({ ...vForm, noMesin: e.target.value })} style={S.input} />
              </label>
              <label style={S.label}>
                No. rangka (opsional)
                <input value={vForm.noRangka} maxLength={40} onChange={(e) => setVForm({ ...vForm, noRangka: e.target.value })} style={S.input} />
              </label>
            </div>
            {vError && <p role="alert" style={S.error}>{vError}</p>}
            {vNotice && <p role="status" style={S.notice}>{vNotice}</p>}
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button type="submit" disabled={vBusy} style={S.primaryBtn}>
                {vBusy ? "Menyimpan..." : vForm.id ? "Simpan kendaraan" : "Tambah kendaraan"}
              </button>
              {vForm.id && <button type="button" onClick={() => setVForm(EMPTY_V)} style={S.ghostBtn}>Batal</button>}
            </div>
          </form>

          {selectedVehicles.length === 0 && <p style={S.muted}>Belum ada kendaraan untuk pelanggan ini.</p>}

          <div style={{ display: "grid", gap: 8 }}>
            {selectedVehicles.map((v) => (
              <div key={v.id} style={{ background: "#0b0b0c", border: "1px solid #2b2d33", borderRadius: 10, padding: 12, display: "grid", gap: 4 }}>
                <strong>{v.merek} {v.model} &middot; {v.plat}</strong>
                <div style={S.muted}>
                  {v.kategori} &middot; {v.tahun} &middot; {Number(v.odometer || 0).toLocaleString("id-ID")} km
                </div>
                {(v.noMesin || v.noRangka) && (
                  <div style={S.muted}>
                    {v.noMesin && `No. mesin: ${v.noMesin}`}{v.noMesin && v.noRangka && " · "}{v.noRangka && `No. rangka: ${v.noRangka}`}
                  </div>
                )}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                  <button onClick={() => startEditVehicle(v)} style={S.smallBtn}>Ubah</button>
                  <button onClick={() => removeVehicle(v)} style={{ ...S.smallBtn, ...S.dangerBtn }}>Hapus</button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
