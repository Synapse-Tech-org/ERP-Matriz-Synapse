# 14. Pendências de funcionalidade

O que ainda falta no produto, conferido no código em 24/12/2026. O que já foi entregue saiu desta lista.
O recorte da primeira entrega está no [`docs/09`](./09-escopo-primeira-entrega.md). A versão anterior está no histórico do git.

## Falta construir

| Item | O que falta |
|---|---|
| **Horários de trabalho** | `horario_trabalho` e `rotina_disponibilidade` só existem no schema, e `/horarios` é uma tela vazia. A presença é manual ou pela conexão (`presenca.automatica`); ninguém entra em expediente pelo horário |
| **Dashboard além da visão geral** | As áreas Operacional, Comercial e IA & Automação aparecem como "Em breve" |
| **Troca de credencial do canal pela tela** | Não há API para consultar ou trocar a credencial com validação e histórico. A troca de provedor é por script (`docker/provisionamento/`) |
| **Foto de produto por URL na planilha** | Fora da E258. Desenho em [`e258`](./automacao/e258-catalogo-de-produtos.md) §5.5 |
| **Conector de ERP do catálogo** | O schema e o contrato estão prontos (`produto_fonte`), mas nenhum conector existe |
| **Testar a assistente pela tela** | Está na mockup da Automação, mas não há endpoint |
| **Relatórios além de atendimentos** | Só o relatório de atendimentos existe |
| **Login como outro usuário** | Exige decisão de segurança: consentimento, escopo, expiração e auditoria |
| **Publicação de novidades pela matriz** | As novidades vêm do `textos.json`; não há módulo para publicar |
| **Aba de informações da IA** | Falta definir dados, período e fonte |
| **Modelos de filho por nicho** | Só existe a flag `variante_clinica`; falta decidir o ponto de extensão geral |

## Defeitos conhecidos

| Item | Situação |
|---|---|
| **Limite diário do resumo em 0** | A tela diz "sem limite", mas `automacao/src/ev05/processar.ts` responde `LIMITE_DIARIO_ATINGIDO`. Até corrigir, use um valor maior que 0 |
| **Menu de setores sem atendente online** | O clique que recebe 409 não entra na fila de espera ([`e250`](./automacao/e250-automacao-mockup.md), Pendências) |

## Depende de decisão

- **Substituto de férias:** a tela não mostra mais, mas os substitutos já cadastrados continuam valendo no backend.

## Conferência operacional

O git não prova estes itens. Confirme no ambiente de cada instância, com o [`docs/18`](./18-runbook-pendencias-operacionais.md):

- teste de fumaça do RLS com um usuário atendente;
- restauração de um backup;
- watchdog externo ([`docs/15`](./15-operacao-watchdog-externo.md));
- PITR ([`docs/10`](./10-infraestrutura-deploy.md));
- domínio próprio, sem `sslip.io`.
