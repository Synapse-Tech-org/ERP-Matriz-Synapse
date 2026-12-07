/**
 * FONTE DE DEMONSTRAÇÃO da Telefonia (E236 §3.2). Nomes, números, ramais e valores são fictícios,
 * copiados do mockup TelefoniaV2.dc.html, e nunca viram regra de negócio. Este arquivo só é
 * carregado por `import()` dinâmico (porta.ts) com a flag `telefonia` ligada — fica fora do bundle
 * principal. Nenhuma chamada de rede.
 */
import { CONFIGURACAO_DE_GRAVACAO_PADRAO, modoNoCanal } from "./gravacao";
import type { FonteDeTelefonia } from "./porta";
import { isoLocal, janelasDoPeriodo, paraDataLocal, somarDias, unidadeDoPeriodo, type Periodo } from "./periodo";
import type {
  Agora,
  Canal,
  Chamada,
  Direcao,
  LigacaoRecente,
  ListaDeChamadas,
  MembroDaEquipe,
  PainelDaTelefonia,
  PainelDeRamais,
  PassoDoCaminho,
  PontoDaSerie,
  SerieDeLigacoes,
  StatusDaChamada,
} from "./tipos";

const HORAS_DO_EXPEDIENTE = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
const HOJE_POR_HORA = {
  fixoAtendidas: [5, 9, 12, 10, 6, 4, 9, 11, 9, 5],
  fixoPerdidas: [1, 2, 1, 2, 1, 1, 2, 1, 1, 0],
  whatsappAtendidas: [4, 8, 11, 13, 9, 7, 12, 14, 10, 6],
  whatsappPerdidas: [1, 1, 2, 2, 1, 1, 2, 1, 2, 1],
};
const SAZONALIDADE = [0.68, 0.72, 0.79, 0.83, 0.82, 0.91, 1, 0.97, 0.88, 0.93, 0.95, 0.8];
const CANAIS = {
  fixo: { parcelaRecebida: 0.725, conversa: 168, espera: 16, parcelaGravada: 0.85 },
  whatsapp: { parcelaRecebida: 0.617, conversa: 245, espera: 11, parcelaGravada: 1 },
};
const ATENDENTES = [
  { id: "u3", nome: "Daiane Rocha", ramal: "21", fixo: 14, whatsapp: 24, perdidas: 4, falado: 8280 },
  { id: "u4", nome: "Eduarda Nunes", ramal: "22", fixo: 15, whatsapp: 26, perdidas: 3, falado: 9060 },
  { id: "u7", nome: "Rafael Alves", ramal: "20", fixo: 24, whatsapp: 7, perdidas: 5, falado: 3480 },
  { id: "u6", nome: "Clayton Dias", ramal: "24", fixo: 12, whatsapp: 17, perdidas: 6, falado: 6000 },
  { id: "u5", nome: "Nayara Melo", ramal: "23", fixo: 9, whatsapp: 13, perdidas: 5, falado: 4320 },
  { id: "u2", nome: "Ana Beatriz", ramal: "30", fixo: 6, whatsapp: 7, perdidas: 3, falado: 3060 },
];
const RETORNOS = [
  { nome: "Vidraçaria Lago Sul", numero: "(61) 98102-3344", canal: "whatsapp", lead: true, minutos: 6, nota: "2 tentativas" },
  { nome: null, numero: "(61) 99812-4471", canal: "fixo", lead: false, minutos: 14, nota: "Desistiu após 41 s" },
  { nome: "Construtora Alvorada", numero: "(61) 99540-1187", canal: "whatsapp", lead: true, minutos: 31, nota: "Ligou de novo depois de 1 mensagem" },
  { nome: "Marcos Teixeira", numero: "(61) 3201-7788", canal: "fixo", lead: true, minutos: 48, nota: "Deixou recado de 42 s" },
  { nome: null, numero: "(61) 98144-0920", canal: "whatsapp", lead: false, minutos: 62, nota: "Número novo" },
  { nome: "Esquadrias Planalto", numero: "(61) 3354-9020", canal: "fixo", lead: true, minutos: 83, nota: "Fora do grupo de toque" },
  { nome: "Juliana Prado", numero: "(61) 99230-6612", canal: "whatsapp", lead: true, minutos: 121, nota: "1 tentativa" },
] as const;
const AO_VIVO = [
  { quem: "Eduarda", outro: "Construtora Ribeiro", canal: "whatsapp", segundos: 192, detalhe: "WhatsApp da empresa" },
  { quem: "Ramal 20", outro: "(61) 3345-2210", canal: "fixo", segundos: 48, detalhe: "Linha 1 · (61) 3033-4000 · recebida" },
  { quem: "Ramal 24", outro: "Marmoraria Central", canal: "fixo", segundos: 305, detalhe: "Linha 2 · (61) 3033-4001 · feita" },
  { quem: "Ramal 22", outro: "(61) 3397-0021", canal: "fixo", segundos: 12, detalhe: "Linha 3 · (61) 3033-4002 · recebida" },
  { quem: "Ramal 21", outro: "Ramal 40 · Expedição", canal: "interno", segundos: 21, detalhe: "Daiane → Expedição" },
  { quem: "Ramal 30", outro: "Ramal 10 · Diretoria", canal: "interno", segundos: 95, detalhe: "Ana Beatriz → Jardel" },
] as const;

