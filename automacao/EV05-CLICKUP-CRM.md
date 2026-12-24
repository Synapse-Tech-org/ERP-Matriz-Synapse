# MATRIZ | Limite diário de resumo e preenchimento automático

- [ ] Em **Automação → Parâmetros avançados**, adicionar o campo numérico **Limite diário do resumo** (`resumo.limite_diario`). Se fizer mais sentido no layout, pode ficar em **Recursos da IA**, junto ao toggle de resumo.
- [ ] Publicar o valor na lista `parametros` do `GET /internal/v1/automation-config`, no mesmo formato dos demais parâmetros.

**Texto de ajuda:** “O resumo e o preenchimento automático podem rodar, juntos ou separadamente, até o número de vezes definido neste campo por dia, somando toda a instância. O limite renova à meia-noite, no horário de Brasília.”
