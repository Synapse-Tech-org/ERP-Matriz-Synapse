import assert from "node:assert/strict";
import test from "node:test";
import { stringify } from "flatted";
import { criarAplicacao } from "../src/app.js";
import { carregarConfiguracao } from "../src/config.js";
import { carregarBanco } from "../src/operacao/configuracao.js";
import { lerEtapas } from "../src/operacao/etapas.js";
import {
  autorizarPainel,
  FalhaIdentidade,
  type ProvedorIdentidade,
} from "../src/operacao/identidade.js";
import { SessoesPainel } from "../src/operacao/sessoes.js";
import { aplicarMigracoes } from "../src/operacao/migracoes.js";
import { autorizarTokenConsulta, emitirTokenConsulta } from "../src/operacao/token-consulta.js";
import type { Pool } from "pg";
import type { RepositorioExecucoes } from "../src/operacao/contratos.js";
import { chaveResumoTransferencia } from "../src/conversa/agente/configuracao-resumo-transferencia.js";
import { chaveLimpezaFollowup } from "../src/followup/configuracao-limpeza.js";
import { chaveAlertasDiscord } from "../src/operacao/configuracao-alertas.js";
import { chavesRegrasPrompt } from "../src/conversa/agente/regras-prompt.js";
import { chavesPrompt } from "../src/conversa/agente/prompts.js";
import { chaveEscopoMemoria } from "../src/conversa/agente/configuracao-memoria.js";
import { chaveMenuSetores } from "../src/conversa/agente/configuracao-menu-setores.js";

const usuario = { id: "gestor-teste", nome: "Gestor", papel: "GESTOR" };
const permissoes = () => ({
  usuarioId: usuario.id,
  capacidades: {
    "automacao.ver": { permitido: true },
    "clientes.acessar": { permitido: true },
    "atendimentos.ver": { permitido: true, alcance: "TODOS" },
  },
});
const identidade: ProvedorIdentidade = {
  async autenticar() {
    return { token: "token-que-nao-pode-sair", validadeSegundos: 60, usuario };
  },
  async validar() {
    return usuario;
  },
};

