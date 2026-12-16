"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";

export const NAV_GROUPS = [
  {
    judul: "Utama",
    items: [
      { href: "/admin/dashboard", label: "Dashboard" },
      { href: "/admin/bookings", label: "Booking" },
    ],
  },
  {
    judul: "Servis",
    items: [
      { href: "/admin/workorders", label: "Work Order" },
      { href: "/admin/invoices", label: "Invoice" },
      { href: "/admin/customers", label: "Pelanggan" },
    ],
  },
  {
    judul: "Katalog",
    items: [
      { href: "/admin/packages", label: "Paket" },
      { href: "/admin/services", label: "Layanan" },
      { href: "/admin/spareparts", label: "Sparepart" },
    ],
  },
  {
    judul: "Konten",
    items: [
      { href: "/admin/gallery", label: "Galeri" },
      { href: "/admin/settings", label: "Pengaturan" },
    ],
  },
];

const CSS = `
.adm{min-height:100dvh;background:#0b0b0c;color:#fff}
.adm-side{position:fixed;top:0;bottom:0;left:0;width:240px;background:#111216;border-right:1px solid #2b2d33;
  display:flex;flex-direction:column;gap:4px;padding:14px 10px;z-index:40;transform:translateX(-100%);
  transition:transform .2s ease;overflow-y:auto}
.adm-side.open{transform:none}
.adm-brand{font-weight:900;color:#ffc600;padding:6px 10px 14px;letter-spacing:.04em;white-space:nowrap}
.adm-group{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#6b707a;padding:12px 10px 4px}
.adm-link{display:flex;align-items:center;gap:10px;padding:10px;border-radius:10px;color:#d6d8dd;text-decoration:none;
  font-size:14px;font-weight:600;white-space:nowrap;min-height:40px}
.adm-link:hover{background:#1c1d21;color:#fff}
.adm-link.on{background:#d6161c;color:#fff}
.adm-ico{flex:0 0 28px;height:28px;border-radius:8px;background:#1c1d21;display:grid;place-items:center;font-weight:800;font-size:12px}
.adm-link.on .adm-ico{background:rgba(255,255,255,.2)}
.adm-logout{margin-top:auto;background:transparent;border:1px solid #6b707a;color:#fff;border-radius:10px;padding:10px;
  font-weight:700;cursor:pointer;min-height:40px}
.adm-scrim{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:30}
.adm-top{display:flex;align-items:center;gap:8px;padding:10px 18px 0;position:sticky;top:0;z-index:20;background:#0b0b0c}
.adm-burger,.adm-collapse{background:#1c1d21;border:1px solid #2b2d33;color:#fff;border-radius:10px;min-width:42px;min-height:42px;
  font-size:18px;font-weight:800;cursor:pointer}
.adm-collapse{display:none}
.adm-main{min-width:0}
@media(min-width:900px){
  .adm-side{transform:none;width:240px}
  .adm-side.c{width:76px}
  .adm-side.c .adm-lbl,.adm-side.c .adm-brand-txt,.adm-side.c .adm-group{display:none}
  .adm-side.c .adm-link{justify-content:center}
  .adm-side.c .adm-logout{font-size:0}
  .adm-side.c .adm-logout::after{content:"⎋";font-size:16px}
  .adm-main{margin-left:240px}
  .adm-side.c ~ .adm-main{margin-left:76px}
  .adm-burger{display:none}
  .adm-collapse{display:inline-grid;place-items:center}
  .adm-scrim{display:none}
}
`;

export default function AdminShell({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);

  // Ingat pilihan ciutkan sidebar di browser ini.
  useEffect(() => {
    setCollapsed(window.localStorage.getItem("adm-sidebar-c") === "1");
  }, []);

  // Tutup drawer setiap pindah halaman.
  useEffect(() => {
    setDrawer(false);
  }, [pathname]);

  function toggleCollapse() {
    const next = !collapsed;
    setCollapsed(next);
    window.localStorage.setItem("adm-sidebar-c", next ? "1" : "0");
  }

  async function logout() {
    await signOut(auth);
    router.replace("/admin/login");
  }

  const isActive = (href) => pathname === href || pathname.startsWith(href + "/");

  return (
    <div className="adm">
      <style>{CSS}</style>

      <aside className={`adm-side${drawer ? " open" : ""}${collapsed ? " c" : ""}`} aria-label="Menu admin">
        <div className="adm-brand"><span className="adm-brand-txt">DIKJAYA MOTOR</span></div>
        <nav style={{ display: "grid", gap: 2 }}>
          {NAV_GROUPS.map((g) => (
            <div key={g.judul}>
              <div className="adm-group">{g.judul}</div>
              {g.items.map((it) => (
                <a
                  key={it.href}
                  href={it.href}
                  title={it.label}
                  className={`adm-link${isActive(it.href) ? " on" : ""}`}
                >
                  <span className="adm-ico">{it.label.slice(0, 2).toUpperCase()}</span>
                  <span className="adm-lbl">{it.label}</span>
                </a>
              ))}
            </div>
          ))}
        </nav>
        <button className="adm-logout" onClick={logout}>
          <span className="adm-lbl">Logout</span>
        </button>
      </aside>

      {drawer && <div className="adm-scrim" onClick={() => setDrawer(false)} />}

      <div className="adm-main">
        <div className="adm-top">
          <button className="adm-burger" onClick={() => setDrawer(true)} aria-label="Buka menu">☰</button>
          <button className="adm-collapse" onClick={toggleCollapse} aria-label={collapsed ? "Perlebar menu" : "Ciutkan menu"}>
            {collapsed ? "»" : "«"}
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
