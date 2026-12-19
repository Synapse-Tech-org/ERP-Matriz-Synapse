import type { ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";

import { TextosProvider } from "@/lib/config/textos-provider";
import { textosReais } from "@/test/textos-reais";

/** Monta um componente da aba Produtos com textos reais e um QueryClient limpo, sem novas tentativas. */
export function renderizarProdutos(elemento: ReactElement) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return {
    cache,
    ...render(
      <QueryClientProvider client={cache}>
        <TextosProvider textos={textosReais}>{elemento}</TextosProvider>
      </QueryClientProvider>,
    ),
  };
}

export const textosDeProdutos = textosReais.automacao.v2.produtos;
