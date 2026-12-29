import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { VisaoGeralDashboard } from "../../src/lib/dashboard/types";
import type { SnapshotOperacional } from "../../src/lib/atendimento/painel-operacional";
import type { ChatContato, ChatConversa } from "../../src/lib/chat-interno/types";

interface OpcoesFrontendV2 {
  features?: string[];
  quantidade?: number;
  tema?: Record<string, unknown>;
  dashboard?: VisaoGeralDashboard;
  painelOperacional?: SnapshotOperacional;
  contatosChat?: ChatContato[];
  acessaEquipe?: boolean;
  acessaClientes?: boolean;
  /** Telefone sintético dos leads (janela de ligação, E236). Ausente = lead sem telefone, como antes. */
  telefoneDoLead?: string;
  /** Concede `atendimentos.iniciar_conversa` (botão + Novo atendimento). Ausente = como antes. */
  iniciaConversa?: boolean;
  /** Abre a Gestão sem ligar `equipe.ver`. Ausente = segue `acessaEquipe`, como antes. */
  acessaGestao?: boolean;
  capacidadesExtras?: string[];
}

export const temaFixture = JSON.parse(readFileSync(resolve("../backend/crm-app/src/main/resources/tema.json"), "utf8"));

// Dados sintéticos exclusivos da suíte, sem nomes, números ou mensagens do mockup.
const usuarioId = "a0000000-0000-4000-8000-000000000001";
const instante = new Date().toISOString();
export const cartoesFixture = Array.from({ length: 15 }, (_, indice) => ({
  atendimentoId: `b0000000-0000-4000-8000-${String(indice + 1).padStart(12, "0")}`,
  leadId: `c0000000-0000-4000-8000-${String(indice + 1).padStart(12, "0")}`,
  leadNome: `Contato de verificação ${indice + 1}`,
  leadFotoUrl: null, leadEmpresa: null, canalTipo: "WHATSAPP",
  etapaId: null, etapaNome: null, etapaCor: null,
  status: "EM_ATENDIMENTO", atendenteId: usuarioId, atendenteNome: "Pessoa de teste",
  ultimaMensagemPreview: "Mensagem sintética para validar a apresentação.",
  ultimaMensagemRemetenteTipo: "LEAD", ultimaMensagemEm: instante,
  ultimaMensagemDoLeadEm: instante, naoLidas: indice % 3,
}));