test("resumo na transferencia nasce desligado, apenas admin muda e a preferencia e da Disbrel", async t => {
  for (const tenant of ["disbrel","femina"]) {
    const opcoes = new Map<string,string>();
    const logado = (papel: string) => ({id:"fixture",nome:"Teste",papel});
    const a = criarAplicacao(carregarConfiguracao({}),{repositorio:repositorio()},{
      tenant,cookieSeguro:true,
      identidade:{
        async autenticar(email){
          return {token:"fixture",validadeSegundos:120,usuario:logado(email.startsWith("admin")?"ADMINISTRADOR":"GESTOR")};
        },
        async validar(){return logado("ADMINISTRADOR");},
      },
      prompts:{
        async listarPrompts(){return [...opcoes].map(([chave,valor])=>({chave,valor}));},
        async salvarPrompt(chave,valor,id){
          assert.equal(id,"fixture");
          opcoes.set(chave,valor);
        },
      },
    });
    t.after(()=>a.close());
    const login = async (conta: string) => {
      const r = await a.inject({method:"POST",url:"/painel/api/sessao",payload:{email:conta+"@example.test",senha:"fixture"}});
      assert.equal(r.statusCode,200);
      return {cookie:String(r.headers["set-cookie"]).split(";")[0]!};
    };
    const admin = await login("admin");
    const gestor = await login("gestor");
    const url = "/painel/api/prompts";
    const escrever = (valor: string, headers=admin) =>
      a.inject({method:"PUT",url:url+"/"+chaveResumoTransferencia,headers,payload:{valor}});
    const ler = async () => {
      const r = await a.inject({url,headers:admin});
      assert.equal(r.statusCode,200);
      return (r.json() as {chave:string;valor:string}[]).find(p=>p.chave===chaveResumoTransferencia)?.valor;
    };
    const regra = chavesRegrasPrompt.foraComEncaminhamento;
    assert.equal((await escreverRegra(regra,"Nova instrucao",gestor)).statusCode,403);
    assert.equal((await escreverRegra(regra,"Nova instrucao",admin)).statusCode,204);
    assert.equal(opcoes.get(regra),"Nova instrucao");
    assert.equal((await escreverRegra(regra,"",admin)).statusCode,204);
    assert.equal(opcoes.get(regra),"");
    assert.equal((await escreverRegra(chavesPrompt.global,"",admin)).statusCode,400);
    opcoes.clear();
    function escreverRegra(chave: string, valor: string, headers: typeof admin) {
      return a.inject({method:"PUT",url:url+"/"+chave,headers,payload:{valor}});
    }
    const lerLimpeza = async () => (await a.inject({url, headers:admin})).json()
      .find((p: {chave:string}) => p.chave===chaveLimpezaFollowup)?.valor;
    assert.equal(await lerLimpeza(),"false");
    assert.equal((await escreverRegra(chaveLimpezaFollowup,"true",gestor)).statusCode,403);
    assert.equal((await escreverRegra(chaveLimpezaFollowup,"ligado",admin)).statusCode,400);
    assert.equal((await escreverRegra(chaveLimpezaFollowup,"true",admin)).statusCode,204);
    assert.equal(await lerLimpeza(),"true");
    assert.equal((await escreverRegra(chaveLimpezaFollowup,"false",admin)).statusCode,204);
    assert.equal(await lerLimpeza(),"false");
    assert.equal((await escreverRegra(chaveAlertasDiscord,"https://discord.com/",admin)).statusCode,400);
    assert.equal((await escreverRegra(chaveAlertasDiscord,"true",gestor)).statusCode,403);
    assert.equal((await escreverRegra(chaveAlertasDiscord,"true",admin)).statusCode,204);
    assert.equal(opcoes.get(chaveAlertasDiscord),"true");
    const menu = JSON.stringify({modo:"numerado",abertura:"Escolha",invalida:"Repita"});
    assert.equal((await escreverRegra(chaveMenuSetores,menu,gestor)).statusCode,403);
    assert.equal((await escreverRegra(chaveMenuSetores,menu.replace("Repita"," "),admin)).statusCode,400);
    assert.equal((await escreverRegra(chaveMenuSetores,"true",admin)).statusCode,204);
    assert.equal((await escreverRegra(chaveMenuSetores,menu,admin)).statusCode,204);
    const salvosMenu = (await a.inject({url,headers:admin})).json();
    assert.equal(salvosMenu.find((p:{chave:string})=>p.chave===chaveMenuSetores)?.valor,menu);
    opcoes.clear();
    const lerMemoria = async () => (await a.inject({url,headers:admin})).json()
      .find((p:{chave:string})=>p.chave===chaveEscopoMemoria)?.valor;
    assert.equal(await lerMemoria(),"LEAD");
    assert.equal((await escreverRegra(chaveEscopoMemoria,"ATENDIMENTO",gestor)).statusCode,403);
    assert.equal((await escreverRegra(chaveEscopoMemoria,"true",admin)).statusCode,400);
    assert.equal((await escreverRegra(chaveEscopoMemoria,"ATENDIMENTO",admin)).statusCode,204);
    assert.equal(await lerMemoria(),"ATENDIMENTO");
    assert.equal((await escreverRegra(chaveEscopoMemoria,"LEAD",admin)).statusCode,204);
    assert.equal(await lerMemoria(),"LEAD");
    opcoes.clear();
    if (tenant !== "disbrel") {
      assert.equal(await ler(),undefined);
      assert.equal((await escrever("true")).statusCode,404);
      assert.equal(opcoes.size,0);
      continue;
    }
    assert.equal(await ler(),"false");
    assert.equal((await escrever("true",gestor)).statusCode,403);
    assert.equal((await escrever("ligado")).statusCode,400);
    assert.equal(opcoes.size,0);
    assert.equal((await escrever("true")).statusCode,204);
    assert.equal(await ler(),"true");
    assert.equal((await escrever("false")).statusCode,204);
    assert.equal(await ler(),"false");
  }
});

