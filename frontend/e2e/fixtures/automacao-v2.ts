import type { Page } from "@playwright/test";
import { equipeFixture } from "./equipe-v2";
import { prepararFrontendV2 } from "./frontend-v2";

// E248: dados sintéticos da área Automação (formato das chaves das migrations; nada de cliente real).
const usuarioId = "a0000000-0000-4000-8000-000000000001";
const instante = "2026-12-13T00:00:00Z";

type Tipo = "BOOLEAN" | "INT" | "TEXT";
type Linha = [chave: string, valor: string, tipo: Tipo, extra?: { unidade?: string; valorMin?: number; valorMax?: number }];

export const faqFixture = [
  { pergunta: "Vocês entregam no mesmo dia?", resposta: "Entregamos no mesmo dia para pedidos confirmados até as 11h, dentro da cidade.", ativo: true, categoria: "entrega" },
  { pergunta: "Quais formas de pagamento vocês aceitam?", resposta: "Aceitamos PIX, cartão de crédito em até três vezes e boleto para empresas cadastradas.\nO boleto vence em sete dias.", ativo: true },
  { pergunta: "Tem pedido mínimo?", resposta: "Sim, o pedido mínimo para entrega é de uma caixa fechada.", ativo: true },
  { pergunta: "Qual o prazo de produção?", resposta: "O prazo é de sete dias úteis depois da aprovação da arte. Pedidos maiores são combinados com o comercial.", ativo: true },
  { pergunta: "Vocês fazem instalação?", resposta: "Sim, com equipe própria na cidade. Fora dela, a instalação é orçada à parte.", ativo: true },
  { pergunta: "Como peço um orçamento?", resposta: "Envie o produto, as medidas e a quantidade. Um atendente responde com o valor no mesmo dia.", ativo: true },
  { pergunta: "Tem desconto para revenda?", resposta: "Temos tabela para revendedor com cadastro aprovado.", ativo: false },
  { pergunta: "Qual o endereço da loja?", resposta: "Rua das Palmeiras, 100, Centro. Atendemos de segunda a sexta, das 8h às 18h.", ativo: true },
  { pergunta: "Como funciona a troca?", resposta: "A troca pode ser pedida em até sete dias, com o produto na embalagem original.", ativo: false },
];

export const perfilFixture = [
  "Você é a Vitória, assistente virtual de uma gráfica. Atende pelo WhatsApp com simpatia e objetividade.",
  "", "Como agir:",
  "- Descubra primeiro o que o cliente precisa: produto, medidas, quantidade e prazo.",
  "- Uma pergunta por vez. Mensagens curtas, sem blocos longos de texto.",
  "- Quando o pedido estiver claro, encaminhe para um atendente.",
  "", "O que evitar:", "- Não prometa prazo nem desconto.", "- Não peça documentos pelo WhatsApp.",
].join("\n");

export const mensagensFixture = [
  { chave: "FORA_DO_EXPEDIENTE", texto: "Olá, {{nome}}! Estamos fora do horário. Voltamos {{horario}}.", ativo: true },
  { chave: "TRANSFERENCIA_PARA_ATENDENTE", texto: "{{nome}}, vou te passar para {{atendente}}.", ativo: true },
  { chave: "PEDIDO_DE_AVALIACAO", texto: "Como foi o seu atendimento?", ativo: false },
];

