"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  collection, deleteDoc, doc, getDoc, onSnapshot, orderBy, query,
  serverTimestamp, setDoc, updateDoc,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAdmin } from "@/lib/useAdmin";
import { STATUS_WO, STATUS_WO_TERKUNCI, buatNomorWO, hitungTotal } from "@/lib/workOrder";
import { AdminHeader, Centered, S } from "@/components/adminUi";
import { callWorker } from "@/lib/workerClient";
import { METODE_BAYAR, STATUS_SIAP_INVOICE } from "@/lib/invoice";

const rupiah = (n) => "Rp " + Number(n || 0).toLocaleString("id-ID");
const idItem = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const EMPTY_FORM = { customerId: "", vehicleId: "", keluhan: "" };
const EMPTY_DRAFT = { paketId: "", partId: "", qtyPart: "1", tNama: "", tHarga: "", tSetuju: false };

export default function AdminWorkOrders() {
  const router = useRouter();
  const state = useAdmin();
  const [orders, setOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [packages, setPackages] = useState([]);
  const [parts, setParts] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [draftError, setDraftError] = useState("");
  const [finalId, setFinalId] = useState(null);
  const [finalForm, setFinalForm] = useState({ diskon: "0", metode: "Tunai", dibayar: "", mekanik: "", advisor: "", garansi: "" });
  const [finalError, setFinalError] = useState("");
  const [finalBusy, setFinalBusy] = useState(false);

  useEffect(() => {
    if (state === "anon") router.replace("/admin/login");
  }, [state, router]);

  useEffect(() => {
    if (state !== "ok") return;
    const failed = () => setLoadError("Gagal memuat data. Coba muat ulang halaman.");
    const unsubs = [
      onSnapshot(query(collection(db, "workOrders"), orderBy("createdAt", "desc")), (snap) => {
        setLoadError("");
        setOrders(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoaded(true);
      }, failed),
      onSnapshot(collection(db, "customers"), (snap) =>
        setCustomers(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), failed),
      onSnapshot(collection(db, "vehicles"), (snap) =>
        setVehicles(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), failed),
      onSnapshot(collection(db, "servicePackages"), (snap) =>
        setPackages(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.aktif)), failed),
      onSnapshot(collection(db, "spareparts"), (snap) =>
        setParts(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.aktif)), failed),
    ];
    return () => unsubs.forEach((u) => u());
  }, [state]);

  const customerById = useMemo(() => Object.fromEntries(customers.map((c) => [c.id, c])), [customers]);
  const vehicleById = useMemo(() => Object.fromEntries(vehicles.map((v) => [v.id, v])), [vehicles]);
  const vehiclesOfForm = vehicles.filter((v) => v.customerId === form.customerId);
  const vehiclesOfCustomer = (cid) => vehicles.filter((v) => v.customerId === cid);

  // ---------- Buat work order ----------

  async function createOrder(e) {
    e.preventDefault();
    setFormError("");
    setNotice("");
    if (!form.customerId) return setFormError("Pilih pelanggan.");
    if (!form.vehicleId) return setFormError("Pilih kendaraan.");
    const keluhan = form.keluhan.trim();
    if (keluhan.length > 500) return setFormError("Keluhan maksimal 500 karakter.");

    setBusy(true);
    try {
      // Cari nomor yang belum dipakai. Nomor dijadikan ID dokumen, jadi tidak mungkin dobel.
      let nomor = "";
      for (let i = 0; i < 5; i++) {
        const candidate = buatNomorWO();
        const existing = await getDoc(doc(db, "workOrders", candidate));
        if (!existing.exists()) { nomor = candidate; break; }
      }
      if (!nomor) throw new Error("Gagal membuat nomor unik, coba lagi.");

      await setDoc(doc(db, "workOrders", nomor), {
        nomor,
        customerId: form.customerId,
        vehicleId: form.vehicleId,
        keluhan,
        status: "Menunggu",
        items: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNotice(`Work order ${nomor} dibuat.`);
      setForm(EMPTY_FORM);
      setOpenId(nomor);
    } catch (err) {
      setFormError("Gagal membuat work order: " + (err.code || err.message));
    } finally {
      setBusy(false);
    }
  }

  // ---------- Status ----------

  async function changeStatus(o, status) {
    setNotice("");
    try {
      await updateDoc(doc(db, "workOrders", o.id), { status, updatedAt: serverTimestamp() });
    } catch (err) {
      setNotice("Gagal mengubah status: " + (err.code || err.message));
    }
  }

  async function removeOrder(o) {
    if (!window.confirm(`Hapus work order ${o.nomor}?`)) return;
    try {
      await deleteDoc(doc(db, "workOrders", o.id));
      if (openId === o.id) setOpenId(null);
    } catch (err) {
      setNotice("Gagal menghapus: " + (err.code || err.message));
    }
  }

  // ---------- Item pekerjaan ----------

  async function saveItems(o, items) {
    setNotice("");
    try {
      await updateDoc(doc(db, "workOrders", o.id), { items, updatedAt: serverTimestamp() });
    } catch (err) {
      setNotice("Gagal menyimpan item: " + (err.code || err.message));
    }
  }

  function addPaket(o) {
    const p = packages.find((x) => x.id === draft.paketId);
    if (!p) return setDraftError("Pilih paket dulu.");
    if ((o.items || []).some((it) => it.tipe === "paket" && it.refId === p.id)) {
      return setDraftError("Paket ini sudah ada di work order.");
    }
    setDraftError("");
    saveItems(o, [...(o.items || []), {
      uid: idItem(), tipe: "paket", refId: p.id, nama: p.nama,
      harga: Number(p.hargaDasar) || 0, qty: 1, disetujui: true,
    }]);
    setDraft({ ...draft, paketId: "" });
  }

  function addSparepart(o) {
    const p = parts.find((x) => x.id === draft.partId);
    const qty = Number(draft.qtyPart);
    if (!p) return setDraftError("Pilih sparepart dulu.");
    if (!Number.isInteger(qty) || qty < 1) return setDraftError("Jumlah harus bilangan bulat, minimal 1.");
    setDraftError("");
    saveItems(o, [...(o.items || []), {
      uid: idItem(), tipe: "sparepart", refId: p.id, nama: p.nama,
      harga: Number(p.hargaJual) || 0, qty, disetujui: true,
    }]);
    if (qty > Number(p.stok)) setNotice(`Peringatan: stok ${p.nama} hanya ${p.stok}. Stok dipotong saat invoice dibuat.`);
    setDraft({ ...draft, partId: "", qtyPart: "1" });
  }

  function addTambahan(o) {
    const nama = draft.tNama.trim();
    const harga = draft.tHarga === "" ? NaN : Number(draft.tHarga);
    if (nama.length < 3 || nama.length > 120) return setDraftError("Nama pekerjaan tambahan harus 3 sampai 120 karakter.");
    if (!Number.isInteger(harga) || harga < 0 || harga > 100000000) return setDraftError("Harga harus angka bulat.");
    setDraftError("");
    saveItems(o, [...(o.items || []), {
      uid: idItem(), tipe: "tambahan", refId: null, nama, harga, qty: 1,
      disetujui: draft.tSetuju, disetujuiAt: draft.tSetuju ? new Date().toISOString() : null,
    }]);
    setDraft({ ...draft, tNama: "", tHarga: "", tSetuju: false });
  }

  function toggleSetuju(o, uid) {
    saveItems(o, (o.items || []).map((it) =>
      it.uid === uid
        ? { ...it, disetujui: !it.disetujui, disetujuiAt: !it.disetujui ? new Date().toISOString() : null }
        : it
    ));
  }

  function removeItem(o, uid) {
    saveItems(o, (o.items || []).filter((it) => it.uid !== uid));
  }

  // Server menghitung ulang semua harga. Angka di sini hanya untuk pengisian form.
  async function finalize(o, total) {
    setFinalError("");
    const diskon = Number(finalForm.diskon || 0);
    const dibayar = Number(finalForm.dibayar || 0);
    if (!Number.isInteger(diskon) || diskon < 0) return setFinalError("Diskon harus angka bulat, 0 atau lebih.");
    if (diskon > total.disetujui) return setFinalError("Diskon lebih besar dari subtotal.");
    if (!Number.isInteger(dibayar) || dibayar < 0) return setFinalError("Jumlah bayar harus angka bulat.");
    if (dibayar < total.disetujui - diskon) return setFinalError("Pembayaran belum cukup untuk melunasi total.");
    if (!window.confirm(`Buat invoice untuk ${o.nomor}? Stok sparepart akan dikurangi dan work order ditutup.`)) return;

    setFinalBusy(true);
    try {
      const res = await callWorker("/invoices/finalize", {
        workOrderId: o.nomor,
        diskon,
        dibayar,
        metode: finalForm.metode,
        mekanik: finalForm.mekanik.trim(),
        advisor: finalForm.advisor.trim(),
        garansi: finalForm.garansi.trim(),
      });
      setNotice(res.alreadyFinal
        ? `Work order ini sudah punya invoice ${res.invoiceId}.`
        : `Invoice ${res.invoiceId} dibuat. Lihat di menu Invoice untuk mencetak.`);
      setFinalId(null);
    } catch (err) {
      setFinalError(err.message);
    } finally {
      setFinalBusy(false);
    }
  }

  if (state === "checking") return <Centered>Memeriksa akses...</Centered>;
  if (state === "denied") return <Centered>Akun ini tidak punya akses admin.</Centered>;
  if (state === "anon") return <Centered>Mengalihkan ke halaman login...</Centered>;

  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: 18, display: "grid", gap: 16 }}>
      <AdminHeader title="Work Order" current="/admin/workorders" />

      <form onSubmit={createOrder} style={{ ...S.card, display: "grid", gap: 12 }}>
        <strong>Buat work order baru</strong>
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))" }}>
          <label style={S.label}>
            Pelanggan
            <select value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value, vehicleId: "" })} style={S.input}>
              <option value="">Pilih pelanggan</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.nama}</option>)}
            </select>
          </label>
          <label style={S.label}>
            Kendaraan
            <select value={form.vehicleId} disabled={!form.customerId} onChange={(e) => setForm({ ...form, vehicleId: e.target.value })} style={S.input}>
              <option value="">{form.customerId ? (vehiclesOfForm.length ? "Pilih kendaraan" : "Pelanggan ini belum punya kendaraan") : "Pilih pelanggan dulu"}</option>
              {vehiclesOfForm.map((v) => <option key={v.id} value={v.id}>{v.merek} {v.model} · {v.plat}</option>)}
            </select>
          </label>
        </div>
        <label style={S.label}>
          Keluhan pelanggan
          <textarea value={form.keluhan} rows={2} maxLength={500} onChange={(e) => setForm({ ...form, keluhan: e.target.value })} style={{ ...S.input, resize: "vertical" }} />
        </label>
        {formError && <p role="alert" style={S.error}>{formError}</p>}
        <button type="submit" disabled={busy} style={{ ...S.primaryBtn, justifySelf: "start" }}>
          {busy ? "Membuat..." : "Buat work order"}
        </button>
      </form>

      {notice && <p role="status" style={S.notice}>{notice}</p>}
      {loadError && <p role="alert" style={S.error}>{loadError}</p>}
      {!loaded && !loadError && <p style={S.muted}>Memuat work order...</p>}
      {loaded && orders.length === 0 && <p style={S.muted}>Belum ada work order.</p>}

      <div style={{ display: "grid", gap: 12 }}>
        {orders.map((o) => {
          const cust = customerById[o.customerId];
          const veh = vehicleById[o.vehicleId];
          const items = o.items || [];
          const total = hitungTotal(items);
          const terkunci = o.status === STATUS_WO_TERKUNCI;
          const isOpen = openId === o.id;

          return (
            <article key={o.id} style={{ ...S.card, display: "grid", gap: 10, borderColor: isOpen ? "#d6161c" : "#2b2d33" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <strong>{o.nomor}</strong>
                <span style={{ color: "#e6e8ec", fontSize: 13 }}>{o.status}</span>
              </div>
              <div style={S.muted}>
                {cust ? cust.nama : "Pelanggan tidak ditemukan"} &middot;{" "}
                {veh ? `${veh.merek} ${veh.model} · ${veh.plat}` : "Kendaraan tidak ditemukan"}
              </div>
              {o.keluhan && <div style={S.muted}>Keluhan: {o.keluhan}</div>}

              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <select value={o.status} disabled={terkunci} onChange={(e) => changeStatus(o, e.target.value)} style={{ ...S.input, minHeight: 40 }}>
                  {terkunci && <option value={STATUS_WO_TERKUNCI}>{STATUS_WO_TERKUNCI}</option>}
                  {STATUS_WO.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <button onClick={() => { setOpenId(isOpen ? null : o.id); setDraft(EMPTY_DRAFT); setDraftError(""); }} style={S.smallBtn}>
                  {isOpen ? "Tutup item" : "Kelola item"}
                </button>
                {!terkunci && <button onClick={() => removeOrder(o)} style={{ ...S.smallBtn, ...S.dangerBtn }}>Hapus</button>}
              </div>

              <div style={{ display: "grid", gap: 6, borderTop: "1px solid #2b2d33", paddingTop: 10 }}>
                {items.length === 0 && <span style={S.muted}>Belum ada item.</span>}
                {items.map((it) => (
                  <div key={it.uid} style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", fontSize: 14 }}>
                    <span>
                      <span style={{ color: "#e6e8ec" }}>[{it.tipe}]</span> {it.nama}
                      {it.qty > 1 ? ` × ${it.qty}` : ""}
                      {it.tipe === "tambahan" && (it.disetujui ? " · disetujui" : " · BELUM disetujui")}
                    </span>
                    <span style={{ color: "#fff" }}>{rupiah(it.harga * it.qty)}</span>
                  </div>
                ))}
                <div style={{ fontSize: 14, color: "#b9bcc4", marginTop: 4 }}>
                  Perkiraan: <strong style={{ color: "#fff" }}>{rupiah(total.disetujui)}</strong>
                  {total.belumDisetujui > 0 && <> · Menunggu persetujuan pelanggan: {rupiah(total.belumDisetujui)}</>}
                </div>
                <div style={S.hint}>Angka ini perkiraan. Total invoice dihitung ulang di server saat finalisasi.</div>
              </div>

              {STATUS_SIAP_INVOICE.includes(o.status) && !terkunci && (
                finalId === o.id ? (
                  <div style={{ display: "grid", gap: 10, borderTop: "1px solid #2b2d33", paddingTop: 10 }}>
                    <strong style={{ fontSize: 14 }}>Invoice & pembayaran</strong>
                    {total.belumDisetujui > 0 && (
                      <p role="alert" style={S.error}>Ada pekerjaan tambahan yang belum disetujui pelanggan. Selesaikan dulu.</p>
                    )}
                    <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))" }}>
                      <label style={S.label}>
                        Diskon (Rp)
                        <input inputMode="numeric" value={finalForm.diskon} onChange={(e) => setFinalForm({ ...finalForm, diskon: e.target.value.replace(/\D/g, "") })} style={S.input} />
                      </label>
                      <label style={S.label}>
                        Metode bayar
                        <select value={finalForm.metode} onChange={(e) => setFinalForm({ ...finalForm, metode: e.target.value })} style={S.input}>
                          {METODE_BAYAR.map((m) => <option key={m} value={m}>{m}</option>)}
                        </select>
                      </label>
                      <label style={S.label}>
                        Dibayar (Rp)
                        <input inputMode="numeric" value={finalForm.dibayar} onChange={(e) => setFinalForm({ ...finalForm, dibayar: e.target.value.replace(/\D/g, "") })} style={S.input} />
                      </label>
                      <label style={S.label}>
                        Mekanik
                        <input value={finalForm.mekanik} maxLength={60} onChange={(e) => setFinalForm({ ...finalForm, mekanik: e.target.value })} style={S.input} />
                      </label>
                      <label style={S.label}>
                        Service advisor
                        <input value={finalForm.advisor} maxLength={60} onChange={(e) => setFinalForm({ ...finalForm, advisor: e.target.value })} style={S.input} />
                      </label>
                    </div>
                    <label style={S.label}>
                      Garansi (opsional)
                      <input value={finalForm.garansi} maxLength={300} placeholder="Contoh: garansi jasa 7 hari" onChange={(e) => setFinalForm({ ...finalForm, garansi: e.target.value })} style={S.input} />
                    </label>
                    {finalError && <p role="alert" style={S.error}>{finalError}</p>}
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button onClick={() => finalize(o, total)} disabled={finalBusy || total.belumDisetujui > 0} style={S.primaryBtn}>
                        {finalBusy ? "Memproses..." : "Buat invoice & lunasi"}
                      </button>
                      <button onClick={() => setFinalId(null)} style={S.ghostBtn}>Batal</button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => {
                      setFinalId(o.id);
                      setFinalError("");
                      setFinalForm({ diskon: "0", metode: "Tunai", dibayar: String(total.disetujui), mekanik: "", advisor: "", garansi: "" });
                    }}
                    style={{ ...S.primaryBtn, justifySelf: "start" }}
                  >
                    Buat invoice
                  </button>
                )
              )}

              {isOpen && (
                <div style={{ display: "grid", gap: 12, borderTop: "1px solid #2b2d33", paddingTop: 12 }}>
                  {items.some((it) => it.tipe === "tambahan") && (
                    <div style={{ display: "grid", gap: 6 }}>
                      <strong style={{ fontSize: 14 }}>Persetujuan pekerjaan tambahan</strong>
                      {items.filter((it) => it.tipe === "tambahan").map((it) => (
                        <label key={it.uid} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
                          <input type="checkbox" checked={!!it.disetujui} disabled={terkunci} onChange={() => toggleSetuju(o, it.uid)} />
                          {it.nama} ({rupiah(it.harga)})
                          <button onClick={() => removeItem(o, it.uid)} style={{ ...S.smallBtn, ...S.dangerBtn, marginLeft: "auto" }}>Hapus</button>
                        </label>
                      ))}
                    </div>
                  )}

                  <div style={{ display: "grid", gap: 8 }}>
                    <strong style={{ fontSize: 14 }}>Tambah paket layanan</strong>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <select value={draft.paketId} onChange={(e) => setDraft({ ...draft, paketId: e.target.value })} style={{ ...S.input, flex: "1 1 220px" }}>
                        <option value="">Pilih paket</option>
                        {packages.map((p) => <option key={p.id} value={p.id}>{p.nama} · {rupiah(p.hargaDasar)}</option>)}
                      </select>
                      <button onClick={() => addPaket(o)} disabled={terkunci} style={S.smallBtn}>Tambah</button>
                    </div>
                  </div>

                  <div style={{ display: "grid", gap: 8 }}>
                    <strong style={{ fontSize: 14 }}>Tambah sparepart</strong>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <select value={draft.partId} onChange={(e) => setDraft({ ...draft, partId: e.target.value })} style={{ ...S.input, flex: "1 1 220px" }}>
                        <option value="">Pilih sparepart</option>
                        {parts.map((p) => <option key={p.id} value={p.id}>{p.nama} · stok {p.stok} · {rupiah(p.hargaJual)}</option>)}
                      </select>
                      <input inputMode="numeric" value={draft.qtyPart} onChange={(e) => setDraft({ ...draft, qtyPart: e.target.value.replace(/\D/g, "") })} style={{ ...S.input, width: 80 }} />
                      <button onClick={() => addSparepart(o)} disabled={terkunci} style={S.smallBtn}>Tambah</button>
                    </div>
                  </div>

                  <div style={{ display: "grid", gap: 8 }}>
                    <strong style={{ fontSize: 14 }}>Tambah pekerjaan tambahan</strong>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <input value={draft.tNama} maxLength={120} placeholder="Nama pekerjaan" onChange={(e) => setDraft({ ...draft, tNama: e.target.value })} style={{ ...S.input, flex: "1 1 220px" }} />
                      <input inputMode="numeric" value={draft.tHarga} placeholder="Harga" onChange={(e) => setDraft({ ...draft, tHarga: e.target.value.replace(/\D/g, "") })} style={{ ...S.input, width: 120 }} />
                    </div>
                    <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
                      <input type="checkbox" checked={draft.tSetuju} onChange={(e) => setDraft({ ...draft, tSetuju: e.target.checked })} />
                      Pelanggan sudah menyetujui pekerjaan ini
                    </label>
                    <button onClick={() => addTambahan(o)} disabled={terkunci} style={{ ...S.smallBtn, justifySelf: "start" }}>Tambah</button>
                  </div>

                  {draftError && <p role="alert" style={S.error}>{draftError}</p>}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </main>
  );
}
