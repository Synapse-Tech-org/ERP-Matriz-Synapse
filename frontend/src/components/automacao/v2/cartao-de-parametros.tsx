"use client";

import { useId, useState } from "react";

import { preencher } from "@/components/gestao/apoio";
import { IconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import { Input } from "@/components/ui/input";
import { useAuthStore } from "@/lib/auth/auth-store";
import { parametrosDoGrupo } from "@/lib/automacao/mapa-de-chaves";
import type { ParametroAutomacao } from "@/lib/automacao/types";
import type { TextosAutomacaoV2 } from "@/lib/config/textos-automacao-v2.padrao";
import { useTextos } from "@/lib/config/textos-provider";

import { useTextoDaChave } from "./cartao-de-ajustes";
import estilos from "./personalidade.module.css";
import { SeloDeAssunto } from "./selo-de-assunto";
import type { Rascunhos } from "./use-rascunhos";
import { limitesDe } from "./valor-do-parametro";

/** Limites técnicos, recolhidos por padrão. */
export function CartaoDeParametros({ parametros, rascunhos, podeEditar }: {
  parametros: ParametroAutomacao[];
  rascunhos: Rascunhos;
  podeEditar: boolean;
}) {
  const t = useTextos().automacao.v2.parametros;
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const doGrupo = parametrosDoGrupo(parametros, "parametros");
  if (doGrupo.length === 0) return null;
  return (
    <section className={estilos.parametros} aria-labelledby={`${id}-titulo`}>
      <h2>
        <button type="button" aria-expanded={aberto} aria-controls={`${id}-corpo`} onClick={() => setAberto((atual) => !atual)}>
          <SeloDeAssunto assunto="parametros" />
          <span>
            <span id={`${id}-titulo`}>{t.titulo}</span>
            <small>{t.descricao}</small>
          </span>
          <IconeFrontendV2 nome={aberto ? "arrow-up-s-line" : "arrow-down-s-line"} />
        </button>
      </h2>
      <div id={`${id}-corpo`} className={estilos.parametrosCorpo} hidden={!aberto}>
        {doGrupo.map((parametro) => (
          <CampoTecnico key={parametro.chave} parametro={parametro} rascunhos={rascunhos} podeEditar={podeEditar} />
        ))}
      </div>
    </section>
  );
}

function faixaDe(parametro: ParametroAutomacao, t: TextosAutomacaoV2["parametros"]): string {
  const { min, max } = limitesDe(parametro);
  if (min != null && max != null) return preencher(t.faixa, { min, max });
  if (min != null) return preencher(t.faixaMinima, { min });
  return max != null ? preencher(t.faixaMaxima, { max }) : "";
}

function CampoTecnico({ parametro, rascunhos, podeEditar }: { parametro: ParametroAutomacao; rascunhos: Rascunhos; podeEditar: boolean }) {
  const t = useTextos().automacao.v2.parametros;
  const { rotulo, ajuda, unidade } = useTextoDaChave()(parametro.chave);
  // O nome técnico da chave só interessa a quem administra a instância.
  const administrador = useAuthStore((estado) => estado.papel) === "ADMINISTRADOR";
  const id = useId();
  const erro = rascunhos.erroDe(parametro);
  const { min, max } = limitesDe(parametro);
  const tecnico = [administrador ? parametro.chave : "", faixaDe(parametro, t), unidade].filter(Boolean).join(" · ");
  return (
    <div className={estilos.campoTecnico}>
      <div>
        <label htmlFor={id}>{rotulo}</label>
        <p id={`${id}-ajuda`}>{ajuda}</p>
        {tecnico && <code>{tecnico}</code>}
        {erro && <p id={`${id}-erro`} role="alert">{erro}</p>}
      </div>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        step="1"
        min={min}
        max={max}
        value={rascunhos.valorDe(parametro)}
        disabled={!podeEditar || rascunhos.salvando}
        aria-invalid={erro !== null}
        aria-describedby={erro ? `${id}-ajuda ${id}-erro` : `${id}-ajuda`}
        onChange={(evento) => rascunhos.editar(parametro.chave, evento.target.value)}
      />
    </div>
  );
}