test("migracoes registram checksum, nao reaplicam e recusam historico alterado", async () => {
  const checksums = new Map<number, string>();
  let aplicacoes = 0;
  let rollbacks = 0;
  let liberacoes = 0;
  const client = {
    async query(sql: string, valores?: unknown[]) {
      if (sql.startsWith("SELECT checksum")) {
        const checksum = checksums.get(Number(valores![0]));
        return { rows: checksum ? [{ checksum }] : [] };
      }
      if (sql.startsWith("INSERT INTO automacao_infra.migracao")) {
        checksums.set(Number(valores![0]), String(valores![2]));
        aplicacoes++;
      }
      if (sql === "ROLLBACK") rollbacks++;
      return { rows: [] };
    },
    release() {
      liberacoes++;
    },
  };
  const pool = {
    async connect() {
      return client;
    },
  } as unknown as Pool;
  await aplicarMigracoes(pool);
  await aplicarMigracoes(pool);
  assert.equal(aplicacoes, 25);
  assert.deepEqual([...checksums.keys()], Array.from({ length: 25 }, (_, i) => i + 1));
  checksums.set(1, "checksum-adulterado");
  await assert.rejects(
    aplicarMigracoes(pool),
    /MIGRATION_APLICADA_FOI_ALTERADA/,
  );
  assert.equal(rollbacks, 1);
  assert.equal(liberacoes, 3);
});
function repositorio(): RepositorioExecucoes {
  return {
    estado: () => "PRONTO",
    async preparar() {},
    async fechar() {},
    async resumo() {
      return { total: 0, sucesso: 0, falhas: 0, emExecucao: 0 };
    },
    async listar(filtro) {
      return { itens: [], total: 0, ...filtro };
    },
    async detalhar() {
      return null;
    },
  };
}

test("filtro por fluxo combina situacao, preserva pagina e status expoe sistematicas", async () => {
  const repo = repositorio();
  const app = criarAplicacao(carregarConfiguracao({}), {
    repositorio: repo, token: "fixture",
    sistematicasHabilitadas: () => true,
    sistematicasDisponiveis: () => false,
  });
  const headers = { "x-automacao-token": "fixture" };
  try {
    const r = await app.inject({ url: "/internal/v1/operacao/execucoes?fluxoId=mensagens-sistematicas&status=error&pagina=2", headers });
    assert.equal(r.statusCode, 200);
    assert.equal(r.json().fluxoId, "mensagens-sistematicas");
    assert.equal(r.json().status, "error");
    assert.equal(r.json().pagina, 2);
    assert.equal((await app.inject({ url: "/internal/v1/operacao/execucoes?fluxoId=invalid%27", headers })).statusCode, 400);
    const status = (await app.inject({ url: "/internal/v1/operacao/status", headers })).json();
    assert.equal(status.sistematicasHabilitadas, true);
    assert.equal(status.sistematicasDisponiveis, false);
  } finally { await app.close(); }
});

test("banco opcional, configuracao parcial recusada e pool limitado", () => {
  assert.equal(carregarBanco({}), undefined);
  assert.throws(() => carregarBanco({ AUTOMACAO_DB_NAME: "automacao" }));
  const env = {
    AUTOMACAO_DB_NAME: "automacao",
    AUTOMACAO_DB_USER: "app",
    AUTOMACAO_DB_PASSWORD: "teste",
  };
  assert.equal(carregarBanco(env)?.max, 3);
  assert.throws(() => carregarBanco({ ...env, POSTGRES_DB: "automacao" }));
  assert.throws(() => carregarBanco({ ...env, N8N_DB_NAME: "automacao" }));
  assert.throws(() => carregarBanco({ ...env, AUTOMACAO_DB_NAME: "postgres" }));
  assert.throws(() =>
    carregarBanco({ ...env, AUTOMACAO_DB_SCHEMA: "public; drop" }),
  );
  assert.throws(() => carregarBanco({ ...env, AUTOMACAO_DB_POOL_MAX: "11" }));
});

for (const serializar of [JSON.stringify, stringify]) {
  test(`etapas aceitam ${serializar === stringify ? "flatted" : "JSON"} sem expor payloads`, () => {
    const dado = {
      resultData: {
        runData: {
          Enviar: [
            { executionTime: 12, data: { senha: "SEGREDO" } },
            { executionTime: 3, error: { message: "SEGREDO" } },
          ],
        },
      },
    };
    const resultado = lerEtapas(serializar(dado));
    assert.deepEqual(resultado, [
      { nome: "Enviar", status: "erro", duracaoMs: 15, tentativas: 2 },
    ]);
    assert.ok(!JSON.stringify(resultado).includes("SEGREDO"));
  });
}
test("payload invalido ou sem runData nao inventa etapas", () => {
  assert.equal(lerEtapas("invalido"), undefined);
  assert.equal(lerEtapas("{}"), undefined);
});

