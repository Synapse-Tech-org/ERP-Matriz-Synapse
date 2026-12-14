import type { NextConfig } from "next";

// Mockup sem backend: exporta HTML estático (npm run build → out/).
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  // PREVIA_RELATIVA=1 gera caminhos relativos (./_next/...) para publicar a prévia fora da raiz do domínio.
  assetPrefix: process.env.PREVIA_RELATIVA ? "./" : undefined,
};

export default nextConfig;
