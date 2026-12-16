"use client";

import { usePathname } from "next/navigation";
import AdminShell from "@/components/AdminShell";

// Semua halaman di /admin memakai sidebar, kecuali halaman login.
export default function AdminLayout({ children }) {
  const pathname = usePathname();
  if (pathname === "/admin/login") return children;
  return <AdminShell>{children}</AdminShell>;
}
