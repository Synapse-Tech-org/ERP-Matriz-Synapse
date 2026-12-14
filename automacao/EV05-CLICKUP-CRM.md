# MATRIZ | CRM | Teto diário de análises do EV-05 por instância

Responsável: Marcondes. Entrega: configuração do CRM e contrato interno.
O EV-05 TypeScript recebe apenas o atendimento do botão Gerar resumo. O teto é compartilhado
entre os usuários da instância, não entre clientes Synapse. Não é um limite financeiro em reais.

- [ ] Em Automação > Ficha do cliente e resumo, adicionar "Máximo de análises por dia".
- [ ] Cadastrar `ia.ev05.limite_diario` (INT, mínimo 0, inicial 0, sem opção ilimitada).
- [ ] Texto de ajuda: "Cada análise pode gerar resumo e preencher a ficha em uma única chamada. Zero bloqueia novas análises. O limite renova à meia-noite de Brasília."
- [ ] Permitir alteração pela gestão com validação no servidor, persistência por instância e auditoria. Não exigir deploy para mudar o número.
- [ ] Expor **limiteDiario como inteiro na raiz** de GET /internal/v1/automation-config/ev05. Preservar os dois blocos atuais:

```json
{
  "resumo": {"habilitado": true, "intervaloHoras": 24},
  "preenchimentoAutomatico": {"habilitado": true, "intervaloHoras": 24},
  "limiteDiario": 20
}
```

- [ ] Manter o botão com Idempotency-Key estável e indicar que a geração manual não espera o intervalo do resumo. Não criar disparos em lote ou ao finalizar.
- [ ] Exibir motivos no retorno do ciclo FALHOU: LIMITE_DIARIO_ATINGIDO, FALHA_LIMITE_DIARIO, EV05_DESABILITADO, RESUMO_DESABILITADO (a ficha pode ter sido avaliada).
- [ ] Testar duas instâncias, edição sem deploy, zero, negativo, fracionário e leitura por token interno.

**Aceite integrado:** limite 1, dois atendimentos elegíveis enviados juntos: só uma tentativa de IA.
Repetir a mesma solicitação não consome novamente. Aumentar para 2 libera mais uma tentativa no mesmo dia.
Reduzir não apaga consumo. Testar virada do dia. A reserva é feita no PostgreSQL da Automação:
não duplicar contador no CRM. O teto não cobre EV-17, conversa ou outros consumidores.

## Ativação da Automação (após a entrega do CRM)

1. Aplicar a imagem e a migração V22 da Automação. Manter o controle global AUTOMACAO_HABILITADA.
2. Conferir a credencial existente AUTOMACAO_RESUMO_IA_TOKEN e o header AUTOMACAO_RESUMO_IA_AUTH_HEADER
   (padrão CRM-Synapse-RES). O Compose passa ambos aos dois serviços. Usar segredo exclusivo da instância.
3. Ajustar AUTOMACAO_RESUMO_IA_URL para http://synapse-automacao-internal:3100/internal/v1/ev05/resumo
   na rede privada da stack. Um único executor por webhook. Não publicar esta rota no proxy externo.
4. Configurar no CRM os toggles, o intervalo da ficha e o teto. No painel da Automação,
   Prompts da IA > Resumo e ficha do cliente permite editar a instrução sem deploy.
5. Usar o botão em um atendimento EM_ATENDIMENTO com mensagens. Conferir Execuções > Resumo e ficha do cliente.
   Não há varredura de leads. A fila só retoma pedidos TS recebidos. Após queda com consumo reservado,
   sinalizar interrupção sem repetir o modelo. Investigar FALHA_RESULTADO_INCERTO no CRM antes de novo clique.

Referência: EV-05 K56hk1tbNXRAatMM da Estrutural, node OpenAI 1.3.
Diferenças: contexto limitado entregue pelo CRM em vez de SQL direto; o modelo de atendimento da instância
é reutilizado; uma chamada Responses sem memória e sem retry de IA. O intervalo de ficha vale mesmo
com campos vazios. Apenas email, cpf, empresa e localizacao do contrato EV-05. Não altera data de
nascimento, nome, etapa, card de transferência ou classificação EV-17.
