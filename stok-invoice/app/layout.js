export const metadata = {
  title: "DIKJAYA - Stok & Invoice",
  robots: { index: false, follow: false },
};

export const viewport = {
  themeColor: "#0b0b0c",
  width: "device-width",
  initialScale: 1,
};

// Saat dicetak, tampilan dibuat putih dan tombol navigasi disembunyikan.
const printCss = `
  @media print {
    body { background: #fff !important; color: #000 !important; }
    .no-print { display: none !important; }
    .invoice-paper { box-shadow: none !important; border: none !important; }
  }
`;

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <head>
        <style>{printCss}</style>
      </head>
      <body style={{ margin: 0, fontFamily: "system-ui, Segoe UI, Roboto, Arial, sans-serif", background: "#0b0b0c", color: "#fff" }}>
        {children}
      </body>
    </html>
  );
}
