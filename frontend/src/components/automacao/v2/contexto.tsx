"use client";

import { X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useState, type ReactNode } from "react";

import { useTextos } from "@/lib/config/textos-provider";

import estilos from "../automacao-v2.module.css";

const DURACAO_DO_AVISO_MS = 6000;

interface ContextoDaAutomacao {
  /** Há alguma alteração digitada e ainda não salva na aba. */
  temPendencia: boolean;
  marcarPendencia: (id: string, pendente: boolean) => void;
  /** Aviso flutuante de erro; o campo que falhou mostra o erro dele também. */
  avisarErro: (mensagem: string) => void;
}

const Contexto = createContext<ContextoDaAutomacao | null>(null);

export function useAutomacaoV2(): ContextoDaAutomacao {
  const contexto = useContext(Contexto);
  if (!contexto) throw new Error("useAutomacaoV2 precisa de ProvedorDaAutomacaoV2.");
  return contexto;
}

/** Registra a pendência de um editor; ela some quando o editor salva ou sai da tela. */
export function useAlteracaoPendente(pendente: boolean) {
  const id = useId();
  const { marcarPendencia } = useAutomacaoV2();
  useEffect(() => {
    marcarPendencia(id, pendente);
    return () => marcarPendencia(id, false);
  }, [id, pendente, marcarPendencia]);
}

export function ProvedorDaAutomacaoV2({ children }: { children: ReactNode }) {
  const textos = useTextos().automacao.v2.comum;
  const [pendencias, setPendencias] = useState<ReadonlySet<string>>(new Set());
  const [aviso, setAviso] = useState<{ texto: string; numero: number } | null>(null);

  const marcarPendencia = useCallback((id: string, pendente: boolean) => {
    setPendencias((atuais) => {
      if (atuais.has(id) === pendente) return atuais;
      const proximas = new Set(atuais);
      if (pendente) proximas.add(id);
      else proximas.delete(id);
      return proximas;
    });
  }, []);
  const avisarErro = useCallback((texto: string) => {
    setAviso((anterior) => ({ texto, numero: (anterior?.numero ?? 0) + 1 }));
  }, []);

  useEffect(() => {
    if (!aviso) return;
    const temporizador = setTimeout(() => setAviso(null), DURACAO_DO_AVISO_MS);
    return () => clearTimeout(temporizador);
  }, [aviso]);

  const valor = useMemo(
    () => ({ temPendencia: pendencias.size > 0, marcarPendencia, avisarErro }),
    [pendencias, marcarPendencia, avisarErro],
  );

  return (
    <Contexto.Provider value={valor}>
      {children}
      {aviso && (
        <div className={estilos.aviso} data-slot="automacao-aviso">
          <p role="alert">{aviso.texto}</p>
          <button type="button" aria-label={textos.fecharAviso} onClick={() => setAviso(null)}>
            <X aria-hidden className="size-4" />
          </button>
        </div>
      )}
    </Contexto.Provider>
  );
}
