import type { StatusAtendimento } from "./types";

/**
 * Quem pode transferir e finalizar um atendimento — uma regra só para o cabeçalho da conversa e para o menu "⋮" do
 * card (E244). O servidor continua sendo a autoridade; isto só evita oferecer uma ação que ele recusaria.
 *
 * `aguardandoAceite`: convite pendente para o usuário que ainda não entrou — nele, nem o cabeçalho oferece as ações.
 */
export function acoesOperacionaisPermitidas(
  pode: (capacidade: string) => boolean,
  atendimento: { status: StatusAtendimento; aguardandoAceite: boolean },
): { transferir: boolean; finalizar: boolean } {
  const aberto = atendimento.status !== "FINALIZADO" && !atendimento.aguardandoAceite;
  return {
    transferir: aberto && (pode("atendimentos.transferir") || pode("atendimentos.devolver_ia")),
    finalizar: aberto && pode("atendimentos.finalizar"),
  };
}
