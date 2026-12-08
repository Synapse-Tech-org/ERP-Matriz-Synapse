# Telefonia, fase 1: softphone SIP da linha fixa (FS PBX)

Runbook do E239. O atendente liga e recebe ligações da linha fixa dentro do CRM, pelo navegador, com o ramal
que a FS PBX já tem para ele. O backend nunca guarda a senha SIP: busca na central a cada pedido do próprio
usuário e entrega direto ao navegador.

> **Teste real só no `crm-teste`, pelo operador, depois do deploy.** O desenvolvimento e o CI testam contra um
> servidor falso (`TelefoniaSoftphoneIT`); ninguém chama a central real fora deste roteiro.

## 1. O que existe

| Peça | Onde |
|---|---|
| Flag `telefonia` (nasce desligada) | `V138__telefonia_ramal_do_usuario.sql` |
| Vínculo usuário → ramal (`ramal_do_usuario`) | mesma migration; um usuário tem no máximo um ramal e um ramal pertence a um usuário só |
| Cliente da FS PBX (Bearer, timeouts, circuito próprio `telefonia-fspbx`, limite de resposta, cursor com teto de páginas) | `crm-equipe/.../infrastructure/telefonia/FsPbxCentralTelefonica.java` |
| Rotas | `crm-equipe/.../interfaces/TelefoniaController.java` |
| Módulo `TELEFONIA` e capacidade `telefonia.ligar` | `Modulo.java`, `Capacidade.java` |

### Rotas

| Rota | Quem | O que faz |
|---|---|---|
| `GET /api/v1/telefonia/ramais-da-central` | `equipe.editar` (SUBGESTOR, GESTOR, ADMINISTRADOR) | Ramais do domínio na central, com `vinculadoA` (quem já usa cada um) |
| `PUT /api/v1/telefonia/usuarios/{usuarioId}/ramal` | idem, com a alçada da equipe | Confere na central que o ramal existe e está habilitado e não suspenso; grava o vínculo |
| `DELETE /api/v1/telefonia/usuarios/{usuarioId}/ramal` | idem | Remove o vínculo (204) |
| `GET /api/v1/telefonia/softphone` | `telefonia.ligar`, **só o próprio usuário** | Credencial SIP do ramal do usuário autenticado + parâmetros de conexão |

A rota do softphone não aceita `usuarioId` nem `extension_uuid` do cliente: o ramal sai só do vínculo do
usuário autenticado. A resposta vai com `Cache-Control: no-store, private` e `Pragma: no-cache`, e cada
usuário pode pedir 10 credenciais por minuto (o 11º pedido recebe 429 com `Retry-After: 60`).

### Contratos (valores falsos)

`GET /api/v1/telefonia/ramais-da-central` → 200

```json
{
  "ramais": [
    { "extensionUuid": "00000000-0000-4000-8000-000000000201", "ramal": "201", "nome": "Ramal 201",
      "habilitado": true, "suspenso": false, "vinculadoA": "11111111-1111-4111-8111-111111111111" },
    { "extensionUuid": "00000000-0000-4000-8000-000000000202", "ramal": "202", "nome": "Ramal 202",
      "habilitado": false, "suspenso": false, "vinculadoA": null }
  ]
}
```

`PUT /api/v1/telefonia/usuarios/{usuarioId}/ramal` com `{ "extensionUuid": "00000000-0000-4000-8000-000000000201" }` → 200

```json
{ "usuarioId": "11111111-1111-4111-8111-111111111111",
  "extensionUuid": "00000000-0000-4000-8000-000000000201", "ramal": "201" }
```

`GET /api/v1/telefonia/softphone` → 200

```json
{
  "ramal": "201",
  "usuarioSip": "201",
  "senhaSip": "senha-falsa-de-exemplo",
  "dominioSip": "pabx.exemplo.test",
  "wssUrl": "wss://pabx.exemplo.test:7443",
  "iceServers": [ { "urls": ["stun:stun.exemplo.test:3478"], "username": null, "credential": null } ],
  "metodoDtmf": "RFC2833",
  "prefixoDeSaida": "",
  "modoDeGravacao": "desligada"
}
```

Erro (RFC 7807, sempre com `motivo`):

```json
{ "type": "https://synapse.crm/problemas/telefonia", "title": "Telefonia indisponível para este pedido",
  "status": 404, "motivo": "SEM_RAMAL" }
```

| `motivo` | HTTP | Significa | O que fazer |
|---|---|---|---|
| `TELEFONIA_DESLIGADA` | 404 | Flag `telefonia` desligada | Ligar a flag (seção 4) |
| `TELEFONIA_NAO_CONFIGURADA` | 503 | Alguma variável ausente ou inválida | Ver o log `TELEFONIA_CONFIGURACAO_INVALIDA variavel=...` (traz só o nome) e a seção 3 |
| `SEM_RAMAL` | 404 | O usuário não tem ramal vinculado | Vincular em Equipe |
| `RAMAL_NAO_ENCONTRADO_NA_CENTRAL` | 422 | O `extension_uuid` não existe no domínio | Recarregar a lista de ramais |
| `RAMAL_INDISPONIVEL` | 422 | Ramal desabilitado ou suspenso na central | Habilitar na FS PBX |
| `RAMAL_JA_VINCULADO` | 409 | O ramal já é de outra pessoa | Remover de quem tem antes |
| `CENTRAL_RECUSOU_ACESSO` | 502 | 401/403 da central, ou `domain_uuid` inexistente | Conferir token, permissões e `TELEFONIA_FSPBX_DOMAIN_UUID` |
| `CENTRAL_INDISPONIVEL` | 503 | 5xx, 429, timeout, rede ou circuito aberto | Ver a central; o circuito reabre sozinho em 30 s |
| `RESPOSTA_INVALIDA_DA_CENTRAL` | 502 | Resposta fora do contrato documentado | Conferir a versão da FS PBX |
| `LIMITE_DE_REQUISICOES` | 429 | Mais de 10 credenciais por minuto para o mesmo usuário | Esperar 60 s; se repetir, há laço no navegador |