test("permissoes do CRM e identidade precisam coincidir", () => {
  assert.deepEqual(autorizarPainel(usuario, permissoes()), usuario);
  assert.throws(
    () => autorizarPainel({ ...usuario, papel: "ATENDENTE" }, permissoes()),
    FalhaIdentidade,
  );
  assert.throws(
    () => autorizarPainel(usuario, { ...permissoes(), usuarioId: "outro" }),
    FalhaIdentidade,
  );
  const parcial = permissoes();
  parcial.capacidades["atendimentos.ver"].alcance = "PROPRIOS";
  assert.throws(() => autorizarPainel(usuario, parcial), FalhaIdentidade);
  assert.throws(
    () => autorizarPainel(usuario, { usuarioId: usuario.id, capacidades: {} }),
    FalhaIdentidade,
  );
});

test("sessao expira, revalida permissoes e nunca devolve JWT", async () => {
  let agora = 0;
  let validacoes = 0;
  const sessoes = new SessoesPainel(
    {
      ...identidade,
      async validar() {
        validacoes++;
        return usuario;
      },
    },
    () => agora,
  );
  const login = await sessoes.entrar("teste@exemplo.com", "senha");
  assert.ok(!JSON.stringify(login).includes("token-que-nao-pode-sair"));
  assert.deepEqual(await sessoes.consultar(login.id), usuario);
  agora = 31000;
  await sessoes.consultar(login.id);
  assert.equal(validacoes, 1);
  agora = 61000;
  await assert.rejects(sessoes.consultar(login.id), FalhaIdentidade);
  const nova = await sessoes.entrar("teste@exemplo.com", "senha");
  await sessoes.sair(nova.id);
  await assert.rejects(sessoes.consultar(nova.id), FalhaIdentidade);
});

test("sessao sobrevive a uma nova instancia do painel e usa o refresh rotativo", async () => {
  let agora = 0;
  const usuario = { id:"u1", nome:"Pessoa", papel:"ADMINISTRADOR" };
  const base = new Map<string, NonNullable<Awaited<ReturnType<import("../src/operacao/sessoes.js").ArmazemSessoes["ler"]>>>>();
  const armazem: import("../src/operacao/sessoes.js").ArmazemSessoes = {
    async ler(id) { return base.get(id); },
    async salvar(id, sessao, nova = false) {
      if (base.has(id) === nova) return false;
      base.set(id, sessao);
      return true;
    },
    async remover(id) { base.delete(id); },
    async comTrava(_id, executar) { return executar(); },
  };
  const identidade = {
    async autenticar() { return { token:"curto", refreshToken:"r1", validadeSegundos:60, usuario }; },
    async validar(token: string) { assert.equal(token,"renovado"); return usuario; },
    async renovar(token: string) {
      assert.equal(token,"r1");
      return { token:"renovado", refreshToken:"r2", validadeSegundos:60 };
    },
    async encerrar(token: string) { assert.equal(token,"r2"); },
  };
  const { id, validadeSegundos } = await new SessoesPainel(identidade,()=>agora,armazem).entrar("conta","senha");
  assert.ok(validadeSegundos > 60);
  agora = 45000;
  const novaInstancia = new SessoesPainel(identidade,()=>agora,armazem);
  assert.equal(await novaInstancia.tokenParaCrm(id),"renovado");
  await novaInstancia.sair(id);
  await assert.rejects(novaInstancia.consultar(id),/SESSAO_EXPIRADA/);
});