export async function prepararFrontendV2(page: Page, opcoes: OpcoesFrontendV2 = {}) {
  const { features = [], quantidade = 15, tema: temaDaFixture = temaFixture, dashboard, painelOperacional, contatosChat, acessaEquipe = false, acessaClientes = true, telefoneDoLead, iniciaConversa = false, acessaGestao = acessaEquipe, capacidadesExtras = [] } = opcoes;
  const cartoes = cartoesFixture;
  await page.request.post(`http://127.0.0.1:${process.env.FIXTURE_CONFIG_PORT ?? 38981}/__fixture/tema`, { data: temaDaFixture });
  const chamadas: string[] = [];
  const requisicoes: string[] = [];
  const desconhecidas: string[] = [];
  const conversasChat: ChatConversa[] = [];
  await page.context().addCookies([{
    name: "synapse_refresh", value: "fixture-local-sem-autenticacao-real",
    url: "http://127.0.0.1:3105", httpOnly: true,
  }]);
  await page.route("**/api/auth/refresh", (rota) => rota.fulfill({
    json: {
      accessToken: ["fixture", Buffer.from(JSON.stringify({ sub: usuarioId, papel: "ATENDENTE" })).toString("base64url"), "unsigned"].join("."),
      expiraEmSegundos: 3600,
    },
  }));
  await page.routeWebSocket(/\/ws/, (ws) => {
    ws.onMessage((frame) => {
      if (String(frame).startsWith("CONNECT")) ws.send("CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0");
    });
  });
  await page.route("**/api/v1/**", async (rota) => {
    const url = new URL(rota.request().url());
    const caminho = url.pathname.replace("/api/v1", "");
    chamadas.push(caminho);
    requisicoes.push(url.pathname + url.search);
    const cartao = cartoes.find((item) => caminho.includes(item.atendimentoId) || caminho.includes(item.leadId)) ?? cartoes[0];
    let corpo: unknown;
    if (caminho === "/config/features") corpo = features;
    else if (caminho === "/chat-interno/contatos" && contatosChat) corpo = contatosChat;
    else if (caminho === "/chat-interno/conversas" && contatosChat) corpo = conversasChat;
    else if (caminho === "/chat-interno/conversas/direta" && contatosChat) {
      const contato = contatosChat.find(({ id }) => id === rota.request().postDataJSON().usuarioId);
      if (!contato) { await rota.fulfill({ status: 404 }); return; }
      const conversa = { id: contato.id, tipo: "DIRETA" as const, participantes: contato.nome, ultimaMensagem: null, ultimaMensagemEm: null, naoLidas: 0 };
      if (!conversasChat.some(({ id }) => id === conversa.id)) conversasChat.push(conversa);
      corpo = { id: conversa.id };
    }
    else if (caminho.startsWith("/chat-interno/conversas/") && caminho.endsWith("/mensagens") && contatosChat) {
      corpo = { mensagens: [], proximoCursor: null };
    }
    else if (caminho === "/dashboard/visao-geral" && dashboard) corpo = dashboard;
    else if (caminho === "/config/tema") corpo = temaDaFixture;
    else if (caminho === "/config/logo") { await rota.fulfill({ status: 204 }); return; }
    else if (caminho === "/leads/integracoes/darwin") corpo = { habilitado: false };
    else if (caminho === "/gestao/permissoes/minhas") corpo = {
      usuarioId, papel: "ATENDENTE", revisao: "fixture",
      acessaGestao,
      capacidades: Object.fromEntries(["atendimentos.ver", "atendimentos.responder", "contatos.ver", "contatos.editar", ...(features.includes("chat_interno") ? ["chat_interno.usar"] : []), ...(acessaClientes ? ["clientes.acessar"] : []), ...(dashboard ? ["dashboard.ver"] : []), ...(painelOperacional ? ["atendimentos.painel_operacional"] : []), ...(acessaEquipe ? ["equipe.ver"] : []), ...(iniciaConversa ? ["atendimentos.iniciar_conversa"] : []), ...capacidadesExtras].map((chave) => [chave, { permitido: true, alcance: "MEUS" }])),
    };
    else if (caminho === "/me") corpo = { id: usuarioId, nome: "Pessoa de teste", papel: "ATENDENTE", presenca: "ONLINE", usuarioTeste: false };
    else if (caminho === "/config/canal") corpo = { exigeTemplateForaDaJanela: false, gerenciaTemplates: false };
    else if (caminho === "/atendimentos/configuracao-composer") corpo = { tempoNotificacaoSegundos: 8 };
    else if (caminho === "/atendimentos/painel-operacional" && painelOperacional) corpo = painelOperacional;
    else if (caminho === "/atendimentos/painel-operacional/fila" && painelOperacional) {
      const recorte = url.searchParams.get("recorte");
      corpo = {
        itens: recorte === "ATIVOS" || recorte === "EM_ABERTO"
          ? cartoes.slice(0, painelOperacional.equipe[0]?.contagens.ativos ?? 0).map((item) => ({
            ...item,
            atividadeEm: item.ultimaMensagemEm,
            esperaDesde: null,
          }))
          : [],
        proximoCursor: null,
      };
    }
    else if (caminho === "/atendimentos/destinos-de-transferencia") corpo = [{ id: "a0000000-0000-4000-8000-000000000002", nome: "Colega de verificação", papel: "ATENDENTE" }];
    else if (caminho === "/ferias/vigentes") corpo = [];
    else if (caminho === "/atendimentos/inbox") corpo = { itens: cartoes.slice(0, quantidade), proximoCursor: null };
    else if (caminho === "/atendimentos/contagem") corpo = { TODOS: quantidade, ATIVOS: quantidade, PENDENTES: 0, POTENCIAIS: 0, FINALIZADOS: 0 };
    else if (caminho.endsWith("/estado")) corpo = { cartao, versao: 1, participantes: [], usuarioAtualEhResponsavel: true, usuarioAtualParticipa: false, podeEnviar: true };
    else if (caminho.endsWith("/leitura")) { await rota.fulfill({ status: 204 }); return; }
    // E244: marcas pessoais do card. O ouvinte de notificações lê os silenciados em toda página.
    else if (caminho === "/atendimentos/silenciados") corpo = [];
    else if (/^\/atendimentos\/[^/]+\/(nao-lida|fixado|silenciado)$/.test(caminho)) { await rota.fulfill({ status: 204 }); return; }
    else if (caminho.endsWith("/mensagens")) corpo = { mensagens: [{
      id: "d0000000-0000-4000-8000-000000000001", atendimentoId: cartao.atendimentoId,
      remetenteTipo: "LEAD", remetenteId: null, remetenteNome: null, tipo: "TEXTO",
      conteudo: "Mensagem sintética para verificar o histórico.", midiaUrl: null,
      midiaMetadados: null, opcoes: null, statusEntrega: "ENTREGUE", erroEntrega: null, enviadoEm: instante,
    }], proximoCursor: null };
    else if (caminho.endsWith("/informacoes-do-chatbot")) corpo = { habilitado: false, cards: [], proximoCursor: null };
    else if (caminho.endsWith("/resumo-ia") || caminho.endsWith("/pedido-entrada/meu") || caminho.endsWith("/avaliacao")) corpo = null;
    else if (caminho === "/usuarios/me/presenca") corpo = { status: "ONLINE" };
    else if (caminho === "/leads/filtrar" && telefoneDoLead) corpo = {
      leads: cartoes.slice(0, 6).map((item, indice) => ({
        id: item.leadId, nome: item.leadNome, fotoUrl: null, telefone: `${telefoneDoLead}${indice}`, empresa: null, localizacao: null,
        status: "EM_ATENDIMENTO", etapaAtendimentoId: null, atendenteResponsavelId: usuarioId, numAtendimentos: 1, numMensagens: 1,
        criadoEm: instante, ultimaInteracaoEm: instante, tags: [],
      })),
      pagina: 0, temMais: false,
    };
    else if (/^\/leads\/[^/]+(?:\/agenda)?$/.test(caminho)) corpo = {
      id: cartao.leadId, nome: cartao.leadNome, fotoUrl: null, telefone: telefoneDoLead ? `${telefoneDoLead}0` : null,
      email: null, cpf: null, empresa: null, codigo: null, localizacao: null,
      canalOrigemId: null, status: "EM_ATENDIMENTO", etapaAtendimentoId: null,
      atendenteResponsavelId: usuarioId, notas: null, resumoIa: null, resumoIaAtualizadoEm: null,
      numAtendimentos: 1, numMensagens: 1, criadoEm: instante, dadosCustomizados: {},
    };
    else if (/^\/leads\/[^/]+\/timeline$/.test(caminho)) corpo = { eventos: [], pagina: 0, temMais: false };
    else if (caminho.endsWith("/midias/contagem")) corpo = { imagens: 0, videos: 0, audios: 0, documentos: 0, total: 0 };
    else if (caminho === "/lembretes") corpo = { lembretes: [], total: 0 };
    else if (caminho === "/mensagens-programadas") corpo = { mensagens: [], total: 0 };
    else if (["/etapas", "/tags", "/campos-customizados", "/canais", "/usuarios", "/mensagens-rapidas"].includes(caminho) || caminho.endsWith("/tags") || caminho.endsWith("/participantes") || caminho.endsWith("/pedidos-entrada")) corpo = [];
    else {
      desconhecidas.push(caminho);
      await rota.fulfill({ status: 501, json: { detail: "Rota não prevista pela fixture local." } });
      return;
    }
    await rota.fulfill({ json: corpo });
  });
  return { chamadas, requisicoes, desconhecidas };
}
