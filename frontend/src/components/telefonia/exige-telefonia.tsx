"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { PhoneOff } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { ErroDeCarregamento } from "@/components/ui/erro-de-carregamento";
import { useFuncionalidadesHabilitadas } from "@/lib/config/use-funcionalidades";
import { useEstadoDaTelefonia } from "@/lib/telefonia/use-telefonia";

import { useTextosTelefonia } from "./apoio";

/**
 * Guarda da rota /telefonia pela flag por instância `telefonia`. Com a flag desligada (ou ausente)
 * a URL digitada à mão não abre nada da tela — nem dados de demonstração são baixados.
 */
export function ExigeTelefonia({ children }: { children: ReactNode }) {
  const textos = useTextosTelefonia();
  const estado = useEstadoDaTelefonia();
  const funcionalidades = useFuncionalidadesHabilitadas();

  if (estado === "carregando") {
    return (
      <p className="p-6 text-sm text-muted-foreground" role="status">
        {textos.verificando}
      </p>
    );
  }
  if (estado === "erro") {
    return (
      <div className="p-6">
        <ErroDeCarregamento mensagem={textos.erroFlag} onTentarNovamente={() => funcionalidades.refetch()} />
      </div>
    );
  }
  if (estado === "desligada") {
    return (
      <main className="flex min-h-[60vh] items-center justify-center p-6">
        <div className="max-w-md space-y-4 rounded-xl border bg-card p-8 text-center shadow-sm">
          <PhoneOff className="mx-auto size-[calc(var(--tamanho-icone-interface)*2.5)] text-muted-foreground" aria-hidden />
          <div>
            <h1 className="text-xl font-bold">{textos.indisponivel.titulo}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{textos.indisponivel.descricao}</p>
          </div>
          <Link href="/atendimentos" className={buttonVariants()}>
            {textos.indisponivel.voltar}
          </Link>
        </div>
      </main>
    );
  }
  return children;
}
