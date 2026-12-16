"use client";

import { useRouter } from "next/navigation";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";

export const NAV_LINKS = [
  { href: "/admin/dashboard", label: "Dashboard" },
  { href: "/admin/bookings", label: "Booking" },
  { href: "/admin/services", label: "Layanan" },
  { href: "/admin/packages", label: "Paket" },
  { href: "/admin/customers", label: "Pelanggan" },
  { href: "/admin/workorders", label: "Work Order" },
  { href: "/admin/spareparts", label: "Sparepart" },
  { href: "/admin/invoices", label: "Invoice" },
  { href: "/admin/gallery", label: "Galeri" },
  { href: "/admin/settings", label: "Pengaturan" },
];

export const S = {
  card: { background: "#1c1d21", border: "1px solid #2b2d33", borderRadius: 14, padding: 16 },
  label: { display: "grid", gap: 6, fontSize: 14, color: "#b9bcc4" },
  input: {
    background: "#0b0b0c", border: "1px solid #33363e", color: "#fff", borderRadius: 10,
    padding: "10px 12px", fontSize: 16, minHeight: 44, fontFamily: "inherit",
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
  notice: { margin: 0, color: "#ffc600", fontSize: 14 },
  muted: { color: "#b9bcc4", fontSize: 14 },
};

export function AdminHeader({ title, current }) {
  const router = useRouter();

  async function logout() {
    await signOut(auth);
    router.replace("/admin/login");
  }

  return (
    <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <h1 style={{ margin: 0, fontSize: 22 }}>{title}</h1>
      <nav style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {NAV_LINKS.map((l) => (
          <a key={l.href} href={l.href} style={{ ...S.linkBtn, ...(l.href === current ? S.activeLink : {}) }}>
            {l.label}
          </a>
        ))}
        <button onClick={logout} style={S.ghostBtn}>Logout</button>
      </nav>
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