type LinhaDeChamada = [string, Canal, Direcao, string, string | null, boolean, string | null, string | null, string, number, number, StatusDaChamada, boolean, boolean];
// [id, canal, direção, nome, número, lead, atendente, ramal, hora, espera, duração, status, gravação, vídeo]
const CHAMADAS: LinhaDeChamada[] = [
  ["c1", "whatsapp", "recebida", "Vidraçaria Lago Sul", "(61) 98102-3344", true, null, null, "16:44", 32, 0, "perdida", false, false],
  ["c2", "fixo", "recebida", "Marcos Teixeira", "(61) 3201-7788", true, "Rafael Alves", "20", "16:38", 25, 42, "caixa_postal", true, false],
  ["c3", "whatsapp", "feita", "Construtora Alvorada", "(61) 99540-1187", true, "Daiane Rocha", "21", "16:30", 8, 312, "atendida", true, false],
  ["c4", "fixo", "recebida", "Esquadrias Planalto", "(61) 3354-9020", true, "Eduarda Nunes", "22", "16:21", 9, 228, "atendida", true, false],
  ["c5", "interno", "interna", "Ramal 20 → Ramal 10", "Rafael Alves → Jardel Souza", false, "Jardel Souza", "10", "16:18", 4, 74, "interna", false, false],
  ["c6", "whatsapp", "recebida", "Juliana Prado", "(61) 99230-6612", true, "Clayton Dias", "24", "16:05", 12, 186, "atendida", true, false],
  ["c7", "fixo", "feita", "Mercado Bom Preço", "(61) 3345-2210", false, "Clayton Dias", "24", "15:58", 6, 95, "atendida", true, false],
  ["c8", "fixo", "recebida", "(61) 99812-4471", null, false, null, null, "15:52", 41, 0, "desistiu", false, false],
  ["c9", "whatsapp", "recebida", "Arq. Fernanda Lins", "(61) 99187-3020", true, "Eduarda Nunes", "22", "15:40", 7, 402, "atendida", true, true],
  ["c10", "fixo", "recebida", "Vidros & Cia Taguatinga", "(61) 3562-1180", true, "Daiane Rocha", "21", "15:31", 14, 264, "atendida", true, false],
  ["c11", "whatsapp", "feita", "(61) 98144-0920", null, false, "Nayara Melo", "23", "15:12", 30, 0, "sem_resposta", false, false],
  ["c12", "interno", "interna", "Ramal 21 → Ramal 40", "Daiane Rocha → Expedição", false, "Expedição", "40", "15:05", 3, 58, "interna", false, false],
  ["c13", "fixo", "recebida", "Condomínio Parque Sul", "(61) 3034-7712", true, "Rafael Alves", "20", "14:55", 18, 142, "atendida", true, false],
  ["c14", "whatsapp", "recebida", "Rodrigo Menezes", "(61) 99415-2088", true, "Ana Beatriz", "30", "14:40", 9, 515, "atendida", true, false],
  ["c15", "fixo", "recebida", "Marmoraria Central", "(61) 3397-4410", true, "Clayton Dias", "24", "14:22", 22, 201, "atendida", true, false],
  ["c16", "interno", "interna", "Ramal 20 → Ramal 23", "Rafael Alves → Nayara Melo", false, null, "23", "14:10", 20, 0, "interna_nao_atendida", false, false],
  ["c17", "whatsapp", "recebida", "Paula Andrade", "(61) 99702-5531", true, "Daiane Rocha", "21", "13:58", 5, 233, "atendida", true, false],
  ["c18", "fixo", "feita", "Construtora Ribeiro", "(61) 3328-0904", true, "Eduarda Nunes", "22", "13:41", 7, 377, "atendida", true, false],
  ["c19", "whatsapp", "recebida", "(61) 99677-1203", null, false, null, null, "13:30", 28, 0, "perdida", false, false],
  ["c20", "fixo", "recebida", "Vidraçaria Lago Sul", "(61) 98102-3344", true, "Rafael Alves", "20", "11:12", 11, 96, "atendida", true, false],
];
const RAMAIS = [
  { numero: "10", posicao: "Diretoria", usuario: "Jardel Souza", registrado: true, aparelho: "Yealink T46U", latencia: 14, c: [9, 5, 4, 0], falado: 1880, media: 208, recados: 0 },
  { numero: "20", posicao: "Recepção", usuario: "Rafael Alves", registrado: true, aparelho: "Yealink T43U", latencia: 11, c: [38, 33, 5, 5], falado: 3490, media: 91, recados: 1 },
  { numero: "21", posicao: "Comercial", usuario: "Daiane Rocha", registrado: true, aparelho: "Softphone no CRM", latencia: 22, c: [18, 10, 7, 1], falado: 945, media: 53, recados: 0 },
  { numero: "22", posicao: "Comercial", usuario: "Eduarda Nunes", registrado: true, aparelho: "Grandstream GXP1625", latencia: 9, c: [17, 11, 6, 0], falado: 2462, media: 145, recados: 0 },
  { numero: "23", posicao: "Comercial", usuario: "Nayara Melo", registrado: false, aparelho: "Yealink T31P", latencia: null, c: [11, 8, 3, 2], falado: 1360, media: 124, recados: 2 },
  { numero: "24", posicao: "Comercial", usuario: "Clayton Dias", registrado: true, aparelho: "Yealink T31P", latencia: 16, c: [15, 9, 6, 2], falado: 2295, media: 153, recados: 0 },
  { numero: "30", posicao: "Coordenação", usuario: "Ana Beatriz", registrado: true, aparelho: "Softphone no CRM", latencia: 27, c: [8, 5, 3, 1], falado: 1170, media: 146, recados: 0 },
  { numero: "40", posicao: "Expedição", usuario: "Ramal compartilhado · fábrica", registrado: true, aparelho: "Intelbras TIP 125", latencia: 31, c: [12, 9, 3, 1], falado: 848, media: 70, recados: 0 },
] as const;
const OCUPACAO = { capacidade: 4, horas: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18], pico: [2, 3, 4, 4, 3, 2, 3, 4, 3, 2, 1], bloqueios: [0, 1, 6, 9, 2, 0, 1, 5, 2, 0, 0] };
const RECADOS = [
  { de: "Marcos Teixeira", ramal: "20", minutos: 48, duracao: 42 },
  { de: "(61) 3397-0021", ramal: "23", minutos: 120, duracao: 18 },
  { de: "Fornecedor Temperados BSB", ramal: "23", minutos: 180, duracao: 57 },
];
/** Janela de ligação (LigacaoV2.dc.html): o softphone da demonstração é o ramal 10. */
const MEU_RAMAL = "10";
const MEU_NOME = "Jardel Souza";
export const EQUIPE_DA_DEMONSTRACAO: readonly MembroDaEquipe[] = [
  { ramal: "20", nome: "Rafael Alves", funcao: "Recepção", situacao: "disponivel" },
  { ramal: "21", nome: "Daiane Rocha", funcao: "Comercial", situacao: "disponivel" },
  { ramal: "22", nome: "Eduarda Nunes", funcao: "Comercial", situacao: "em_ligacao" },
  { ramal: "24", nome: "Clayton Dias", funcao: "Comercial", situacao: "disponivel" },
  { ramal: "30", nome: "Ana Beatriz", funcao: "Coordenação", situacao: "disponivel" },
  { ramal: "40", nome: "Expedição", funcao: "Fábrica · compartilhado", situacao: "disponivel" },
  { ramal: "23", nome: "Nayara Melo", funcao: "Comercial", situacao: "offline" },
  { ramal: "9000", nome: "Grupo Comercial", funcao: "toca em todos", situacao: "grupo" },
];
// [canal, resultado, nome, número, ramal, descrição, minutos atrás, duração]
const RECENTES: ReadonlyArray<[Canal, LigacaoRecente["resultado"], string, string | null, string | null, string | null, number, number | null]> = [
  ["whatsapp", "feita", "Marcos Vinícius", "(61) 99812-3345", null, "Vidraçaria Cristal Clara", 38, 192],
  ["fixo", "perdida", "Camila Nunes", "(61) 99740-1188", null, "Construtora Horizonte", 74, null],
  ["interno", "recebida", "Daiane Rocha", null, "21", "Comercial", 109, 64],
  ["fixo", "recebida", "Construtora Brasília", "(61) 3221-9080", null, "Setor de compras", 1_500, 400],
  ["whatsapp", "feita", "Diego · V. Reflexo", "(61) 99655-2299", null, "Vidraçaria Reflexo", 1_640, null],
  ["fixo", "feita", "Cond. Parque Sul", "(61) 99877-0043", null, "Síndico Paulo", 4_400, 138],
];