test("API externa usa token temporario separado e nao retorna dados de atendimento", async t => {
  const segredo = "uma-chave-ficticia-de-teste-com-32-caracteres";
  const token = emitirTokenConsulta(segredo,60);
  const id = "ia_11111111-1111-1111-1111-111111111111";
  const item = {id,fluxoId:"conversa-agente",fluxoNome:"Conversa IA",status:"error",
    iniciadoEm:null,finalizadoEm:null,modo:"webhook"};
  const app = criarAplicacao(carregarConfiguracao({}), {
    token:segredo,
    repositorio:{
      ...repositorio(),
      async listar({pagina,tamanho,fluxoId}) {
        assert.equal(fluxoId,"conversa-agente");
        return {itens:[item],total:1,pagina,tamanho};
      },
      async detalhar() {
        return {...item,detalhesDisponiveis:true,totalAtendimentos:7,diagnosticoTurno:[
          {fase:"MODELO_HTTP",desdeInicioMs:42,caminho:"OPENAI_TRIAGEM",medidas:{http:200, tentativas:1, cpf:123}},
        ],etapas:[
          {nome:"PROVEDOR_LISTA_HTTP_400",status:"erro",duracaoMs:12,tentativas:1},
          {nome:"texto do provedor com dados privados",status:"erro",duracaoMs:0,tentativas:1},
        ]};
      },
    },
  }, {cookieSeguro:true});
  t.after(()=>app.close());
  const url = "/painel/diagnostico/v1/execucoes";
  const headers = {authorization:"Bearer "+token};
  assert.equal((await app.inject(url)).statusCode,401);
  assert.equal((await app.inject({url,headers:{authorization:"Bearer "+segredo}})).statusCode,401);
  assert.equal((await app.inject({url:"/internal/v1/operacao/execucoes",headers:{"x-automacao-token":token}})).statusCode,401);
  assert.equal((await app.inject({method:"POST",url,headers})).statusCode,404);
  assert.equal((await app.inject({url:url+"?tamanho=100",headers})).statusCode,400);
  const lista = await app.inject({url,headers});
  assert.equal(lista.statusCode,200);
  assert.equal(lista.headers["cache-control"],"no-store");
  assert.equal(lista.json().itens[0].id,id);
  const detalhe = (await app.inject({url:url+"/"+id,headers})).json();
  assert.equal(detalhe.etapas[0].nome,"PROVEDOR_LISTA_HTTP_400");
  assert.equal(detalhe.etapas[1].nome,"ETAPA_SEM_CODIGO_PUBLICO");
  assert.deepEqual(detalhe.diagnosticoTurno,[
    {fase:"MODELO_HTTP",desdeInicioMs:42,caminho:"OPENAI_TRIAGEM",medidas:{http:200, tentativas:1}},
  ]);
  assert.ok(!Object.hasOwn(detalhe,"totalAtendimentos"));
  const expirado = emitirTokenConsulta(segredo,60,100);
  assert.equal(autorizarTokenConsulta("Bearer "+expirado,segredo,160),false);
  assert.equal(autorizarTokenConsulta("Bearer "+expirado,segredo+"diferente",159),false);
});

test("somente a sessao de administrador do painel ve o body mascarado", async t => {
  const id = "ia_11111111-1111-1111-1111-111111111111";
  const segredo = "uma-chave-ficticia-de-teste-com-32-caracteres";
  const conta = (email: string) => ({
    id:email,nome:"Teste",papel:email.startsWith("admin") ? "ADMINISTRADOR" : "GESTOR",
  });
  const app = criarAplicacao(carregarConfiguracao({}), {
    token:segredo,repositorio:{
      ...repositorio(),
      async detalhar() {
        return {id,fluxoId:"conversa-agente",fluxoNome:"Conversa IA",status:"success",modo:"webhook",
          iniciadoEm:null,finalizadoEm:null,detalhesDisponiveis:true,etapas:[],diagnosticoTurno:[{
            fase:"MODELO_PEDIDO",desdeInicioMs:2,caminho:"OPENAI_TRIAGEM",medidas:{},
            pedido:{endpoint:"/v1/chat/completions",modelo:"triagem",ferramentas:[],mensagens:[
              {papel:"system",origem:"sistema",caracteres:16},
              {papel:"user",origem:"mensagem_atual",caracteres:17},
            ],corpo:{model:"triagem",messages:[
              {role:"system",content:"Contexto efetivo"},
              {role:"user",content:"CPF 529.982.247-25"},
            ]}},
          }]};
      },
    },
  }, {cookieSeguro:true,identidade:{
    async autenticar(email){ return {token:email,validadeSegundos:120,usuario:conta(email)}; },
    async validar(token){ return conta(token); },
  }});
  t.after(()=>app.close());
  async function lerPainel(email: string) {
    const login = await app.inject({method:"POST",url:"/painel/api/sessao",payload:{email,senha:"fixture"}});
    assert.equal(login.statusCode,200);
    return app.inject({url:"/painel/api/execucoes/"+id,headers:{cookie:String(login.headers["set-cookie"]).split(";")[0]!}});
  }
  const admin = await lerPainel("admin@example.test");
  assert.equal(admin.statusCode,200);
  assert.equal(admin.headers["cache-control"],"no-store");
  assert.match(admin.body,/Contexto efetivo/);
  assert.doesNotMatch(admin.body,/529\.982/);
  const gestor = await lerPainel("gestor@example.test");
  assert.equal(gestor.statusCode,200);
  assert.doesNotMatch(gestor.body,/"corpo"|Contexto efetivo/);
  const api = await app.inject({url:"/painel/diagnostico/v1/execucoes/"+id,
    headers:{authorization:"Bearer "+emitirTokenConsulta(segredo,60)}});
  assert.equal(api.statusCode,200);
  assert.doesNotMatch(api.body,/"corpo"|Contexto efetivo/);
});

