/** @type {import('next').NextConfig} */
const nextConfig = {
  async rewrites() {
    // Landing page statis (public/index.html) tampil di halaman utama.
    return [{ source: "/", destination: "/index.html" }];
  },
};

module.exports = nextConfig;