/**
 * Ligações feitas pela janela nesta aba do navegador. Ficam só na memória: aparecem em "Chamadas
 * e gravações" e em Recentes na mesma sessão e somem ao recarregar. Nada vai para o banco.
 */
const ligacoesDaSessao: Chamada[] = [];

export interface LigacaoDaJanela {
  destino: { tipo: "cliente"; nome: string; numero: string; leadId: string | null } | { tipo: "ramal"; nome: string; ramal: string };
  inicio: Date;
  esperaSegundos: number;
  duracaoSegundos: number;
  atendida: boolean;
  gravada: boolean;
  transferidaPara: { ramal: string; nome: string } | null;
}

export function registrarLigacaoDaSessao(ligacao: LigacaoDaJanela): Chamada {
  const { destino, inicio, esperaSegundos, duracaoSegundos, atendida, gravada, transferidaPara } = ligacao;
  const em = (segundos: number) => new Date(inicio.getTime() + segundos * 1000).toISOString();
  const tempos = { espera: emSegundos(esperaSegundos), duracao: emSegundos(duracaoSegundos) };
  const id = `sessao-${ligacoesDaSessao.length + 1}`;
  const interna = destino.tipo === "ramal";
  const abertura: PassoDoCaminho = interna
    ? { evento: "ramal_discou", tom: "violeta", momento: em(0), valores: { origem: MEU_RAMAL, destino: destino.ramal, pessoas: `${MEU_NOME} → ${destino.nome}` } }
    : { evento: "discado_do_ramal", tom: "azul", momento: em(0), valores: { ramal: MEU_RAMAL, atendente: MEU_NOME } };
  const naoAtendida: PassoDoCaminho = interna
    ? { evento: "interna_nao_atendida", tom: "cinza", momento: em(esperaSegundos), valores: { ramal: destino.ramal } }
    : { evento: "cliente_nao_atendeu", tom: "cinza", momento: em(esperaSegundos), valores: tempos };
  const atendimento: PassoDoCaminho = interna
    ? { evento: "atendida_no_ramal", tom: "verde", momento: em(esperaSegundos), valores: { ramal: destino.ramal, ...tempos } }
    : { evento: "cliente_atendeu", tom: "verde", momento: em(esperaSegundos), valores: tempos };
  const encerramento: PassoDoCaminho = transferidaPara
    ? { evento: "transferida_pela_janela", tom: "violeta", momento: em(esperaSegundos + duracaoSegundos), valores: { ramal: transferidaPara.ramal, atendente: transferidaPara.nome, ...tempos } }
    : { evento: gravada ? "encerrada_gravada" : "encerrada_sem_gravacao", tom: "cinza", momento: em(esperaSegundos + duracaoSegundos), valores: tempos };
  const caminho = !atendida ? [abertura, naoAtendida] : interna ? [abertura, atendimento] : [abertura, atendimento, encerramento];
  const chamada: Chamada = {
    id,
    // A demonstração usa sempre a linha fixa: quem escolhe a linha de verdade é o backend do CRM.
    canal: interna ? "interno" : "fixo",
    direcao: interna ? "interna" : "feita",
    contato: interna
      ? { nome: `Ramal ${MEU_RAMAL} → Ramal ${destino.ramal}`, numero: `${MEU_NOME} → ${destino.nome}`, ehLead: false, atendimentoId: null }
      : { nome: destino.nome, numero: destino.numero, ehLead: destino.leadId !== null, atendimentoId: null },
    atendente: atendida ? (interna ? destino.nome : MEU_NOME) : null,
    ramal: interna ? destino.ramal : MEU_RAMAL,
    grupoDeToque: null,
    inicio: inicio.toISOString(),
    esperaSegundos,
    duracaoSegundos: atendida ? duracaoSegundos : 0,
    status: interna ? (atendida ? "interna" : "interna_nao_atendida") : atendida ? "atendida" : "sem_resposta",
    temGravacao: atendida && gravada && !interna,
    video: false,
    caminho,
    identificacao: { origem: "fspbx", idDaChamada: `demonstracao-${id}`, detalhe: atendida ? "NORMAL_CLEARING · Q.850 16" : "NO_ANSWER · Q.850 19" },
  };
  ligacoesDaSessao.unshift(chamada);
  return chamada;
}

