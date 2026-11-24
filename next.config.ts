import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  async redirects() {
    return [
      {
        source: "/founding-donors-circle",
        destination: "/join#founding-donors-circle",
        permanent: true,
      },
      {
        source: "/donate",
        destination: "/join",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
