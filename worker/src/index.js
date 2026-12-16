import { jwtVerify, importX509, importPKCS8, SignJWT, decodeProtectedHeader } from "jose";

const CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
const DATASTORE_SCOPE = "https://www.googleapis.com/auth/datastore";

let certCache = { certs: null, expires: 0 };
let tokenCache = { value: null, expires: 0 };

// ---------- Helpers ----------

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

// Mengembalikan objek dokumen Firestore (format REST) atau null jika tidak ada.
export async function firestoreGetDoc(env, path) {
  const token = await getServiceAccessToken(env);
  const res = await fetch(`${firestoreBase(env)}/${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("firestore_read_failed");
  return res.json();
}

// Menulis banyak dokumen sekaligus. Semua berhasil atau semua gagal.
async function firestoreCommit(env, writes) {
  const token = await getServiceAccessToken(env);
  const res = await fetch(`${firestoreBase(env)}:commit`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ writes }),
  });
  if (!res.ok) throw new Error("firestore_commit_failed");
  return res.json();
}

async function isAdminUid(env, uid) {
  const doc = await firestoreGetDoc(env, `admins/${encodeURIComponent(uid)}`);
  return doc !== null;
}

// Mengembalikan { uid } jika admin, atau { response } berisi error yang harus dikirim.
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

  if (!(await isAdminUid(env, payload.sub))) {
    return { response: json({ error: "forbidden" }, 403, cors) };
  }
  return { uid: payload.sub };
}

// ---------- Stok masuk ----------

// Body: { partId, qty, catatan }
// Stok ditambah dengan transform increment di dalam satu commit bersama catatan transaksi.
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
        fields: {
          partId: { stringValue: partId },
          namaPart: { stringValue: namaPart },
          tipe: { stringValue: "masuk" },
          qty: { integerValue: String(qty) },
          stokSebelum: { integerValue: String(stokSebelum) },
          catatan: { stringValue: catatan },
          oleh: { stringValue: uid },
          createdAt: { timestampValue: new Date().toISOString() },
        },
      },
      currentDocument: { exists: false },
    },
  ]);

  return json({ ok: true, transaksi: txId, stokSebelum }, 200, cors);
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
        return handleStockIn(request, env, cors, auth.uid);
      }

      return json({ error: "not_found" }, 404, cors);
    } catch (err) {
      console.error("worker_error", err && err.message);
      return json({ error: "server_error" }, 500, cors);
    }
  },
};