function recenteDaSessao(chamada: Chamada): LigacaoRecente {
  const interna = chamada.canal === "interno";
  const atendida = chamada.status === "atendida" || chamada.status === "interna";
  const [, destino] = (chamada.contato.numero ?? "").split("→");
  return {
    id: chamada.id,
    canal: chamada.canal,
    resultado: "feita",
    nome: interna ? destino?.trim() || chamada.contato.nome : chamada.contato.nome,
    numero: interna ? null : chamada.contato.numero,
    ramal: interna ? chamada.ramal : null,
    leadId: null,
    descricao: null,
    inicio: chamada.inicio,
    duracaoSegundos: atendida ? chamada.duracaoSegundos : null,
  };
}

/** Ligação mais recente do mockup (16:44) aconteceu 6 minutos antes de "agora". */
const MINUTO_DA_MAIS_RECENTE = 16 * 60 + 44;
const ATRASO_DA_MAIS_RECENTE = 6;
const LIGACOES_DE_REFERENCIA = 200;

function valoresDoDia(data: Date) {
  const diaDaSemana = data.getDay();
  const fator = diaDaSemana === 0 ? 0.03 : diaDaSemana === 6 ? 0.4 : 1;
  const indice = Math.floor(data.getTime() / 86_400_000);
  const ruido = ((((indice * 37) % 11) + 11) % 11) - 5;
  const mes = SAZONALIDADE[data.getMonth()];
  return {
    fixoAtendidas: Math.round((80 + ruido * 1.6) * fator * mes),
    fixoPerdidas: Math.round((11 + ((((indice * 7) % 5) + 5) % 5) - 2) * fator * mes),
    whatsappAtendidas: Math.round((94 + ruido * 1.9) * fator * mes),
    whatsappPerdidas: Math.round((13 + ((((indice * 5) % 5) + 5) % 5) - 2) * fator * mes),
  };
}

