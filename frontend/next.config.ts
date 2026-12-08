import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Next 16.3: 404 de rota inexistente independente de layout/sessão, mantendo HTTP 404.
  experimental: { globalNotFound: true },
  transpilePackages: ["emoji-mart", "@emoji-mart/data"],
  // O contexto da imagem Docker e so `frontend/`. Os testes podem ler arquivos do repositorio inteiro
  // (docker/, backend/); o build de producao nao os tipa. `npm run typecheck` e o CI continuam tipando tudo.
  typescript: { tsconfigPath: "tsconfig.build.json" },
  // Softphone da telefonia (E239): o microfone só pode ser pedido pela própria origem, nunca por
  // iframe de outra origem.
  async headers() {
    return [{ source: "/:path*", headers: [{ key: "Permissions-Policy", value: "microphone=(self)" }] }];
  },
};

export default nextConfig;
