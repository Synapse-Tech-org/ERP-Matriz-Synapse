# TLS privado para o repasse de conversa

Este procedimento é exclusivo da branch `codex/frontend-automacao-hml` e da stack `crm-teste`.
O proxy recebe o POST em `https://synapse-automacao-repasse-tls:8443/internal/v1/conversa/eventos`
e o encaminha ao TypeScript pela rede da stack. Ele aceita apenas esse POST, não publica portas
e fica desligado por padrão. O TypeScript continua validando o `X-Synapse-Webhook-Token`.

## Preparar o certificado

No nó manager da homologação, providencie um certificado de servidor com SAN DNS
`synapse-automacao-repasse-tls`, assinado por uma CA de homologação. Instale o certificado
com a cadeia necessária em `/opt/synapse/crm-teste/repasse-tls/server.crt` e a chave correspondente
em `/opt/synapse/crm-teste/repasse-tls/server.key`. A chave deve pertencer ao root e ter modo `0600`.
Mantenha a chave privada da CA fora do diretório montado. Com vários managers, disponha os
arquivos em cada nó elegível ou restrinja o proxy ao nó provisionado.

Se ainda não existir uma CA de homologação, gere uma dedicada em um diretório privado na máquina
de operação. Exemplo Linux usando OpenSSL:

```bash
umask 077
pki=$(mktemp -d)
cd "$pki" || exit 1
openssl req -x509 -newkey rsa:3072 -nodes -days 365 -sha256 \
  -subj '/CN=CRM teste CA repasse' -addext 'basicConstraints=critical,CA:TRUE,pathlen:0' \
  -addext 'keyUsage=critical,keyCertSign,cRLSign' -keyout ca.key -out ca.crt
openssl req -new -newkey rsa:2048 -nodes -subj '/CN=synapse-automacao-repasse-tls' \
  -keyout server.key -out server.csr
cat > server.ext <<'EOF'
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:synapse-automacao-repasse-tls
EOF
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial \
  -days 90 -sha256 -extfile server.ext -out server.crt
openssl verify -CAfile ca.crt -verify_hostname synapse-automacao-repasse-tls server.crt
base64 -w0 ca.crt; printf '\n'
```

A última linha gera o valor de `AUTOMACAO_WEBHOOK_CA_PEM_BASE64`. É o **certificado público** da CA,
em Base64 de uma linha. Guarde `ca.key` no armazenamento privado da operação e renove o certificado
de servidor antes do vencimento. O proxy lê o certificado na inicialização.

## Implantar e verificar

1. Confirme que o Compose Path é `docker/dokploy-stack.yml` na branch de homologação e selecione
   a imagem publicada desse commit. Preserve a URL atual do n8n e deixe
   `AUTOMACAO_WEBHOOK_CA_PEM_BASE64` em branco nessa primeira implantação.
2. Configure `AUTOMACAO_REPASSE_TLS_REPLICAS=1`. Use `AUTOMACAO_REPASSE_TLS_DIR` só se o diretório
   de certificados for diferente do padrão. Faça deploy da stack de teste.
3. Confira `capacidades.conversaDisponivel=true` no TypeScript. A partir da task do backend,
   faça o probe abaixo com o certificado público `ca.crt`. Espere **401**. Isso valida DNS, TLS com
   hostname e chegada ao handler com autenticação ativa. O teste usa um token ausente.
4. Salve juntas no Dokploy a URL interna do proxy e `AUTOMACAO_WEBHOOK_CA_PEM_BASE64`. Mantenha
   o token de repasse já configurado e faça deploy. A CA se aplica só ao cliente HTTP do repasse.
5. Envie um texto do número autorizado conforme o roteiro de conversa. Confira a execução no
   TypeScript e o recebimento no aparelho.

Exemplo do probe na VPS, com `BACKEND` apontando para o container do serviço de **crm-teste**:

```bash
docker exec -i "$BACKEND" sh -c '
  ca=$(mktemp)
  trap '\''rm -f "$ca"'\'' EXIT
  cat > "$ca"
  curl --cacert "$ca" --silent --show-error --max-time 8 \
    --output /dev/null --write-out "HTTP %{http_code}\n" \
    -H "Content-Type: application/json" --data "{}" \
    https://synapse-automacao-repasse-tls:8443/internal/v1/conversa/eventos
' < ca.crt
```

Para voltar ao n8n, restaure a URL anterior e limpe `AUTOMACAO_WEBHOOK_CA_PEM_BASE64` **no mesmo
deploy**. A CA privada substitui a confiança padrão apenas no cliente de repasse, portanto deixá-la
preenchida com a URL do n8n pode impedir a validação do certificado do n8n. Após conferir o destino
restaurado, volte `AUTOMACAO_REPASSE_TLS_REPLICAS` para `0`.
