# Jornada deterministica para clinicas

CHATBOT_DETERMINISTICO usa o webhook autenticado e a fila de conversa sem
prompt, modelo OpenAI ou buffer de texto. AGENTE_IA continua no executor
anterior. Nao ativar o modo na Disbrel.

## Configuracao

- Manter o executor desligado ate homologar. Usar a configuracao existente
  AUTOMACAO_CONVERSA_MODO=CHATBOT_DETERMINISTICO somente na instancia da clinica.
- Os textos e o catalogo sao lidos das mensagens rapidas no CRM (tabela
  mensagem_rapida, campo palavra_chave). A mensagem chatbot_configuracao deve
  conter JSON, sem dados de pacientes ou credenciais. A leitura rejeita dois
  conteudos diferentes para a mesma chave.
- O JSON pode indicar agenda "darwin" ou null (somente menu e handoff).
  Para Darwin, usar DARWIN_HABILITADO, DARWIN_URL e DARWIN_TOKEN, que ja
  existem na stack e agora chegam tambem ao servico da automacao. O fornecedor
  e resolvido no boot; textos, menu e catalogo sao lidos a cada turno ou
  rodada. Um fornecedor novo implementa AgendaClinica.
- Exemplo de formato, sem IDs reais:

      {
        "agenda": "darwin",
        "fuso": "America/Sao_Paulo",
        "servicos": [
          {"id":"ginecologia","titulo":"Ginecologia","acao":"agendar",
           "procedimento":"Consulta ginecologia",
           "profissionais":[{"id":"id-no-fornecedor","titulo":"Profissional","convenios":["Particular"]}]},
          {"id":"cirurgia","titulo":"Cirurgia","acao":"humano"},
          {"id":"confirmar","titulo":"Confirmar consulta","acao":"confirmar"},
          {"id":"cancelar","titulo":"Cancelar consulta","acao":"cancelar"},
          {"id":"remarcar","titulo":"Remarcar consulta","acao":"remarcar"},
          {"id":"encerrar","titulo":"Encerrar","acao":"encerrar"}
        ],
        "lembrete72h": false,
        "lembrete24h": false,
        "rodizio72h": false,
        "reconciliar": false
      }

- Em acao "humano", informar atendenteId OU setorId para o destino especifico
  de cirurgia; omitir os dois usa o rodizio. O CRM decide presenca, ferias e
  disponibilidade. A fila e oferecida apenas com o toggle do CRM e o 409
  SEM_ATENDENTE_ONLINE. Nao confirma transferencia enquanto aguarda.
- As chaves dos textos ficam em src/conversa/chatbot/configuracao.ts.
  Preencher as que correspondem as etapas habilitadas. Avisos de transferencia
  confirmada e de fila sao opcionais. Mensagens da agenda aceitam {data}, {hora}
  e {dia_semana}; os lembretes tambem aceitam {nome}, {servico} e {medico}.
- Cadencia: 72h em cada minuto, 24h nos minutos 0,7,...,56. Sao rodadas
  limitadas, com cursor por fase. So enviam com toggle ligado, consulta
  marcada, CPF, profissional e procedimento configurados no catalogo, ultimo
  atendimento ativo e telefone elegivel. O de 72h exige atendimento em IA e
  nao entra na janela de 24h. O de 24h exige pelo menos 1h de antecedencia e
  pode sair apos o rodizio do lembrete de 72h.

## Dados, limites e retorno

O estado por lead/atendimento expira em 24 horas na base tecnica da automacao
(V25). O reset individual limpa esse estado antes de confirmar. Cliques
antigos nao selecionam opcoes de outro menu. O CRM recebe comprovante de
texto, botoes e listas. O lembrete guarda a referencia do provedor antes de
registrar no CRM. A reserva por consulta/janela impede reenvio mesmo se a entrega
for incerta; verificar antes de liberar manualmente reserva sem comprovante.

Reconciliacao horaria e opt-in: cobre consultas observadas pelo TypeScript,
com evidencia explicita de cancelamento do fornecedor. Nao importa historico do
n8n nem interpreta resposta vazia como cancelamento. O espelhamento e no CRM e
no banco tecnico; nao escreve na base operacional legada da clinica. A acao
do lembrete 24h exige o clique correlacionado e a mesma consulta do lead.
Num atendimento humano, apenas a resposta de agenda correlacionada e a
continuacao daquela remarcacao passam; o responsavel nao muda.

Follow-up e reativacao genericos nao sao alterados. Antes de ligar a jornada ou
os lembretes na Femina, homologar com a configuracao real e desligar o executor
correspondente no n8n para nao ter dois remetentes.
