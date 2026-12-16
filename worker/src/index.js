import { jwtVerify, importX509, importPKCS8, SignJWT, decodeProtectedHeader } from "jose";

const CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
const DATASTORE_SCOPE = "https://www.googleapis.com/auth/datastore";
const METODE_BAYAR = ["Tunai", "Transfer Bank", "QRIS", "Lainnya"];
const MAX_QTY = 999;

let certCache = { certs: null, expires: 0 };
let tokenCache = { value: null, expires: 0 };

// ---------- Helpers umum ----------

function json(data, status, extraHeaders) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...extraHeaders },
  });
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = (env.ALLOWED_ORIGIN || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const base = { Vary: "Origin" };
  if (origin && allowed.includes(origin)) {
    return {
      ...base,
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Max-Age": "600",
    };
  }
  return base;
}

class BizError extends Error {
  constructor(code, status, extra) {
    super(code);
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}

// ---------- Verifikasi Firebase ID token ----------

async function getGoogleCerts() {
  if (certCache.certs && Date.now() < certCache.expires) return certCache.certs;
  const res = await fetch(CERTS_URL);
  if (!res.ok) throw new Error("cert_fetch_failed");
  const match = /max-age=(\d+)/.exec(res.headers.get("cache-control") || "");
  const maxAgeSec = match ? Number(match[1]) : 3600;
  const certs = await res.json();
  certCache = { certs, expires: Date.now() + maxAgeSec * 1000 };
  return certs;
}

export async function verifyIdToken(token, projectId) {
  const { kid, alg } = decodeProtectedHeader(token);
  if (alg !== "RS256" || !kid) throw new Error("bad_header");

  const certs = await getGoogleCerts();
  const pem = certs[kid];
  if (!pem) throw new Error("unknown_kid");

  const key = await importX509(pem, "RS256");
  const { payload } = await jwtVerify(token, key, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
    algorithms: ["RS256"],
  });
  if (typeof payload.sub !== "string" || payload.sub.length === 0) throw new Error("no_sub");
  return payload;
}

// ---------- Akses Firestore memakai akun service ----------

async function getServiceAccessToken(env) {
  if (tokenCache.value && Date.now() < tokenCache.expires) return tokenCache.value;

  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
  const key = await importPKCS8(sa.private_key, "RS256");
  const now = Math.floor(Date.now() / 1000);

  const assertion = await new SignJWT({ scope: DATASTORE_SCOPE })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(sa.client_email)
    .setSubject(sa.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!res.ok) throw new Error("service_token_failed");
  const data = await res.json();
  tokenCache = { value: data.access_token, expires: Date.now() + (data.expires_in - 60) * 1000 };
  return tokenCache.value;
}

function firestoreBase(env) {
  return `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
}

function docBase(env) {
  return `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
}