function serieDoPeriodo(periodo: Periodo, hoje: Date): SerieDeLigacoes {
  const unidade = unidadeDoPeriodo(periodo, hoje);
  if (unidade === "hora") {
    const dia = isoLocal(hoje);
    return {
      unidade,
      pontos: HORAS_DO_EXPEDIENTE.map((hora, i) => ({
        inicio: `${dia}T${String(hora).padStart(2, "0")}`,
        fixoAtendidas: HOJE_POR_HORA.fixoAtendidas[i],
        fixoPerdidas: HOJE_POR_HORA.fixoPerdidas[i],
        whatsappAtendidas: HOJE_POR_HORA.whatsappAtendidas[i],
        whatsappPerdidas: HOJE_POR_HORA.whatsappPerdidas[i],
      })),
    };
  }
  const dias: PontoDaSerie[] = [];
  for (const { de, ate } of janelasDoPeriodo(periodo, hoje)) {
    for (let data = paraDataLocal(de); isoLocal(data) <= ate; data = somarDias(data, 1)) {
      dias.push({ inicio: isoLocal(data), ...valoresDoDia(data) });
    }
  }
  if (unidade === "dia") return { unidade, pontos: dias };
  const meses = new Map<string, PontoDaSerie>();
  for (const dia of dias) {
    const chave = `${dia.inicio.slice(0, 7)}-01`;
    const atual = meses.get(chave) ?? { inicio: chave, fixoAtendidas: 0, fixoPerdidas: 0, whatsappAtendidas: 0, whatsappPerdidas: 0 };
    meses.set(chave, {
      inicio: chave,
      fixoAtendidas: atual.fixoAtendidas + dia.fixoAtendidas,
      fixoPerdidas: atual.fixoPerdidas + dia.fixoPerdidas,
      whatsappAtendidas: atual.whatsappAtendidas + dia.whatsappAtendidas,
      whatsappPerdidas: atual.whatsappPerdidas + dia.whatsappPerdidas,
    });
  }
  return { unidade, pontos: [...meses.values()] };
}

function somar(pontos: PontoDaSerie[], campo: keyof Omit<PontoDaSerie, "inicio">): number {
  return pontos.reduce((total, ponto) => total + ponto[campo], 0);
}