const linhas: Linha[] = [
  ["automacao.habilitada", "true", "BOOLEAN"],
  ["ia.perfil.nome", "Vitória", "TEXT"],
  ["ia.perfil.tom", "Equilibrado", "TEXT"],
  ["ia.perfil.tamanho", "Curtas", "TEXT"],
  ["ia.perfil.instrucoes", perfilFixture, "TEXT"],
  ["ia.saudacao.habilitada", "true", "BOOLEAN"],
  ["ia.comportamento.apresentar_assistente_virtual", "true", "BOOLEAN"],
  ["ia.comportamento.informar_precos_da_base", "false", "BOOLEAN"],
  ["ia.contexto.mensagens", "20", "INT"],
  ["ia.resposta.atraso_segundos", "4", "INT"],
  ["ia.resposta.max_sequencia", "6", "INT"],
  ["ia.distribuicao.lista.so_disponiveis", "true", "BOOLEAN"],
  ["ia.distribuicao.lista.atendente_indisponivel", "ESCOLHA", "TEXT"],
  ["ia.transferir_apos_mensagens", "8", "INT", { unidade: "mensagens", valorMin: 1, valorMax: 50 }],
  ["transferencia.por_lista", "false", "BOOLEAN"],
  ["ia.preenchimento_automatico", "false", "BOOLEAN"],
  ["resumo.limite_diario", "0", "INT", { unidade: "execucoes", valorMin: 0, valorMax: 100000 }],
  ["ia.preenchimento_automatico.intervalo_horas", "12", "INT", { unidade: "horas", valorMin: 1, valorMax: 168 }],
  ["ia.resumo.intervalo_horas", "12", "INT", { unidade: "horas", valorMin: 1, valorMax: 168 }],
  ["ia.resumo.a_cada_mensagens", "10", "INT", { unidade: "mensagens" }],
  ["automacao.comando_reset", "/reiniciar", "TEXT"],
  ["automacao.comando_reset_geral", "/reiniciar-tudo", "TEXT"],
  ["automacao.comando_reset_texto_confirmacao", "Conversa reiniciada. Pode mandar sua mensagem.", "TEXT"],
  ["automacao.saudacao", "Olá! Como posso ajudar?", "TEXT"],
  ["funil.classificacao.habilitada", "false", "BOOLEAN"],
  ["funil.classificacao.inatividade_minutos", "5", "INT", { unidade: "minutos", valorMin: 1, valorMax: 1440 }],
  ["ia.faq", JSON.stringify(faqFixture), "TEXT"],
  ["ia.distribuicao.por_botoes", "false", "BOOLEAN"],
  ["ia.distribuicao.sequencial", "true", "BOOLEAN"],
  ["ia.distribuicao.atendente_vinculado", "true", "BOOLEAN"],
  ["ia.distribuicao.perguntar_preferencia", "false", "BOOLEAN"],
  ["ia.distribuicao.por_setor", "false", "BOOLEAN"],
  ["ia.distribuicao.fila_aguardando_humano", "false", "BOOLEAN"],
  ["ia.distribuicao.ferias_substituicao", "true", "BOOLEAN"],
  ["ia.distribuicao.fora_expediente", JSON.stringify({ ativa: true, avisoFallback: "Recebemos sua mensagem e respondemos no próximo horário." }), "TEXT"],
  ["automacao.mensagens_sistema", JSON.stringify(mensagensFixture), "TEXT"],
  ["sistematicas.somente_horario_comercial", "true", "BOOLEAN"],
  ["sistematicas.expediente", JSON.stringify([1, 2, 3, 4, 5].map((dia) => ({ dia, inicio: "08:00", fim: "18:00" }))), "TEXT"],
  ["sistematicas.meta.template_nome", "aviso_geral", "TEXT"],
  ["sistematicas.meta.template_idioma", "pt_BR", "TEXT"],
  ["sistematicas.meta.parametro_texto", "1", "TEXT"],
  ["avaliacao_atendimento.habilitada", "true", "BOOLEAN"],
  ["avaliacao_atendimento.nps_habilitado", "false", "BOOLEAN"],
  ["avaliacao_atendimento.nps_pergunta", "De 0 a 10, quanto você nos indicaria?", "TEXT"],
  ["automacao_proativa.avaliacao.habilitada", "true", "BOOLEAN"],
  ["atendimento.resposta_avaliacao_no_finalizado", "false", "BOOLEAN"],
  ["atendimento.resposta_avaliacao_janela_minutos", "60", "INT", { unidade: "minutos", valorMin: 1, valorMax: 1440 }],
  ["automacao_proativa.habilitada", "true", "BOOLEAN"],
  ["automacao_proativa.cooldown_horas", "24", "INT", { unidade: "horas", valorMin: 0, valorMax: 720 }],
  ["automacao_proativa.teto_diario_por_lead", "2", "INT", { unidade: "mensagens", valorMin: 1, valorMax: 20 }],
  ["automacao_proativa.campanha.habilitada", "false", "BOOLEAN"],
  ["automacao_proativa.lembrete.habilitada", "true", "BOOLEAN"],
  ["automacao_proativa.outro.habilitada", "false", "BOOLEAN"],
  ["automacao_proativa.follow_up.habilitada", "true", "BOOLEAN"],
  ["followup.encerrar_pos_followup_minutos", "120", "INT", { unidade: "minutos" }],
  ["followup.botao_sim_titulo", "Quero continuar", "TEXT"],
  ["followup.botao_nao_titulo", "Encerrar", "TEXT"],
  ["followup.botao_sim_id", "followup_sim", "TEXT"],
  ["automacao_proativa.fidelizacao.habilitada", "true", "BOOLEAN"],
  ["automacao_proativa.festiva.habilitada", "false", "BOOLEAN"],
  ["automacao_proativa.aniversario.habilitada", "false", "BOOLEAN"],
  ["fidelizacao.excluir_finalizados", "false", "BOOLEAN"],
  ["atendimento.finalizar_fim_expediente.habilitado", "false", "BOOLEAN"],
  ["atendimento.finalizar_inativos.habilitado", "true", "BOOLEAN"],
  ["atendimento.finalizar_apos_horas", "24", "INT", { unidade: "horas", valorMin: 1, valorMax: 720 }],
  ["atendimentos.limite_sem_resposta_minutos", "30", "INT", { unidade: "minutos", valorMin: 1, valorMax: 1440 }],
  ["atendimento.finalizacao_em_massa.limite_por_operacao", "500", "INT", { valorMin: 1, valorMax: 5000 }],
  ["atendimento.finalizacao_em_massa.periodo_maximo_dias", "90", "INT", { unidade: "dias", valorMin: 1, valorMax: 365 }],
  ["atendimento.finalizacao_em_massa.lote", "100", "INT", { valorMin: 1, valorMax: 500 }],
  ["anexo.tamanho_maximo_imagem_mb", "5", "INT", { unidade: "MB" }],
  ["alerta.horario_cliente.inicio", "08:00", "TEXT"],
  ["alerta.horario_cliente.fim", "18:00", "TEXT"],
  ["alerta.horario_cliente.seg", "padrao", "TEXT"],
  ["alerta.horario_cliente.ter", "padrao", "TEXT"],
  ["alerta.horario_cliente.qua", "padrao", "TEXT"],
  ["alerta.horario_cliente.qui", "padrao", "TEXT"],
  ["alerta.horario_cliente.sex", "padrao", "TEXT"],
  ["alerta.horario_cliente.sab", "08:00-12:00", "TEXT"],
  ["alerta.horario_cliente.dom", "fechado", "TEXT"],
  ["presenca.automatica", "true", "BOOLEAN"],
  ["campanhas.teto_diario_instancia", "200", "INT"],
];