// Panggilan REST ke Firestore. Error menyertakan status HTTP (409 = konflik transaksi).
async function fsCall(env, method, subPath, body) {
  const token = await getServiceAccessToken(env);
  const res = await fetch(`${firestoreBase(env)}${subPath}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const err = new Error(`firestore_${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

// Mengembalikan objek dokumen (format REST) atau null jika tidak ada. Dipakai stok masuk.
export async function firestoreGetDoc(env, path) {
  const token = await getServiceAccessToken(env);
  const res = await fetch(`${firestoreBase(env)}/${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("firestore_read_failed");
  return res.json();
}

async function firestoreCommit(env, writes) {
  return fsCall(env, "POST", ":commit", { writes });
}

// ---------- Konversi nilai Firestore <-> JS ----------

function toFs(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFs) } };
  if (typeof v === "object" && "__ts" in v) return { timestampValue: v.__ts };
  if (typeof v === "object") {
    return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } };
  }
  throw new Error("unsupported_value");
}

function fromFs(v) {
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fromFs);
  if ("mapValue" in v) return decodeFields(v.mapValue.fields);
  return null;
}

function encodeFields(obj) {
  return Object.fromEntries(Object.entries(obj).map(([k, x]) => [k, toFs(x)]));
}

function decodeFields(fields) {
  return Object.fromEntries(Object.entries(fields || {}).map(([k, x]) => [k, fromFs(x)]));
}

// ---------- Transaksi Firestore ----------

async function beginTx(env) {
  const r = await fsCall(env, "POST", ":beginTransaction", { options: { readWrite: {} } });
  return r.transaction;
}

async function rollbackTx(env, tx) {
  try {
    await fsCall(env, "POST", ":rollback", { transaction: tx });
  } catch {
    // Diabaikan: transaksi mungkin sudah selesai.
  }
}

// Membaca beberapa dokumen dalam transaksi. Dokumen yang tidak ada bernilai null.
async function batchGet(env, tx, relPaths) {
  if (relPaths.length === 0) return {};
  const names = relPaths.map((p) => `${docBase(env)}/${p}`);
  const res = await fsCall(env, "POST", ":batchGet", { documents: names, transaction: tx });
  const out = {};
  for (const r of res) {
    if (!r.found) continue;
    const rel = r.found.name.slice(docBase(env).length + 1);
    out[rel] = decodeFields(r.found.fields);
  }
  for (const p of relPaths) if (!(p in out)) out[p] = null;
  return out;
}

// ---------- Stok masuk (Tahap C) ----------

async function handleStockIn(request, env, cors, uid) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400, cors);
  }

  const partId = typeof body.partId === "string" ? body.partId : "";
  const qty = Number(body.qty);
  const catatan = typeof body.catatan === "string" ? body.catatan.trim().slice(0, 200) : "";

  if (!/^[A-Za-z0-9_-]{6,40}$/.test(partId)) return json({ error: "invalid_part" }, 400, cors);
  if (!Number.isInteger(qty) || qty < 1 || qty > 100000) return json({ error: "invalid_qty" }, 400, cors);

  const part = await firestoreGetDoc(env, `spareparts/${partId}`);
  if (!part) return json({ error: "part_not_found" }, 404, cors);

  const f = part.fields || {};
  const stokSebelum = Number(f.stok?.integerValue ?? 0);
  const namaPart = f.nama?.stringValue ?? "";
  const txId = crypto.randomUUID();
  const base = docBase(env);

  await firestoreCommit(env, [
    {
      transform: {
        document: `${base}/spareparts/${partId}`,
        fieldTransforms: [{ fieldPath: "stok", increment: { integerValue: String(qty) } }],
      },
      currentDocument: { exists: true },
    },
    {
      update: {
        name: `${base}/inventoryTransactions/${txId}`,
        fields: encodeFields({
          partId, namaPart, tipe: "masuk", qty, stokSebelum, catatan, oleh: uid,
          createdAt: { __ts: new Date().toISOString() },
        }),
      },
      currentDocument: { exists: false },
    },
  ]);

  return json({ ok: true, transaksi: txId, stokSebelum }, 200, cors);
}

// ---------- Finalisasi invoice (Tahap D) ----------

// Satu percobaan finalisasi dalam satu transaksi. Melempar BizError untuk kesalahan bisnis,
// atau error dengan status 409 kalau ada konflik dengan transaksi lain (akan dicoba ulang).
async function finalizeOnce(env, input) {
  const tx = await beginTx(env);
  try {
    const woPath = `workOrders/${input.workOrderId}`;
    const woMap = await batchGet(env, tx, [woPath]);
    const wo = woMap[woPath];
    if (!wo) throw new BizError("order_not_found", 404);

    // Idempotensi: work order yang sudah Lunas tidak dibayar dua kali.
    if (wo.status === "Lunas") {
      await rollbackTx(env, tx);
      return { alreadyFinal: true, invoiceId: wo.invoiceId };
    }
    if (!["Inspeksi Akhir", "Selesai"].includes(wo.status)) throw new BizError("order_not_ready", 409);

    const items = Array.isArray(wo.items) ? wo.items : [];
    if (items.length === 0) throw new BizError("order_empty", 400);
    if (items.some((it) => it.tipe === "tambahan" && !it.disetujui)) {
      throw new BizError("unapproved_extra", 400);
    }

    const idOk = (id) => typeof id === "string" && /^[A-Za-z0-9_-]{1,60}$/.test(id);
    if (!idOk(wo.customerId) || !idOk(wo.vehicleId)) throw new BizError("customer_or_vehicle_missing", 400);

    const pkgIds = [...new Set(items.filter((it) => it.tipe === "paket").map((it) => it.refId))];
    const partIds = [...new Set(items.filter((it) => it.tipe === "sparepart").map((it) => it.refId))];
    if (!pkgIds.every(idOk) || !partIds.every(idOk)) throw new BizError("invalid_item", 400);

    const rel = [
      `customers/${wo.customerId}`,
      `vehicles/${wo.vehicleId}`,
      "counters/invoice",
      ...pkgIds.map((id) => `servicePackages/${id}`),
      ...partIds.map((id) => `spareparts/${id}`),
    ];
    const docs = await batchGet(env, tx, rel);

    // Hitung ulang semua harga dari database. Harga dari browser tidak dipakai.
    const lines = [];
    let subtotal = 0;
    const stokNeed = {};
    for (const it of items) {
      const qty = Number(it.qty ?? 1);
      if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) throw new BizError("invalid_item", 400);

      let nama;
      let harga;
      if (it.tipe === "paket") {
        const p = docs[`servicePackages/${it.refId}`];
        if (!p || p.aktif !== true) throw new BizError("package_inactive", 400);
        nama = String(p.nama);
        harga = Number(p.hargaDasar);
      } else if (it.tipe === "sparepart") {
        const s = docs[`spareparts/${it.refId}`];
        if (!s || s.aktif !== true) throw new BizError("part_inactive", 400);
        nama = String(s.nama);
        harga = Number(s.hargaJual);
        stokNeed[it.refId] = (stokNeed[it.refId] || 0) + qty;
      } else if (it.tipe === "tambahan") {
        nama = String(it.nama ?? "").trim().slice(0, 120);
        harga = Number(it.harga);
        if (nama.length < 3) throw new BizError("invalid_item", 400);
      } else {
        throw new BizError("invalid_item", 400);
      }

      if (!Number.isInteger(harga) || harga < 0) throw new BizError("invalid_price", 400);
      const subLine = harga * qty;
      subtotal += subLine;
      lines.push({ tipe: it.tipe, nama, harga, qty, subtotal: subLine });
    }

    // Stok tidak boleh minus.
    for (const [partId, need] of Object.entries(stokNeed)) {
      const s = docs[`spareparts/${partId}`];
      const tersedia = Number(s.stok ?? 0);
      if (tersedia < need) {
        throw new BizError("stock_short", 409, { nama: s.nama, tersedia, dibutuhkan: need });
      }
    }

    const diskon = input.diskon;
    if (diskon > subtotal) throw new BizError("discount_too_large", 400);
    const total = subtotal - diskon;
    if (input.dibayar < total) throw new BizError("payment_short", 400, { total });
    const kembalian = input.dibayar - total;

    const cust = docs[`customers/${wo.customerId}`];
    const veh = docs[`vehicles/${wo.vehicleId}`];
    if (!cust || !veh) throw new BizError("customer_or_vehicle_missing", 400);

    const next = Number(docs["counters/invoice"]?.nomor ?? 0) + 1;
    const now = new Date();
    const iso = now.toISOString();
    const invoiceId = `INV-${now.getUTCFullYear()}-${String(next).padStart(6, "0")}`;
    const base = docBase(env);

    const writes = [
      // Work order jadi Lunas dan mencatat nomor invoice. Hanya dua field ini yang berubah.
      {
        update: {
          name: `${base}/workOrders/${input.workOrderId}`,
          fields: encodeFields({ status: "Lunas", invoiceId, updatedAt: { __ts: iso } }),
        },
        updateMask: { fieldPaths: ["status", "invoiceId", "updatedAt"] },
        currentDocument: { exists: true },
      },
    ];

    // Stok berkurang dengan increment negatif, dan mencatat transaksi keluar.
    for (const [partId, need] of Object.entries(stokNeed)) {
      const s = docs[`spareparts/${partId}`];
      writes.push({
        transform: {
          document: `${base}/spareparts/${partId}`,
          fieldTransforms: [{ fieldPath: "stok", increment: { integerValue: String(-need) } }],
        },
        currentDocument: { exists: true },
      });
      writes.push({
        update: {
          name: `${base}/inventoryTransactions/${crypto.randomUUID()}`,
          fields: encodeFields({
            partId, namaPart: String(s.nama), tipe: "keluar", qty: need,
            stokSebelum: Number(s.stok ?? 0), referensi: invoiceId,
            workOrderNomor: input.workOrderId, oleh: input.uid, createdAt: { __ts: iso },
          }),
        },
        currentDocument: { exists: false },
      });
    }

    // Snapshot invoice. Setelah dibuat, tidak akan berubah walaupun harga paket atau sparepart berubah.
    writes.push({
      update: {
        name: `${base}/invoices/${invoiceId}`,
        fields: encodeFields({
          nomor: invoiceId,
          tanggal: iso,
          workOrderNomor: input.workOrderId,
          customer: { nama: String(cust.nama), wa: String(cust.wa) },
          vehicle: {
            merek: String(veh.merek), model: String(veh.model), kategori: String(veh.kategori),
            tahun: Number(veh.tahun), plat: String(veh.plat), odometer: Number(veh.odometer ?? 0),
          },
          lines,
          subtotal,
          diskon,
          total,
          dibayar: input.dibayar,
          kembalian,
          sisa: 0,
          metode: input.metode,
          mekanik: input.mekanik,
          advisor: input.advisor,
          garansi: input.garansi,
          status: "Lunas",
          oleh: input.uid,
          createdAt: { __ts: iso },
        }),
      },
      currentDocument: { exists: false },
    });

    writes.push({
      update: {
        name: `${base}/payments/${crypto.randomUUID()}`,
        fields: encodeFields({
          invoiceId, metode: input.metode, jumlah: total, diterima: input.dibayar,
          kembalian, oleh: input.uid, createdAt: { __ts: iso },
        }),
      },
      currentDocument: { exists: false },
    });

    // Nomor berikutnya. Dibaca dalam transaksi, jadi tidak mungkin ada dua invoice dengan nomor sama.
    writes.push({
      update: { name: `${base}/counters/invoice`, fields: encodeFields({ nomor: next }) },
      updateMask: { fieldPaths: ["nomor"] },
      currentDocument: { exists: docs["counters/invoice"] !== null },
    });

    await fsCall(env, "POST", ":commit", { writes, transaction: tx });
    return { invoiceId, subtotal, diskon, total, dibayar: input.dibayar, kembalian };
  } catch (err) {
    await rollbackTx(env, tx);
    throw err;
  }
}

async function handleFinalize(request, env, cors, uid) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400, cors);
  }

  const workOrderId = typeof body.workOrderId === "string" ? body.workOrderId : "";
  if (!/^WO-\d{8}-\d{4}$/.test(workOrderId)) return json({ error: "invalid_order" }, 400, cors);

  const diskon = body.diskon === undefined || body.diskon === "" ? 0 : Number(body.diskon);
  if (!Number.isInteger(diskon) || diskon < 0) return json({ error: "invalid_discount" }, 400, cors);

  const dibayar = Number(body.dibayar);
  if (!Number.isInteger(dibayar) || dibayar < 0 || dibayar > 1000000000) {
    return json({ error: "invalid_payment" }, 400, cors);
  }
  if (!METODE_BAYAR.includes(body.metode)) return json({ error: "invalid_method" }, 400, cors);

  const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const input = {
    workOrderId, diskon, dibayar, metode: body.metode, uid,
    mekanik: str(body.mekanik, 60),
    advisor: str(body.advisor, 60),
    garansi: str(body.garansi, 300),
  };

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const result = await finalizeOnce(env, input);
      return json({ ok: true, ...result }, 200, cors);
    } catch (err) {
      if (err instanceof BizError) {
        return json({ error: err.code, detail: err.extra }, err.status, cors);
      }
      if (err.status === 409 && attempt < 3) continue; // konflik transaksi, coba lagi
      throw err;
    }
  }
  return json({ error: "server_error" }, 500, cors);
}

// ---------- Router ----------

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);

    try {
      if (request.method === "GET" && url.pathname === "/health") {
        return json({ ok: true }, 200, cors);
      }

      if (request.method === "GET" && url.pathname === "/me") {
        const auth = await requireAdmin(request, env, cors);
        if (auth.response) return auth.response;
        return json({ uid: auth.uid, role: "admin" }, 200, cors);
      }

      if (request.method === "POST" && url.pathname === "/inventory/stock-in") {
        const auth = await requireAdmin(request, env, cors);
        if (auth.response) return auth.response;
        return await handleStockIn(request, env, cors, auth.uid);
      }

      if (request.method === "POST" && url.pathname === "/invoices/finalize") {
        const auth = await requireAdmin(request, env, cors);
        if (auth.response) return auth.response;
        return await handleFinalize(request, env, cors, auth.uid);
      }

      return json({ error: "not_found" }, 404, cors);
    } catch (err) {
      console.error("worker_error", err && err.message);
      return json({ error: "server_error" }, 500, cors);
    }
  },
};

// Dipakai juga oleh handleStockIn dan handleFinalize di atas.
async function requireAdmin(request, env, cors) {
  const header = request.headers.get("Authorization") || "";
  const match = /^Bearer (.+)$/.exec(header);
  if (!match) return { response: json({ error: "unauthorized" }, 401, cors) };

  let payload;
  try {
    payload = await verifyIdToken(match[1], env.FIREBASE_PROJECT_ID);
  } catch {
    return { response: json({ error: "invalid_token" }, 401, cors) };
  }

  const admin = await firestoreGetDoc(env, `admins/${encodeURIComponent(payload.sub)}`);
  if (admin === null) return { response: json({ error: "forbidden" }, 403, cors) };
  return { uid: payload.sub };
}