function metricas(atendidasNaSerie: number, perdidas: number, canal: keyof typeof CANAIS, escala: number) {
  const base = CANAIS[canal];
  const recebidas = perdidas + Math.round(atendidasNaSerie * base.parcelaRecebida);
  const total = atendidasNaSerie + perdidas;
  return {
    total,
    recebidas,
    feitas: total - recebidas,
    atendidas: recebidas - perdidas,
    perdidas,
    conversaMediaSegundos: base.conversa,
    esperaMediaSegundos: base.espera,
    gravadas: Math.round(atendidasNaSerie * base.parcelaGravada),
    videos: canal === "whatsapp" ? Math.round(3 * escala) : null,
  };
}

/** Fator de escala do mockup: o período "hoje" tem ~200 ligações. */
function escalaDaSerie(serie: SerieDeLigacoes): number {
  const total = serie.pontos.reduce((t, p) => t + p.fixoAtendidas + p.fixoPerdidas + p.whatsappAtendidas + p.whatsappPerdidas, 0);
  return total / LIGACOES_DE_REFERENCIA;
}

function emSegundos(valor: number): string {
  return String(Math.round(valor));
}

function caminhoDa(linha: LinhaDeChamada, inicio: Date): PassoDoCaminho[] {
  const [id, canal, direcao, nome, numero, , atendente, ramal, , espera, duracao, status, , video] = linha;
  const em = (segundos: number) => new Date(inicio.getTime() + segundos * 1000).toISOString();
  const passo = (evento: PassoDoCaminho["evento"], tom: PassoDoCaminho["tom"], segundos: number | null, valores: Record<string, string> = {}): PassoDoCaminho =>
    ({ evento, tom, momento: segundos === null ? null : em(segundos), valores });
  const tempos = { espera: emSegundos(espera), duracao: emSegundos(duracao) };
  if (canal === "whatsapp") {
    const abertura = direcao === "feita"
      ? [passo("iniciada_no_crm", "azul", 0, { atendente: atendente ?? "" }), passo("chamando_cliente", "cinza", 1)]
      : [passo(video ? "recebida_whatsapp_video" : "recebida_whatsapp", "azul", 0)];
    if (status === "atendida") return [...abertura, passo("atendida_por", "verde", espera, { atendente: atendente ?? "", ...tempos }), passo("encerrada", "cinza", espera + duracao, tempos)];
    if (status === "perdida") return [...abertura, passo("ninguem_atendeu", "vermelho", espera, tempos), passo("aguardando_retorno", "ambar", null)];
    return [...abertura, passo("cliente_nao_atendeu", "cinza", espera, tempos)];
  }
  if (canal === "interno") {
    const [origem] = nome.split("→");
    const discou = passo("ramal_discou", "violeta", 0, { origem: origem.replace("Ramal", "").trim(), destino: ramal ?? "", pessoas: numero ?? "" });
    return status === "interna"
      ? [discou, passo("atendida_no_ramal", "verde", espera, { ramal: ramal ?? "", ...tempos })]
      : [discou, passo("interna_nao_atendida", "cinza", espera, { ramal: ramal ?? "" })];
  }
  if (direcao === "feita") {
    return [
      passo("discado_do_ramal", "azul", 0, { ramal: ramal ?? "", atendente: atendente ?? "" }),
      passo("cliente_atendeu", "verde", espera, tempos),
      passo("encerrada_gravada", "cinza", espera + duracao, tempos),
    ];
  }
  const entrada = [
    passo("entrou_pela_linha", "azul", 0, { linha: "(61) 3033-4000" }),
    passo("grupo_de_toque", "cinza", 2, { grupo: "Recepção", numero: "9001", ramais: "20 e 30" }),
  ];
  if (status === "atendida") {
    const atendimento = id === "c4"
      ? [passo("atendida_no_ramal_por", "verde", espera, { ramal: "20", atendente: "Rafael Alves", ...tempos }), passo("transferida", "violeta", espera + 38, { ramal: ramal ?? "", atendente: atendente ?? "", codigo: "*1" })]
      : [passo("atendida_no_ramal_por", "verde", espera, { ramal: ramal ?? "", atendente: atendente ?? "", ...tempos })];
    return [...entrada, ...atendimento, passo("cliente_desligou", "cinza", espera + duracao, tempos)];
  }
  if (status === "caixa_postal") return [...entrada, passo("sem_atendimento_em", "vermelho", espera, tempos), passo("caixa_postal", "ambar", espera + 1, { ramal: "20", ...tempos })];
  return [...entrada, passo("desistiu", "vermelho", espera, tempos), passo("aguardando_retorno_curto", "ambar", null)];
}

