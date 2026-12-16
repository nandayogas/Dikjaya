"use client";

import { signOut } from "firebase/auth";
import { useRouter, usePathname } from "next/navigation";
import { auth } from "@/lib/firebase";

const MENU = [
  { href: "/stok", label: "Stok" },
  { href: "/invoice", label: "Invoice" },
];

export default function Nav() {
  const router = useRouter();
  const pathname = usePathname();

  async function logout() {
    await signOut(auth);
    router.replace("/login");
  }

  return (
    <header className="no-print" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "14px 18px", borderBottom: "1px solid #2b2d33", background: "#0b0b0c", position: "sticky", top: 0, zIndex: 10 }}>
      <strong style={{ fontSize: 16 }}>DIKJAYA <span style={{ color: "#ffc600" }}>Stok & Invoice</span></strong>
      <nav style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {MENU.map((m) => {
          const aktif = pathname.startsWith(m.href);
          return (
            <a key={m.href} href={m.href} style={{ ...btn, borderColor: aktif ? "#ffc600" : "#6b707a", color: aktif ? "#ffc600" : "#fff" }}>{m.label}</a>
          );
        })}
        <button onClick={logout} style={btn}>Logout</button>
      </nav>
    </header>
  );
}

const btn = { background: "transparent", border: "1px solid #6b707a", color: "#fff", borderRadius: 10, padding: "8px 14px", fontWeight: 700, fontSize: 14, cursor: "pointer", textDecoration: "none", display: "inline-flex", alignItems: "center", minHeight: 38 };