export const parametrosFixture = linhas.map(([chave, valor, tipo, extra]) => ({
  chave, valor, tipo, unidade: null, valorMin: null, valorMax: null, descricao: null, atualizadoEm: instante, ...extra,
}));

export interface OpcoesAutomacao {
  parametros?: typeof parametrosFixture;
  papel?: "ADMINISTRADOR" | "GESTOR" | "SUBGESTOR" | "ATENDENTE";
  podeEditar?: boolean;
  /** Sem `gestao_layout_v2`, abre o layout V1. */
  features?: string[];
}

/** Monta a área Automação V2 sem backend. Devolve as escritas feitas em `/automacao/config`. */
export async function prepararAutomacaoV2(page: Page, opcoes: OpcoesAutomacao = {}) {
  const { papel = "ADMINISTRADOR", podeEditar = true, features = ["gestao_layout_v2"] } = opcoes;
  const fixture = await prepararFrontendV2(page, { features });
  let parametros = (opcoes.parametros ?? parametrosFixture).map((item) => ({ ...item }));
  const escritas: { chave: string; valor: string }[] = [];
  await page.route("**/api/auth/refresh", (rota) => rota.fulfill({
    json: { accessToken: ["fixture", Buffer.from(JSON.stringify({ sub: usuarioId, papel })).toString("base64url"), "unsigned"].join("."), expiraEmSegundos: 3600 },
  }));
  const capacidades = ["automacao.ver", "clientes.acessar", "equipe.ver", ...(podeEditar ? ["automacao.editar_parametros", "automacao.regras", "equipe.disponibilidade_ia"] : [])];
  await page.route("**/api/v1/gestao/permissoes/minhas", (rota) => rota.fulfill({ json: {
    usuarioId, papel, revisao: "fixture", acessaGestao: true,
    capacidades: Object.fromEntries(capacidades.map((chave) => [chave, { permitido: true, motivo: "PERMITIDO", alcance: "TODOS" }])),
  } }));
  await page.route("**/api/v1/automacao/**", async (rota) => {
    const caminho = new URL(rota.request().url()).pathname.replace("/api/v1/automacao", "");
    if (rota.request().method() === "PUT" && /^\/config\/[^/]+$/.test(caminho) && caminho !== "/config/resumo-ia") {
      const chave = decodeURIComponent(caminho.slice("/config/".length));
      const { valor } = rota.request().postDataJSON() as { valor: string };
      escritas.push({ chave, valor });
      parametros = parametros.map((item) => (item.chave === chave ? { ...item, valor } : item));
      await rota.fulfill({ json: parametros.find((item) => item.chave === chave) });
      return;
    }
    const respostas: Record<string, unknown> = {
      "/config": parametros,
      "/config/recursos-ia": { resumo: { ativo: true, gatilho: "AO_FINALIZAR", quantidadeMensagens: 10 }, preenchimentoAutomatico: false },
      "/telemetria": { mensagensEnviadas: 128, clientesTransferidos: 14, conexaoAutomacaoAtiva: true, crmOnline: true, atualizadoEm: instante },
      "/follow-ups": [{ id: "f1", nome: "Follow-up 1", tempoMinutos: 60, texto: "Ainda posso ajudar?", ativo: true }],
      "/fidelizacao": [{ id: "r1", diasSemContato: 30, mensagem: "Faz tempo que não nos falamos!", ativo: true }],
      "/fidelizacao/configuracao": [
        { chave: "fidelizacao.aniversario.habilitado", valor: "false", unidade: null, tipo: "BOOLEAN", descricao: null },
        { chave: "fidelizacao.aniversario.mensagem", valor: "Feliz aniversário!", unidade: null, tipo: "TEXT", descricao: null },
      ],
      "/fidelizacao/datas-festivas": [],
    };
    if (caminho in respostas) await rota.fulfill({ json: respostas[caminho] });
    else await rota.fulfill({ status: 501, json: { detail: "Rota não prevista pela fixture local." } });
  });
  await page.route(/\/api\/v1\/usuarios(\?.*)?$/, (rota) => rota.fulfill({ json: equipeFixture }));
  await page.route("**/api/v1/etapas**", (rota) => rota.fulfill({ json: [
    { id: "e1", nome: "Novo contato", ordem: 1, corVisual: null, resultado: "EM_ANDAMENTO", descricao: null },
    { id: "e2", nome: "Fechado", ordem: 2, corVisual: null, resultado: "GANHO", descricao: null },
  ] }));
  return { ...fixture, escritas };
}
