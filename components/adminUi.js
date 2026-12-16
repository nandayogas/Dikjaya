"use client";

export const S = {
  card: { background: "#1c1d21", border: "1px solid #2b2d33", borderRadius: 14, padding: 16 },
  label: { display: "grid", gap: 6, fontSize: 14, color: "#b9bcc4" },
  input: {
    background: "#0b0b0c", border: "1px solid #33363e", color: "#fff", borderRadius: 10,
    padding: "10px 12px", fontSize: 16, minHeight: 44, fontFamily: "inherit", maxWidth: "100%",
  },
  primaryBtn: {
    background: "#d6161c", color: "#fff", border: 0, borderRadius: 10, padding: "11px 18px",
    fontWeight: 700, cursor: "pointer", minHeight: 44,
  },
  ghostBtn: {
    background: "transparent", border: "1px solid #6b707a", color: "#fff", borderRadius: 10,
    padding: "10px 16px", fontWeight: 700, cursor: "pointer", minHeight: 40,
  },
  smallBtn: {
    background: "transparent", border: "1px solid #6b707a", color: "#fff", borderRadius: 8,
    padding: "6px 12px", fontSize: 13, cursor: "pointer",
  },
  dangerBtn: { borderColor: "#d6161c", color: "#ff6b6b" },
  linkBtn: {
    border: "1px solid #6b707a", color: "#fff", borderRadius: 10, padding: "8px 14px",
    fontWeight: 700, fontSize: 14, textDecoration: "none", display: "inline-flex", alignItems: "center",
  },
  activeLink: { background: "#d6161c", borderColor: "#d6161c" },
  hint: { margin: 0, color: "#b9bcc4", fontSize: 13 },
  error: { margin: 0, color: "#ff6b6b", fontSize: 14 },
  notice: { margin: 0, color: "#7ee787", fontSize: 14 },
  muted: { color: "#b9bcc4", fontSize: 14 },
};

// Judul halaman. Menu navigasi sekarang ada di sidebar (AdminShell).
export function AdminHeader({ title }) {
  return (
    <header>
      <h1 style={{ margin: 0, fontSize: 22 }}>{title}</h1>
    </header>
  );
}

export function Centered({ children }) {
  return (
    <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 18, color: "#b9bcc4" }}>
      {children}
    </main>
  );
}