function causaDeEncerramento(status: StatusDaChamada, duracao: number): string {
  if (status === "desistiu") return "ORIGINATOR_CANCEL · Q.850 487";
  return duracao ? "NORMAL_CLEARING · Q.850 16" : "NO_ANSWER · Q.850 19";
}

function chamadaDa(linha: LinhaDeChamada, referencia: Date): Chamada {
  const [id, canal, direcao, nome, numero, ehLead, atendente, ramal, hora, espera, duracao, status, temGravacao, video] = linha;
  const [h, m] = hora.split(":").map(Number);
  const inicio = new Date(referencia.getTime() - (MINUTO_DA_MAIS_RECENTE - (h * 60 + m) + ATRASO_DA_MAIS_RECENTE) * 60_000);
  const sufixo = id.slice(1).padStart(4, "0");
  return {
    id,
    canal,
    direcao,
    contato: { nome, numero, ehLead, atendimentoId: null },
    atendente,
    ramal,
    grupoDeToque: canal === "fixo" && !ramal ? "Recepção" : null,
    inicio: inicio.toISOString(),
    esperaSegundos: espera,
    duracaoSegundos: duracao,
    status,
    temGravacao,
    video,
    caminho: caminhoDa(linha, inicio),
    identificacao: canal === "whatsapp"
      ? { origem: "zapi", idDaChamada: `F44E0E2011E7C784BB9A4AC1174${sufixo}`, detalhe: direcao }
      : { origem: "fspbx", idDaChamada: `0f4b17db-3ef1-476d-b6e7-bcfe07df${sufixo}`, detalhe: causaDeEncerramento(status, duracao) },
  };
}

/** Os horários da demonstração ficam no último dia da janela, nunca no futuro. */
function referenciaDaJanela(periodo: Periodo, agora: Date): Date {
  const ate = janelasDoPeriodo(periodo, agora).at(-1)?.ate;
  if (!ate || ate >= isoLocal(agora)) return agora;
  const fim = paraDataLocal(ate);
  return new Date(fim.getFullYear(), fim.getMonth(), fim.getDate(), 16, 50);
}

