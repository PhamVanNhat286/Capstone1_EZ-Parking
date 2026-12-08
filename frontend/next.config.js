/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Enable standalone output for Docker deployment
  output: 'standalone',
  turbopack: {
    root: __dirname,
  },
  async redirects() {
    return [
      { source: '/dang-nhap', destination: '/login', permanent: false },
      { source: '/kham-pha', destination: '/explore', permanent: false },
      { source: '/bai/:id', destination: '/lots/:id', permanent: false },
      { source: '/chi-duong/:id', destination: '/directions/:id', permanent: false },
      { source: '/chi-tiet-quy-tien', destination: '/wallet', permanent: false },
      { source: '/chinh-sach', destination: '/policy', permanent: false },
      { source: '/cong-bai', destination: '/gate', permanent: false },
      { source: '/dat-cho/:id', destination: '/booking/:id', permanent: false },
      { source: '/ho-so', destination: '/profile', permanent: false },
      { source: '/lich-su', destination: '/history', permanent: false },
      { source: '/phuong-thuc-thanh-toan', destination: '/payment-methods', permanent: false },
      { source: '/rut-tien', destination: '/withdraw', permanent: false },
      { source: '/thanh-toan/ket-qua', destination: '/payment/result', permanent: false },
      { source: '/thanh-toan/:method', destination: '/payment/:method', permanent: false },
      { source: '/uu-dai', destination: '/offers', permanent: false },
      { source: '/ve-dang-do', destination: '/active-tickets', permanent: false },
      { source: '/ve/:id', destination: '/tickets/:id', permanent: false },
      { source: '/xe-cua-toi', destination: '/my-vehicles', permanent: false },
    ];
  },
};

module.exports = nextConfig;
