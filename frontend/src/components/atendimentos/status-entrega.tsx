"use client";

import { AlertTriangle, Check, CheckCheck, Clock } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useTextos } from "@/lib/config/textos-provider";
import type { ErroDeEntrega, StatusEntrega } from "@/lib/atendimento/types";

type Props = {
  status: StatusEntrega;
  erroEntrega?: ErroDeEntrega | null;
  onReenviar?: () => void;
  compacto?: boolean;
};

const CODIGOS_DE_FALHA_DO_CRM = [
  "Z_API_CITACAO_SEM_CORRELACAO",
  "REFERENCIA_DE_OUTRO_CANAL",
  "CITACAO_NAO_SUPORTADA_PELO_CANAL",
  "NUMERO_NAO_ENCONTRADO_NO_WHATSAPP",
];

/** relógio / ✓ / ✓✓ / ✓✓ azul / ⚠ com reenviar — o ciclo de entrega do prompt E11. */
export function StatusEntregaIcone({ status, erroEntrega = null, onReenviar, compacto = false }: Props) {
  const textos = useTextos().atendimentos.mensagem;

  // E251: o servidor reabriu a mensagem (PENDENTE + marca) e vai tentar uma vez mais; nao e falha.
  if (status === "PENDENTE" && erroEntrega?.reenvioAutomatico) {
    return (
      <span className="inline-flex items-center gap-1" title={textos.tentandoReenviar} role="status" aria-label={textos.tentandoReenviar}>
        <Clock className="size-3.5" aria-hidden />
        {!compacto && <span aria-hidden>{textos.tentandoReenviar}</span>}
      </span>
    );
  }

  if (status === "FALHOU") {
    if (compacto) return <span title={textos.status.falhou} role="status" aria-label={textos.status.falhou}>
      <AlertTriangle className="size-3.5 text-destructive" aria-hidden />
    </span>;
    const motivosConhecidos: Record<string, string> = textos.motivosFalhaEntrega;
    // Codigos estaveis do CRM tem texto proprio; catalogo antigo sem a chave nunca expoe o codigo tecnico.
    const codigoDoCrm = CODIGOS_DE_FALHA_DO_CRM.includes(erroEntrega?.titulo ?? "");
    const motivo =
      codigoDoCrm
        ? motivosConhecidos[erroEntrega!.titulo!] ?? textos.motivoFalhaNaoInformado
        : erroEntrega?.codigo === -1
        ? textos.envioNaoConfirmado ?? textos.motivoFalhaNaoInformado
        : erroEntrega?.codigo === null || erroEntrega?.codigo === undefined
        ? erroEntrega?.titulo ?? textos.motivoFalhaNaoInformado
        : motivosConhecidos[String(erroEntrega.codigo)]
          ?? erroEntrega.titulo
          ?? textos.motivoFalhaNaoInformado;
    // O balao de saida e sempre bg-primary: text-destructive (calibrado para fundo claro, ver
    // design/TOKENS.md) fica quase invisivel ali. text-mensagem-falha-texto e o token proprio de
    // "erro sobre o balao de saida"; quando o tema nao o define, cai em sidebarItemTextoPerigo (o que
    // este componente usava antes), entao temas existentes renderizam exatamente como antes.
    return (
      <span
        className="inline-flex items-center gap-1 text-xs text-mensagem-falha-texto"
        title={erroEntrega?.codigo === null || erroEntrega?.codigo === undefined || erroEntrega?.codigo === -1
          ? undefined
          : String(erroEntrega.codigo)}
      >
        <AlertTriangle className="size-3.5" aria-hidden />
        {textos.status.falhou}
        {motivo && <span>{motivo}</span>}
        {onReenviar && (
          <Button
            type="button"
            variant="link"
            size="xs"
            className="h-auto p-0 text-xs text-mensagem-falha-texto"
            onClick={onReenviar}
          >
            {textos.reenviar}
          </Button>
        )}
      </span>
    );
  }

  const mapa: Record<
    Exclude<StatusEntrega, "FALHOU">,
    { icone: React.ReactNode; rotulo: string }
  > = {
    PENDENTE: { icone: <Clock className="size-3.5" aria-hidden />, rotulo: textos.status.pendente },
    ENVIADO: { icone: <Check className="size-3.5" aria-hidden />, rotulo: textos.status.enviado },
    ENTREGUE: {
      icone: <CheckCheck className="size-3.5" aria-hidden />,
      rotulo: textos.status.entregue,
    },
    // LIDO precisa se distinguir de ENTREGUE (mesmo ícone CheckCheck). O token dedicado é um
    // verde claro calibrado para o balão azul; corSucesso é escuro demais sobre essa superfície.
    LIDO: {
      icone: <CheckCheck className="size-3.5 text-mensagem-lida-texto" aria-hidden />,
      rotulo: textos.status.lido,
    },
  };

  const { icone, rotulo } = mapa[status];
  // Herda a cor opaca do rodapé; LIDO mantém o ícone semântico distinto.
  return (
    <span className="inline-flex items-center gap-1" title={rotulo} role="status" aria-label={rotulo}>
      {icone}
      {!compacto && <span aria-hidden>{rotulo}</span>}
    </span>
  );
}
