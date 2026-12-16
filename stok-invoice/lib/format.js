export function rupiah(n) {
  return "Rp " + Number(n || 0).toLocaleString("id-ID");
}

export function tanggal(ts) {
  if (!ts) return "-";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

// 62858... -> 0858...
export function nomorTampil(wa) {
  if (!wa) return "-";
  return wa.startsWith("62") ? "0" + wa.slice(2) : wa;
}