Com a flag desligada, o pedido de credencial responde 403: o módulo `TELEFONIA` some do catálogo e
`telefonia.ligar` deixa de valer.

## 2. Pré-requisitos na FS PBX (operador)

Fontes: documentação oficial da API v1 da FS PBX (`nemerald-voip/fspbx`, `documentation/docs/api/v1`), páginas
`list-extensions`, `retrieve-an-extension` e `retrieve-sip-credentials`.

1. Um token de API **dedicado ao CRM**, com as permissões `extension_view` e `extension_password` no domínio da
   instância. Nenhuma outra é necessária.
2. O `domain_uuid` do domínio da instância.
3. Os ramais dos atendentes criados e habilitados.
4. O endereço WSS da central para o registro SIP pelo navegador. **A porta (7443 é comum em FreeSWITCH) não foi
   verificada na documentação**: confirme no servidor.
5. O domínio SIP da conta. A documentação manda usá-lo quando `retrieve-sip-credentials` devolve
   `domain: "public"`.

**Nunca use `regenerate-sip-credentials`.** Ele troca a senha do ramal e derruba os aparelhos que já estão
registrados nele. O CRM só lê a credencial.

## 3. Variáveis (Dokploy, serviço `backend`)

Todas são opcionais. Vazias, o boot sobe normalmente e as rotas respondem 503 `TELEFONIA_NAO_CONFIGURADA`.

| Variável | Exemplo (falso) | Observação |
|---|---|---|
| `TELEFONIA_FSPBX_URL_BASE` | `https://pabx.exemplo.test` | Raiz do portal, só `https`, sem caminho, query nem usuário. A API fica em `/api/v1`. |
| `TELEFONIA_FSPBX_DOMAIN_UUID` | `6f1c2b9e-…` | UUID do domínio |
| `TELEFONIA_FSPBX_TOKEN` | — | **Segredo.** Só no painel do Dokploy; nunca em chat, repositório ou ticket |
| `TELEFONIA_SIP_WSS_URL` | `wss://pabx.exemplo.test:7443` | Só `wss://` |
| `TELEFONIA_SIP_DOMINIO` | `pabx.exemplo.test` | Usado quando a central responde `domain=public` |
| `TELEFONIA_ICE_SERVERS` | `[{"urls":"stun:stun.exemplo.test:3478"}]` | Array JSON `RTCIceServer`; `credential` de TURN também é segredo |
| `TELEFONIA_SIP_DTMF` | `RFC2833` | Ou `INFO` |
| `TELEFONIA_DISCAGEM_PREFIXO` | vazio | Só dígitos (até 6), se a central exigir prefixo de saída |
| `TELEFONIA_FSPBX_TIMEOUT_CONEXAO` / `_CONSULTA` | `3s` / `8s` | |

Depois de mudar variável, é preciso reimplantar o backend.

## 4. Ligar no `crm-teste` (operador, depois do deploy)

1. Preencher as variáveis da seção 3 no Dokploy e reimplantar o backend.
2. Ligar a flag:

   ```sql
   UPDATE feature_flag SET habilitado = TRUE WHERE chave = 'telefonia';
   ```

   As permissões releem a flag em até 2 s (`synapse.permissoes.revalidacao`).
3. Como GESTOR, abrir Equipe → integrante → Ramal, escolher o ramal e salvar. Isso chama a central
   (`retrieve-an-extension`) e recusa ramal desabilitado ou suspenso.
4. Como o atendente, abrir o CRM: o navegador pede a credencial (`retrieve-sip-credentials`) e registra o
   ramal. Fazer e receber uma ligação de teste.
5. Conferir no log do backend só linhas `TELEFONIA_FSPBX operacao=... http=... duracaoMs=...`, sem corpo,
   URL com segredo ou senha.

### Desligar (rollback)

```sql
UPDATE feature_flag SET habilitado = FALSE WHERE chave = 'telefonia';
```

As rotas voltam a 404/403 em até 2 s e o navegador para de pedir credencial. Os vínculos de ramal ficam
guardados para quando ligar de novo. Para apagar também as variáveis, basta limpá-las no Dokploy e
reimplantar.

## 5. Segurança

- A senha SIP vive só durante a requisição: não vai para banco, Redis, cache, log nem auditoria. Os
  `toString()` de `CredencialSip`, `Softphone`, `ServidorIce` e `TelefoniaProperties` são redigidos.
- A auditoria registra `VINCULAR_RAMAL_AO_USUARIO` e `DESVINCULAR_RAMAL_DO_USUARIO` (só `usuarioId`,
  `extensionUuid` e `ramal`) e `OBTER_CREDENCIAL_DO_SOFTPHONE` (quem pediu, quando e de onde, sem dados).
- Os erros da central viram `motivo`. Nenhum corpo, header ou URL da central chega ao cliente ou ao log.
- O cliente HTTP não segue redirect, aceita no máximo 256 KiB por resposta e lê no máximo 20 páginas de
  100 ramais.
- Com N réplicas do backend, o limite de 10 credenciais por minuto vale por réplica: o teto efetivo é N × 10.

## 6. Lacunas conhecidas da fase 1

- Desativar um usuário não libera o ramal dele: remova o vínculo em Equipe antes.
- Um usuário fora do teto de `telefonia.ligar` (OPERADOR) pode ter ramal vinculado, mas não recebe credencial.
- Gravação é da fase 5: `modoDeGravacao` é sempre `"desligada"`.
