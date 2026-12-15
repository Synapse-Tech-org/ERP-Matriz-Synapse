/**
 * Tipos do roteiro do formulário.
 * O roteiro inteiro (capítulos, perguntas, opções, condições) vive em `perguntas.ts`
 * como dado puro, para o futuro gerenciador de formulários (P-01) reaproveitar.
 */

export type Respostas = Record<string, unknown>;
export type Condicao = (r: Respostas) => boolean;
export type Texto = string | ((r: Respostas) => string);

/** Área do mini-CRM que a prévia viva destaca enquanto a pergunta está na tela. */
export type FocoPrevia = "geral" | "sidebar" | "equipe" | "chat" | "ficha" | "funil" | "agenda" | "painel" | "tema";

export type DemoId =
  | "ANIM-02A" | "ANIM-02B" | "ANIM-03A"
  | "ANIM-05A" | "ANIM-05B" | "ANIM-05C" | "ANIM-05D" | "ANIM-05E" | "ANIM-05F" | "ANIM-05G"
  | "ANIM-06A" | "ANIM-06B" | "ANIM-06C-FILA" | "ANIM-06C-EQUILIBRIO" | "ANIM-06D" | "ANIM-06E" | "ANIM-06G"
  | "ANIM-07A" | "ANIM-08A" | "ANIM-08B" | "ANIM-08C" | "ANIM-09A" | "ANIM-12A";

/** Nome de ícone do Remix Icon (ver `components/ui/icone.tsx`). */
export type IconeId = string;

export interface Opcao {
  valor: string;
  titulo: Texto;
  descricao?: Texto;
  /** Texto longo de exemplo, mostrado dentro do cartão (ex.: saudação em cada tom). */
  exemplo?: Texto;
  icone?: IconeId;
  recomendado?: boolean;
  /** Rótulo do selo de recomendado quando não é o padrão ("Recomendado para equipes até 4 pessoas"). */
  seloRecomendado?: string;
  /** Continua sendo o padrão, mas sem mostrar o selo "Recomendado". */
  semSelo?: boolean;
  demo?: DemoId;
}

interface CampoBase {
  id: string;
  /** Campo só aparece quando a condição for verdadeira. */
  quando?: Condicao;
  /** Campo opcional numa pergunta obrigatória. */
  opcional?: boolean;
  rotulo?: Texto;
  ajuda?: Texto;
}

export type Campo =
  | (CampoBase & {
      tipo: "texto";
      placeholder?: Texto;
      multilinha?: boolean;
      max?: number;
      /** Inícios de frase clicáveis que preenchem o campo. */
      inicios?: string[];
      /** Botão de resposta rápida ("No momento, não"). */
      respostaRapida?: string;
      /** Valor padrão gerado a partir de outras respostas (ponto de partida editável). */
      padrao?: Texto;
      mascara?: "telefone" | "hex";
    })
  | (CampoBase & { tipo: "opcoes"; opcoes: Opcao[]; colunas?: 1 | 2 | 3 })
  | (CampoBase & {
      tipo: "chips";
      opcoes: { valor: string; icone?: IconeId }[];
      outro?: boolean;
      padrao?: string[];
      unica?: boolean;
    })
  | (CampoBase & {
      tipo: "interruptor";
      ligado: Texto;
      desligado: Texto;
      padrao: boolean;
    })
  | (CampoBase & {
      tipo: "deslizante";
      min: number;
      max: number;
      passo?: number;
      padrao: number;
      formatar: (v: number) => string;
      humano?: (v: number) => string;
      /** Mostra o valor máximo como "Mais de N". */
      maisDe?: boolean;
      /** Desenha avatares conforme o valor (FS-02.01). */
      avatares?: boolean;
    })
  | (CampoBase & { tipo: "segmentado"; opcoes: Opcao[] })
  | (CampoBase & {
      tipo: "arquivo";
      dica?: string;
      mandoDepois?: string;
      meta?: number;
      aviso?: string;
    })
  | (CampoBase & { tipo: "especial"; componente: ComponenteEspecial; props?: Record<string, unknown> })
  | (CampoBase & { tipo: "nota"; texto: Texto; icone?: IconeId; tom?: "info" | "ia" | "atencao" });

export type ComponenteEspecial =
  | "semana"
  | "setores"
  | "pessoas"
  | "funil"
  | "gatilhos"
  | "faq"
  | "bolhas"
  | "lista"
  | "colunas"
  | "cor"
  | "mensagens"
  | "regua"
  | "volume"
  | "dados-empresa"
  | "detalhe-integracoes"
  | "profissionais"
  | "tipos-consulta"
  | "sidebar"
  | "gravar-audio";

export interface Pergunta {
  codigo: string;
  titulo: Texto;
  explicacao?: Texto;
  obrigatoria: boolean;
  campos: Campo[];
  quando?: Condicao;
  foco?: FocoPrevia;
  /** Demonstração padrão da coluna direita (quando a pergunta não depende de opção). */
  demo?: DemoId;
  /** Mostra a caixa "Prefiro mandar depois pelo WhatsApp" (resposta em `${codigo}.depois`). */
  enviarDepois?: Texto;
  /** Mostra "Não sei, escolham por mim". */
  delegavel?: boolean;
  /** Linha fixa abaixo das opções, sempre verdadeira ("Se o cliente pedir… transfere na hora"). */
  rodape?: Texto;
}

export interface Capitulo {
  id: string;
  titulo: string;
  /** Pergunta-chave que o cliente sente. */
  chamada: string;
  capa: Texto;
  icone: IconeId;
  /** Capítulos da assistente usam o roxo como acento. */
  ia?: boolean;
  microfrase?: string;
  tempo: string;
  quando?: Condicao;
  perguntas: Pergunta[];
  /** Área da prévia que "encaixa" quando o capítulo fecha. */
  peca?: FocoPrevia;
}
