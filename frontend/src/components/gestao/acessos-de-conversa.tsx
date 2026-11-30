"use client";

import { useId } from "react";
import { Headset, Lock, MessagesSquare, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { RadioGroup, RadioItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { ehAcessoDeConversa, normalizar, type Simulacao, type ViolacaoDaDelegacao } from "@/lib/gestao/rascunho";
import type { CapacidadeDoCatalogo, Catalogo, LinhaDeCapacidade, Nivel, Papel } from "@/lib/gestao/types";

import {
  AlcanceFixo, motivoDoBloqueio, motivoForaDaAlcada, preencher, rotuloDaCapacidade, rotuloDoModulo,
  SeletorDeNivel, SeloSensivel, type TextosGestao,
} from "./apoio";

const CLIENTES = "clientes.acessar";
const CHAT_INTERNO = "chat_interno.usar";
const ATENDIMENTOS = "atendimentos";

function descricaoDoAcesso(textos: TextosGestao, id: string) {
  return id === CLIENTES ? textos.permissoes.acessosDeConversa.clientes : textos.permissoes.acessosDeConversa.interno;
}

function corresponde(texto: string, termo: string) {
  return !termo || normalizar(texto).includes(termo);
}

function capacidadesDeAtendimento(catalogo: Catalogo) {
  return catalogo.capacidades.filter((c) => c.modulo === ATENDIMENTOS && !ehAcessoDeConversa(c.id));
}

export function atendimentosNaLinhaDeClientes(catalogo: Catalogo, gravadas: LinhaDeCapacidade[]) {
  return catalogo.capacidades.some((c) => c.id === CLIENTES) && gravadas.some((c) => c.id === CLIENTES);
}

export function acessosDeConversaVisiveis(catalogo: Catalogo, gravadas: LinhaDeCapacidade[], termo: string, textos: TextosGestao) {
  const atendimento = rotuloDoModulo(textos, ATENDIMENTOS);
  return [CLIENTES, CHAT_INTERNO].flatMap((id) => {
    const capacidade = catalogo.capacidades.find((c) => c.id === id);
    if (!capacidade || !gravadas.some((c) => c.id === id)) return [];
    const nome = rotuloDaCapacidade(textos, id);
    return corresponde(`${nome} ${descricaoDoAcesso(textos, id)} ${id}`, termo)
      || (id === CLIENTES && (corresponde(`${atendimento.rotulo} ${atendimento.descricao} ${ATENDIMENTOS}`, termo)
        || capacidadesDeAtendimento(catalogo).some((c) => corresponde(`${rotuloDaCapacidade(textos, c.id)} ${c.id}`, termo))))
      ? [capacidade] : [];
  });
}

type Props = {
  catalogo: Catalogo;
  capacidades: CapacidadeDoCatalogo[];
  gravadas: LinhaDeCapacidade[];
  simulacao: Simulacao;
  perfil?: Simulacao;
  papel: Papel;
  editavel: boolean;
  textos: TextosGestao;
  termo: string;
  avaliarAcao: (id: string, ligado: boolean) => ViolacaoDaDelegacao | null;
  avaliarNivel: (nivel: Nivel) => ViolacaoDaDelegacao | null;
  onAcao: (id: string, ligado: boolean) => void;
  onNivel: (nivel: Nivel) => void;
  acoesAbertas?: boolean;
  onAlterarAberturaDasAcoes?: (abertas: boolean) => void;
  onRestaurarAcao?: (id: string) => (() => void) | undefined;
  onRestaurarNivel?: () => void;
};

/** Apenas uma linha de tabela por acesso; nível e ações pertencem à célula de atendimento. */
export function LinhasDeAcessoDeConversa(props: Props) {
  return props.capacidades.map((capacidade) => <LinhaDeAcesso key={capacidade.id} capacidade={capacidade} {...props} />);
}

function LinhaDeAcesso({
  capacidade, catalogo, gravadas, simulacao, perfil, papel, editavel, textos, termo,
  avaliarAcao, avaliarNivel, onAcao, onNivel, onRestaurarAcao, onRestaurarNivel, acoesAbertas, onAlterarAberturaDasAcoes,
}: Props & { capacidade: CapacidadeDoCatalogo }) {
  const descricaoId = useId();
  const estado = simulacao.estados[capacidade.id];
  const gravada = gravadas.find((g) => g.id === capacidade.id);
  if (!estado || !gravada) return null;
  const flagDesligada = gravada.motivo === "FLAG_DESLIGADA";
  const permitido = !flagDesligada && estado.permitido;
  const motivo = motivoDoBloqueio(textos, {
    motivo: flagDesligada ? "FLAG_DESLIGADA" : estado.motivo, alcance: null,
  }, capacidade.nivelMinimo, capacidade.dependencias);
  const violacao = editavel && !motivo ? avaliarAcao(capacidade.id, !permitido) : null;
  const desabilitado = !editavel || motivo !== null || violacao !== null;
  const dica = motivo ?? (violacao ? motivoForaDaAlcada(textos, violacao, capacidade.id) : null);
  const nome = rotuloDaCapacidade(textos, capacidade.id);
  const restaurar = onRestaurarAcao?.(capacidade.id);
  const clientes = capacidade.id === CLIENTES;
  const Icone = clientes ? Headset : MessagesSquare;
  const modulo = clientes ? catalogo.modulos.find((m) => m.id === ATENDIMENTOS) : undefined;
  const niveis = textos.permissoes.niveis;
  const rotuloDeAcesso = (ligado: boolean) => ligado ? textos.permissoes.acessosDeConversa.comAcesso : niveis.SEM_ACESSO;
  const permitidoNoPerfil = !flagDesligada && perfil?.estados[capacidade.id]?.permitido === true;

  return (
    <tr className="border-t border-border align-top">
      <th scope="row" className="px-4 py-3 text-left">
        <div className="flex items-start gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
            <Icone className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-foreground">
              {nome} {capacidade.sensivel && <SeloSensivel textos={textos} />}
            </p>
            <p id={descricaoId} className="mt-1 text-xs font-normal text-muted-foreground">{descricaoDoAcesso(textos, capacidade.id)}</p>
          </div>
        </div>
      </th>
      {perfil && <td className="px-3 py-3 text-xs text-muted-foreground">
        <p>{rotuloDeAcesso(permitidoNoPerfil)}</p>
        {modulo && permitidoNoPerfil && <p className="mt-1">{textos.v2.nivel}: {niveis[perfil.niveis[ATENDIMENTOS]]}</p>}
      </td>}
      <td className="space-y-2 px-3 py-3">
        <div className="flex items-start gap-2">
          <RadioGroup aria-label={nome} aria-describedby={dica ? `${descricaoId} ${descricaoId}-bloqueio` : descricaoId}
            className="grid w-full max-w-60 grid-cols-2" value={permitido ? "COM_ACESSO" : "SEM_ACESSO"} disabled={desabilitado}
            onValueChange={(valor) => { if (!desabilitado) onAcao(capacidade.id, valor === "COM_ACESSO"); }}>
            <RadioItem value="COM_ACESSO" className="px-2 py-1.5 text-xs data-disabled:cursor-default data-disabled:opacity-60">
              {rotuloDeAcesso(true)}
            </RadioItem>
            <RadioItem value="SEM_ACESSO" className="px-2 py-1.5 text-xs data-disabled:cursor-default data-disabled:opacity-60">
              {rotuloDeAcesso(false)}
            </RadioItem>
          </RadioGroup>
        </div>
        {dica && (
          <p id={`${descricaoId}-bloqueio`} className="flex items-center gap-1 text-xs text-muted-foreground">
            <Lock className="size-3 shrink-0" aria-hidden />{dica}
          </p>
        )}
        {!permitido && !motivo && (
          <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
            <Lock className="size-3 shrink-0" aria-hidden />{textos.permissoes.acessosDeConversa.bloqueado}
          </p>
        )}
        {modulo && (
          <>
            {permitido ? (
              <div className="flex items-center gap-2">
                <SeletorDeNivel valor={simulacao.niveis[ATENDIMENTOS]} minimo={modulo.nivelMinimoPermitido}
                  maximo={modulo.nivelMaximoPorPapel[papel]} desabilitado={!editavel}
                  nivelPermitido={(nivel) => avaliarNivel(nivel) === null}
                  rotulo={preencher(textos.permissoes.nivelRotulo, { modulo: nome })}
                  textos={textos} onChange={onNivel} />
                {onRestaurarNivel && <BotaoRestaurar
                  nome={preencher(textos.permissoes.nivelRotulo, { modulo: nome })}
                  textos={textos} onClick={onRestaurarNivel} />}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{preencher(textos.permissoes.acessosDeConversa.nivelInativo, {
                nivel: niveis[simulacao.niveis[ATENDIMENTOS]],
              })}</p>
            )}
            <AcoesDeAtendimento key={termo} catalogo={catalogo} papel={papel} simulacao={simulacao} perfil={perfil}
              habilitadas={permitido} editavel={editavel} textos={textos} termo={termo}
              acoesAbertas={acoesAbertas} onAlterarAberturaDasAcoes={onAlterarAberturaDasAcoes}
              avaliarAcao={avaliarAcao} onAcao={onAcao} onRestaurarAcao={onRestaurarAcao} />
          </>
        )}
      </td>
      {perfil && <td className="px-2 py-2.5 text-center">
        {restaurar && <BotaoRestaurar nome={nome} textos={textos} onClick={restaurar} />}
      </td>}
    </tr>
  );
}

function AcoesDeAtendimento({
  catalogo, papel, simulacao, perfil, habilitadas, editavel, textos, termo, avaliarAcao, onAcao, onRestaurarAcao,
  acoesAbertas, onAlterarAberturaDasAcoes,
}: Pick<Props, "catalogo" | "papel" | "simulacao" | "perfil" | "editavel" | "textos" | "termo" | "avaliarAcao" | "onAcao" | "onRestaurarAcao"
  | "acoesAbertas" | "onAlterarAberturaDasAcoes">
  & { habilitadas: boolean }) {
  const id = useId();
  const capacidades = capacidadesDeAtendimento(catalogo);
  const encontradas = termo ? capacidades.filter((c) => corresponde(`${rotuloDaCapacidade(textos, c.id)} ${c.id}`, termo)) : [];
  const lista = encontradas.length > 0 ? encontradas : capacidades;
  if (lista.length === 0) return null;
  return (
    <details open={acoesAbertas ?? (encontradas.length > 0 || undefined)}
      onToggle={onAlterarAberturaDasAcoes ? (evento) => {
        if (evento.currentTarget.open !== acoesAbertas) onAlterarAberturaDasAcoes(evento.currentTarget.open);
      } : undefined}>
      <summary className="cursor-pointer rounded-md py-1 text-xs font-semibold text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
        {textos.permissoes.acessosDeConversa.acoes}
      </summary>
      {acoesAbertas !== false && <ul className="divide-y divide-border">
        {lista.map((c) => {
          const estado = simulacao.estados[c.id];
          const nome = rotuloDaCapacidade(textos, c.id);
          const permitido = habilitadas && estado.permitido;
          const alcance = c.alcancePorPapel[papel] ?? "MEUS";
          const padrao = perfil && (c.tipo === "ALCANCE_ESTRUTURAL"
            ? perfil.estados[c.id]?.permitido ? textos.permissoes.alcance[alcance] : textos.permissoes.niveis.SEM_ACESSO
            : perfil.estados[c.id]?.permitido ? textos.excecoes.sim : textos.excecoes.nao);
          if (c.tipo === "ALCANCE_ESTRUTURAL") return (
            <li key={c.id} className="flex items-center justify-between gap-2 py-2 text-xs">
              <div>
                <p>{nome}</p>
                {padrao && <p className="text-muted-foreground">{textos.excecoes.colunas.padrao}: {padrao}</p>}
              </div>
              {permitido ? <AlcanceFixo alcance={alcance} textos={textos} />
                : <span className="text-muted-foreground">{textos.permissoes.niveis.SEM_ACESSO}</span>}
            </li>
          );
          const motivo = motivoDoBloqueio(textos, { motivo: estado.motivo, alcance: null }, c.nivelMinimo, c.dependencias);
          const podeEditar = habilitadas && editavel && motivo === null && estado.origem !== "FIXO";
          const violacao = podeEditar ? avaliarAcao(c.id, !permitido) : null;
          const dica = motivo ?? (violacao ? motivoForaDaAlcada(textos, violacao, c.id) : null);
          const restaurar = habilitadas ? onRestaurarAcao?.(c.id) : undefined;
          return (
            <li key={c.id} className="flex items-center justify-between gap-2 py-2 text-xs">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-1.5">
                  {nome} {c.sensivel && <SeloSensivel textos={textos} />}
                </p>
                {padrao && <p className="text-muted-foreground">{textos.excecoes.colunas.padrao}: {padrao}</p>}
                {dica && <p id={`${id}-${c.id}`} className="text-muted-foreground">{dica}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Switch checked={permitido} disabled={!podeEditar || violacao !== null}
                  aria-label={nome} aria-describedby={dica ? `${id}-${c.id}` : undefined}
                  onCheckedChange={(valor) => onAcao(c.id, valor)} />
                {restaurar && <BotaoRestaurar nome={nome} textos={textos} onClick={restaurar} />}
              </div>
            </li>
          );
        })}
      </ul>}
    </details>
  );
}

function BotaoRestaurar({ nome, textos, onClick }: { nome: string; textos: TextosGestao; onClick: () => void }) {
  const rotulo = preencher(textos.excecoes.restaurar, { acao: nome });
  return <Button type="button" variant="ghost" size="icon-sm" className="shrink-0 text-cor-atencao"
    aria-label={rotulo} title={rotulo} onClick={onClick}><RotateCcw className="size-4" aria-hidden /></Button>;
}
