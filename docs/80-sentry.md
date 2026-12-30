# 80. Sentry: captura de erros sem dado de cliente

Avisa a equipe de um erro antes de o cliente reclamar: o que quebrou, onde, em qual instância e em qual versão.
Usa o Sentry SaaS no plano gratuito, só para erros. Nasce desligado em toda instância.

> **Regra acima de todas:** o CRM guarda conversa de paciente, telefone e CPF. Nada disso pode sair. O filtro é uma
> lista do que **pode** ir: ele monta um evento novo e descarta o original. Na dúvida, o detalhe se perde.

## O que vai

| Campo | Exemplo |
|---|---|
| Tipo da exceção e das causas | `SQLException`, `IllegalStateException` |
| Pilha: classe, método, arquivo e linha | `SalvarLeadUseCase.executar:42` |
| Texto-modelo dos **nossos** logs, com os `{}` vazios | `{} falha ao salvar o lead {}: {}` |
| Mensagem da exceção, só se for um código nosso (maiúsculas com `_`) | `LEAD_NAO_SALVO` |
| SQLState | `23505` |
| Marcador do alarme | `[ALERTA_OUTBOX_ESGOTADA]` |
| Logger, nível, ambiente, versão e horário | `cli-01`, `a1b2c3d` |
| Quantas repetições foram suprimidas desde o último envio | `99` |

O envelope leva ainda o nome e a versão do SDK, a chave pública do DSN e um identificador aleatório.

## O que não vai

Mensagem formatada do log e seus parâmetros, mensagem de exceção que não seja código nosso, requisição, URL, cabeçalho,
cookie, usuário, IP, nome do servidor, MDC, breadcrumbs, nome de thread, variáveis locais, módulos instalados. Tracing,
profiling, replay e Sentry Logs ficam desligados.

Dois casos menos óbvios:

- **Log de biblioteca vai sem texto.** Hibernate e Tomcat passam a mensagem já formatada, com o dado dentro. Desses
  loggers saem só o nome do logger e a exceção.
- **O texto dos nossos `log.error` precisa ser constante.** `ModelosDeLogDeErroTest` lê o código e reprova quem
  concatenar variável. O dado vai nos `{}`.

## Como funciona

A única fonte é o log de nível `ERROR`. Exceção não tratada de requisição, job que falha (`AgendamentoConfig`) e alarme
`[ALERTA_...]` já passam por lá. Não chame `Sentry.capture...` no código: geraria evento duplicado.

O código fica em `backend/crm-app/.../observabilidade/sentry`:

| Classe | Papel |
|---|---|
| `CapturaDeErros` | Liga e desliga o SDK por código |
| `FiltroDeEvento` | Última etapa antes do envio |
| `MontadorDeEvento` | A lista do que pode ir |
| `ErrosIgnorados` | O que não vale cota |
| `ControleDeCota` | Repetição e tetos |

**Ignorados:** cliente que desconectou, log do Hibernate sem exceção (a exceção é registrada por quem a trata) e, durante
o desligamento, erro de conexão.

**Cota:** o plano tem 5.000 erros por mês para todos os clientes juntos e não limita por DSN; quem controla é o nosso
código. O mesmo erro sai uma vez a cada 30 minutos, e a instância tem teto de 10 por hora e 30 por dia.

**Estabilidade:** o envio é assíncrono, com fila de 30 e prazo de rede de 3 s. O desligamento espera no máximo 2 s. Com
DSN inválido ou Sentry fora do ar, o backend sobe e funciona igual, com um aviso `[SENTRY_DESLIGADO]` ou
`[SENTRY_INDISPONIVEL]` no log, sem o DSN.

## Ligar

No painel do Dokploy da instância, preencha e faça o deploy:

| Variável | Valor |
|---|---|
| `SYNAPSE_SENTRY_DSN` | DSN do projeto do backend |
| `SYNAPSE_SENTRY_AMBIENTE` | Código curto da instância, sem nome de pessoa (`cli-01`) |

> **Nunca declare `SENTRY_DSN` nem outra variável `SENTRY_*`.** O SDK lê esses nomes sozinho. O nosso código os ignora, e
> `VariavelDoSdkTest` prova isso, mas o nome não deve existir no ambiente.

Opcionais: `SYNAPSE_SENTRY_INTERVALO_DE_REPETICAO` (`30m`), `SYNAPSE_SENTRY_LIMITE_POR_HORA` (`10`) e
`SYNAPSE_SENTRY_LIMITE_POR_DIA` (`30`). A versão vem de `SYNAPSE_IMAGE_TAG`.

No log do backend deve aparecer `[SENTRY_LIGADO]`.

## Testar

1. Defina `SYNAPSE_SENTRY_EVENTO_DE_TESTE=true` e faça o deploy.
2. Confira no Sentry o evento com marcador `[ALERTA_TESTE_DO_SENTRY]`.
3. Volte a variável para vazio. Enquanto estiver `true`, cada subida gasta um evento.

## Desligar

Esvazie `SYNAPSE_SENTRY_DSN` e faça o deploy. Sem DSN, nada é inicializado e nenhuma conexão é aberta.

## Limites conhecidos

- A conta da cota vive na memória do processo. Reiniciar zera, e cada réplica do backend tem a sua.
- Backend que não termina de subir (migration, configuração) não envia nada. É de propósito: o Swarm reinicia em ciclo, e
  cada volta gastaria cota. Quem avisa desse caso é o monitor externo ([docs/15](./15-operacao-watchdog-externo.md)).
- Em erro de requisição, o Tomcat registra só a causa raiz. As exceções externas ficam no log do servidor.
- A contagem de suprimidos só chega quando o erro acontece de novo depois do intervalo.
- Alarme em `WARN` não é capturado.

## Exemplo do que sai

Log de origem, com dados falsos: `[ALERTA_EXEMPLO] falha ao salvar o lead Maria Exemplo: 5561900000000`.

```json
{
  "event_id": "c7625a50c69243e7abc418454c371e81",
  "timestamp": "2026-12-30T17:59:21.524Z",
  "platform": "java",
  "level": "error",
  "logger": "com.synapse.crm.exemplo.SalvarLead",
  "message": { "formatted": "{} falha ao salvar o lead {}: {}" },
  "exception": { "values": [
    { "type": "SQLException", "module": "java.sql", "value": "", "stacktrace": { "frames": [
      { "module": "com.synapse.crm.exemplo.SalvarLead", "function": "banco", "filename": "SalvarLead.java", "lineno": 6, "in_app": true }
    ] } },
    { "type": "IllegalStateException", "module": "java.lang", "value": "LEAD_NAO_SALVO", "stacktrace": { "frames": [
      { "module": "com.synapse.crm.exemplo.SalvarLead", "function": "salvar", "filename": "SalvarLead.java", "lineno": 5, "in_app": true }
    ] } }
  ] },
  "tags": { "marcador": "[ALERTA_EXEMPLO]", "sqlstate": "23505", "ocorrencias_suprimidas": "0" },
  "environment": "cli-01",
  "release": "a1b2c3d",
  "contexts": {}
}
```