test("API privada exige token, valida filtros e nao inventa execucoes", async () => {
  const app = criarAplicacao(carregarConfiguracao({}), {
    token: "privado",
    repositorio: repositorio(),
  });
  const headers = { "x-automacao-token": "privado" };
  try {
    assert.equal(
      (await app.inject("/internal/v1/operacao/status")).statusCode,
      401,
    );
    assert.equal(
      (
        await app.inject({ url: "/internal/v1/operacao/status", headers })
      ).json().executorDisponivel,
      false,
    );
    assert.equal(
      (
        await app.inject({
          url: "/internal/v1/operacao/execucoes?tamanho=501",
          headers,
        })
      ).statusCode,
      400,
    );
    assert.equal(
      (
        await app.inject({
          url: "/internal/v1/operacao/execucoes?status=erro%27",
          headers,
        })
      ).statusCode,
      400,
    );
    const lista = await app.inject({
      url: "/internal/v1/operacao/execucoes",
      headers,
    });
    assert.deepEqual(lista.json(), {
      itens: [],
      total: 0,
      pagina: 0,
      tamanho: 20,
    });
    assert.equal(
      (
        await app.inject({
          url: "/internal/v1/operacao/execucoes/inexistente",
          headers,
        })
      ).statusCode,
      404,
    );
  } finally {
    await app.close();
  }
});

test("painel independente autentica via CRM e protege consultas por cookie", async () => {
  const app = criarAplicacao(
    carregarConfiguracao({}),
    { repositorio: repositorio() },
    { identidade, cookieSeguro: true },
  );
  try {
    assert.equal((await app.inject("/painel/api/status")).statusCode, 401);
    const login = await app.inject({
      method: "POST",
      url: "/painel/api/sessao",
      payload: { email: "teste@exemplo.com", senha: "teste" },
    });
    assert.equal(login.statusCode, 200);
    assert.ok(!login.body.includes("token-que-nao-pode-sair"));
    const cookie = String(login.headers["set-cookie"]);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /Secure/);
    assert.match(cookie, /SameSite=Strict/);
    const headers = { cookie: cookie.split(";")[0]! };
    assert.equal(
      (await app.inject({ url: "/painel/api/status", headers })).statusCode,
      200,
    );
    assert.equal(
      (
        await app.inject({
          method: "POST",
          url: "/painel/api/sair",
          headers: { ...headers, origin: "https://outro.local" },
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (await app.inject({ method: "POST", url: "/painel/api/sair", headers }))
        .statusCode,
      200,
    );
    assert.equal(
      (await app.inject({ url: "/painel/api/status", headers })).statusCode,
      401,
    );
  } finally {
    await app.close();
  }
});

test("banco ausente e indisponivel aparecem como tal, sem derrubar liveness", async () => {
  const repo = repositorio();
  repo.estado = () => "BANCO_INDISPONIVEL";
  for (const banco of [undefined, repo]) {
    const app = criarAplicacao(carregarConfiguracao({}), {
      token: "teste",
      repositorio: banco,
    });
    try {
      assert.equal((await app.inject("/health/liveness")).statusCode, 200);
      assert.equal(
        (await app.inject("/health/readiness")).statusCode,
        banco ? 503 : 200,
      );
      const r = await app.inject({
        url: "/internal/v1/operacao/status",
        headers: { "x-automacao-token": "teste" },
      });
      assert.equal(r.json().resumo, null);
      assert.equal(
        r.json().estado,
        banco ? "BANCO_INDISPONIVEL" : "BANCO_NAO_CONFIGURADO",
      );
    } finally {
      await app.close();
    }
  }
});
