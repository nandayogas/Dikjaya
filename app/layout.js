export const metadata = {
  title: "DIKJAYA MOTOR - Admin",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <body style={{ margin: 0, fontFamily: "system-ui, Segoe UI, Roboto, Arial, sans-serif", background: "#0b0b0c", color: "#fff" }}>
        {children}
      </body>
    </html>
  );
}
