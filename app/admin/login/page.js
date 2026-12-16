"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "@/lib/firebase";

export default function AdminLogin() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError("Format email tidak valid.");
    if (password.length < 6) return setError("Password minimal 6 karakter.");

    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      router.replace("/admin/dashboard");
    } catch (err) {
      setError("Email atau password salah.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 18 }}>
      <form onSubmit={handleSubmit} style={{ width: "100%", maxWidth: 380, background: "#1c1d21", border: "1px solid #2b2d33", borderRadius: 16, padding: 22, display: "grid", gap: 14 }}>
        <h1 style={{ margin: 0, fontSize: 22 }}>Login Admin</h1>
        <p style={{ margin: 0, color: "#b9bcc4", fontSize: 14 }}>DIKJAYA MOTOR</p>
        <label style={{ display: "grid", gap: 6, fontSize: 14, color: "#b9bcc4" }}>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" style={inputStyle} />
        </label>
        <label style={{ display: "grid", gap: 6, fontSize: 14, color: "#b9bcc4" }}>
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" style={inputStyle} />
        </label>
        {error && <p role="alert" style={{ margin: 0, color: "#ff6b6b", fontSize: 14 }}>{error}</p>}
        <button type="submit" disabled={loading} style={{ ...btnStyle, opacity: loading ? 0.6 : 1 }}>
          {loading ? "Memproses..." : "Masuk"}
        </button>
      </form>
    </main>
  );
}

const inputStyle = { background: "#0b0b0c", border: "1px solid #33363e", color: "#fff", borderRadius: 10, padding: "12px 14px", fontSize: 16, minHeight: 46 };
const btnStyle = { background: "#d6161c", color: "#fff", border: 0, borderRadius: 10, padding: "13px 18px", fontWeight: 700, fontSize: 15, minHeight: 46, cursor: "pointer" };