export function criarFonteDeDemonstracao(relogio: () => Date = () => new Date()): FonteDeTelefonia {
  let emissoes = 0;
  // Regras da Gestão só nesta aba (o endpoint de configurações não aceita chave nova; E236 §7).
  let gravacao = CONFIGURACAO_DE_GRAVACAO_PADRAO;
  return {
    modo: "demonstracao",
    simulaReproducao: true,
    async obterAgora(): Promise<Agora> {
      const agora = relogio();
      return {
        aoVivo: AO_VIVO.map((ligacao, i) => ({
          id: `ao-vivo-${i}`,
          canal: ligacao.canal,
          quem: ligacao.quem,
          outro: ligacao.outro,
          detalhe: ligacao.detalhe,
          inicio: new Date(agora.getTime() - ligacao.segundos * 1000).toISOString(),
        })),
        linhasFixoEmUso: 3,
        linhasFixoTotal: OCUPACAO.capacidade,
        recadosNovos: RECADOS.length,
      };
    },
    async obterConexao() {
      return { fixo: "conectado", whatsapp: "conectado" };
    },
    async obterPainel(periodo, hoje): Promise<PainelDaTelefonia> {
      const agora = relogio();
      const serie = serieDoPeriodo(periodo, hoje);
      const escala = escalaDaSerie(serie);
      const pontos = serie.pontos;
      return {
        metricas: {
          fixo: metricas(somar(pontos, "fixoAtendidas"), somar(pontos, "fixoPerdidas"), "fixo", escala),
          whatsapp: metricas(somar(pontos, "whatsappAtendidas"), somar(pontos, "whatsappPerdidas"), "whatsapp", escala),
        },
        variacao: { totalPercentual: 12, atendimentoPontos: 3.1, perdidas: -4, conversaSegundos: 18, esperaSegundos: -2 },
        serie,
        ocupacao: {
          capacidade: OCUPACAO.capacidade,
          horas: OCUPACAO.horas.map((hora, i) => ({ hora, pico: OCUPACAO.pico[i], bloqueios: Math.round(OCUPACAO.bloqueios[i] * escala) })),
          // Mesma conta do mockup: horas com pico cheio, contando meia hora lotada em cada uma.
          percentualDoExpedienteLotado: Math.round((OCUPACAO.pico.filter((p) => p >= OCUPACAO.capacidade).length / OCUPACAO.horas.length) * 50),
          ocupacaoMediaPercentual: 46,
          linhasMediasEmUso: 1.8,
        },
        atendentes: ATENDENTES.map((a) => ({
          id: a.id,
          nome: a.nome,
          ramal: a.ramal,
          fixo: Math.round(a.fixo * escala),
          whatsapp: Math.round(a.whatsapp * escala),
          perdidas: Math.round(a.perdidas * escala),
          faladoSegundos: Math.round(a.falado * escala),
        })),
        retornos: RETORNOS.map((r, i) => ({
          id: `retorno-${i}`,
          canal: r.canal,
          nome: r.nome,
          numero: r.numero,
          ehLead: r.lead,
          nota: r.nota,
          perdidaEm: new Date(agora.getTime() - r.minutos * 60_000).toISOString(),
        })),
      };
    },
    async listarChamadas(periodo, hoje): Promise<ListaDeChamadas> {
      const janelas = janelasDoPeriodo(periodo, hoje);
      if (janelas.length === 0) return { itens: [], total: 0 };
      const referencia = referenciaDaJanela(periodo, relogio());
      const escala = escalaDaSerie(serieDoPeriodo(periodo, hoje));
      const daSessao = ligacoesDaSessao.filter((chamada) => {
        const dia = isoLocal(new Date(chamada.inicio));
        return janelas.some(({ de, ate }) => dia >= de && dia <= ate);
      });
      return {
        itens: [...daSessao, ...CHAMADAS.map((linha) => chamadaDa(linha, referencia))],
        total: daSessao.length + Math.max(CHAMADAS.length, Math.round(248 * escala)),
      };
    },
    async obterRamais(periodo, hoje): Promise<PainelDeRamais> {
      const agora = relogio();
      const escala = escalaDaSerie(serieDoPeriodo(periodo, hoje));
      return {
        ramais: RAMAIS.map((r) => ({
          numero: r.numero,
          posicao: r.posicao,
          usuario: r.usuario,
          registrado: r.registrado,
          aparelho: r.aparelho,
          latenciaMs: r.latencia,
          offlineDesde: r.registrado ? null : new Date(agora.getTime() - 90 * 60_000).toISOString(),
          contagens: { total: Math.round(r.c[0] * escala), recebidas: Math.round(r.c[1] * escala), feitas: Math.round(r.c[2] * escala), perdidas: Math.round(r.c[3] * escala) },
          faladoSegundos: Math.round(r.falado * escala),
          mediaSegundos: r.media,
          recados: r.recados,
        })),
        grupos: [
          { nome: "Comercial", numero: "9000", modo: "simultaneo", toqueSegundos: 25, numeroPrincipal: null, membros: ["21", "22", "23", "24"] },
          { nome: "Recepção", numero: "9001", modo: "sequencial", toqueSegundos: null, numeroPrincipal: "(61) 3033-4000", membros: ["20", "30"] },
        ],
        recados: RECADOS.map((r, i) => ({
          id: `recado-${i}`,
          de: r.de,
          ramal: r.ramal,
          recebidoEm: new Date(agora.getTime() - r.minutos * 60_000).toISOString(),
          duracaoSegundos: r.duracao,
          novo: true,
        })),
      };
    },
    async obterSoftphone() {
      // A demonstração sempre sai pela linha fixa (registrarLigacaoDaSessao): vale a regra do fixo.
      return { ramal: MEU_RAMAL, modoDeGravacao: modoNoCanal(gravacao, "fixo") };
    },
    async obterConfiguracaoDeGravacao() {
      return { ...gravacao, canais: { ...gravacao.canais } };
    },
    async salvarConfiguracaoDeGravacao(configuracao) {
      gravacao = { ...configuracao, canais: { ...configuracao.canais } };
      return { configuracao: { ...gravacao, canais: { ...gravacao.canais } }, persistida: false };
    },
    async listarEquipe() {
      return [...EQUIPE_DA_DEMONSTRACAO];
    },
    async listarRecentes() {
      const agora = relogio().getTime();
      const fixas = RECENTES.map(([canal, resultado, nome, numero, ramal, descricao, minutos, duracao], i): LigacaoRecente => ({
        id: `recente-${i}`,
        canal,
        resultado,
        nome,
        numero,
        ramal,
        leadId: null,
        descricao,
        inicio: new Date(agora - minutos * 60_000).toISOString(),
        duracaoSegundos: duracao,
      }));
      return [...ligacoesDaSessao.map(recenteDaSessao), ...fixas];
    },
    async obterUrlDaGravacao(gravacaoId) {
      emissoes += 1;
      return `demonstracao://gravacao/${encodeURIComponent(gravacaoId)}?emissao=${emissoes}&em=${relogio().getTime()}`;
    },
  };
}
