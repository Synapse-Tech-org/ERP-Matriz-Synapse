CREATE TABLE automacao_infra.chatbot_sessao (
    lead_id uuid PRIMARY KEY,
    atendimento_id uuid NOT NULL,
    estado jsonb NOT NULL,
    expira_em timestamptz NOT NULL
);
CREATE INDEX chatbot_sessao_expira ON automacao_infra.chatbot_sessao (expira_em);

CREATE TABLE automacao_infra.chatbot_agenda_lembrete (
    origem text NOT NULL,
    consulta_id text NOT NULL,
    janela smallint NOT NULL CHECK (janela IN (24,72)),
    lead_id uuid NOT NULL,
    atendimento_id uuid NOT NULL,
    agendado_para timestamptz NOT NULL,
    mensagem_id text,
    consumido_em timestamptz,
    criado_em timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (origem,consulta_id,janela)
);
CREATE INDEX chatbot_agenda_lembrete_resposta
    ON automacao_infra.chatbot_agenda_lembrete(lead_id,mensagem_id)
    WHERE mensagem_id IS NOT NULL AND consumido_em IS NULL;

CREATE TABLE automacao_infra.chatbot_agenda_cursor (
    tarefa text PRIMARY KEY,
    apos uuid
);

CREATE TABLE automacao_infra.chatbot_agenda_observada (
    origem text NOT NULL,
    consulta_id text NOT NULL,
    lead_id uuid NOT NULL,
    atendimento_id uuid NOT NULL,
    agendado_para timestamptz NOT NULL,
    checado_em timestamptz NOT NULL DEFAULT now(),
    encerrado boolean NOT NULL DEFAULT false,
    PRIMARY KEY (origem,consulta_id)
);
CREATE INDEX chatbot_agenda_checar ON automacao_infra.chatbot_agenda_observada(origem,checado_em)
    WHERE NOT encerrado;
