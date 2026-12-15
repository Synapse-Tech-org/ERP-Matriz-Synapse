import { chavesRegrasPrompt as chaves, variavelSaudacao, type RegraPrompt } from "../../src/conversa/agente/regras-prompt";

type Campo = readonly [chave: string, titulo: string, condicao: string];
function campo(regra: RegraPrompt, titulo: string, condicao: string): Campo {
  return [chaves[regra],titulo,condicao];
}

export const gruposRegras = [
  { titulo: "Expediente e disponibilidade", campos: [
    campo("foraComEncaminhamento","Fora do expediente com encaminhamento",
      "Na triagem, quando o expediente est\u00e1 fechado e o encaminhamento fora do expediente est\u00e1 ligado no CRM."),
    campo("foraComHistorico","Fora do expediente sem encaminhamento",
      "Na triagem, quando o expediente est\u00e1 fechado, h\u00e1 hist\u00f3rico e o encaminhamento fora do expediente n\u00e3o est\u00e1 ativo."),
    campo("semEquipe","Sem atendentes dispon\u00edveis",
      "Na triagem, quando n\u00e3o h\u00e1 atendentes dispon\u00edveis e nenhuma regra de expediente ou menu de setores se aplica."),
  ] },
  { titulo: "Escolha do destino", campos: [
    campo("escolhaSetor","Menu de setores",
      "Na triagem, quando Perguntar o setor ao cliente est\u00e1 ligado no painel, a distribui\u00e7\u00e3o por setor est\u00e1 ligada no CRM e o expediente n\u00e3o consta como fechado."),
    campo("transferenciaNominal","Atendente por nome",
      "Na triagem que recebe a ferramenta de transfer\u00eancia. A instru\u00e7\u00e3o fica dispon\u00edvel antes de a IA decidir se o cliente pediu algu\u00e9m pelo nome."),
    campo("setorAutomatico","Setor autom\u00e1tico na triagem",
      "Na triagem normal, com distribui\u00e7\u00e3o por setor no CRM, menu desligado e setores eleg\u00edveis."),
    campo("transferenciaSetor","Setor fora do expediente",
      "Na triagem com encaminhamento fora do expediente ativo e setores eleg\u00edveis."),
  ] },
  { titulo: "Confirma\u00e7\u00e3o", campos: [
    campo("confirmarTransferencia","Confirma\u00e7\u00e3o de transfer\u00eancia",
      "Em toda resposta de triagem ou institucional. N\u00e3o muda a confirma\u00e7\u00e3o autom\u00e1tica enviada depois da atribui\u00e7\u00e3o pelo CRM."),
  ] },
  { titulo: "Sauda\u00e7\u00e3o e apresenta\u00e7\u00e3o", campos: [
    campo("saudacao","Sauda\u00e7\u00e3o por hor\u00e1rio",
      "Na resposta de uma conversa sem hist\u00f3rico, quando a sauda\u00e7\u00e3o por hor\u00e1rio n\u00e3o est\u00e1 desativada no CRM. " +
      variavelSaudacao + " recebe a sauda\u00e7\u00e3o calculada."),
    campo("apresentar","Apresenta\u00e7\u00e3o do assistente virtual",
      "Na primeira resposta sem hist\u00f3rico na mem\u00f3ria da IA, se a apresenta\u00e7\u00e3o como assistente virtual estiver ligada no CRM."),
  ] },
  { titulo: "Pre\u00e7os", campos: [
    campo("precos","Pre\u00e7os da base",
      "Nas respostas de triagem e institucional enquanto a configura\u00e7\u00e3o de informar pre\u00e7os da base estiver ligada no CRM."),
  ] },
  { titulo: "Resumo da transfer\u00eancia", campos: [
    campo("resumo","Solicita\u00e7\u00e3o e CPF do resumo",
      "Na triagem da Disbrel que recebe a ferramenta de transfer\u00eancia, quando Enviar resumo na transfer\u00eancia est\u00e1 ligado."),
  ] },
  { titulo: "Roteamento", campos: [
    campo("router","Classifica\u00e7\u00e3o da mensagem",
      "Em toda chamada do roteador. O formato e as categorias aceitas continuam definidos pelo contrato t\u00e9cnico."),
  ] },
  { titulo: "Imagens", campos: [
    campo("imagem","Descri\u00e7\u00e3o de imagem",
      "Somente na chamada que processa uma imagem. Em branco, a chamada recebe s\u00f3 a imagem, sem instru\u00e7\u00e3o adicional."),
  ] },
];
