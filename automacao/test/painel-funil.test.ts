import assert from "node:assert/strict";
import test from "node:test";
import { criarAplicacao } from "../src/app.js";
import { carregarConfiguracao } from "../src/config.js";
import { CatalogoFunilCrm } from "../src/operacao/funil-crm.js";

const id = "c963b102-0f47-4f81-86d0-ca50ef17daa7";
const catalogo = "/painel/api/funil/etapas";
const host = "painel.local";
const origem = "https://" + host;
const etapa = { nome: "Novo Contato", ordem: 1, descricao: "Primeiro contato.",
  resultado: "EM_ANDAMENTO", corVisual: null };

async function fixture(papel: string, respostaCrm: typeof fetch) {
  const usuario = { id: "p1", nome: "Conta de teste", papel };
  const app = criarAplicacao(carregarConfiguracao({}), {}, {
    cookieSeguro: true,
    identidade: {
      autenticar: async () => ({ usuario, token: "fixture-nao-expor", validadeSegundos: 60 }),
      validar: async () => usuario,
    },
    funil: new CatalogoFunilCrm("https://crm.local", respostaCrm),
  });
  const login = await app.inject({ method: "POST", url: "/painel/api/sessao",
    payload: { email: "teste@example.com", senha: "fixture" } });
  assert.equal(login.statusCode, 200);
  const cookie = String(login.headers["set-cookie"]).split(";")[0]!;
  return { app, headers: { cookie, host, origin: origem } };
}

test("painel lista, cria, edita e apaga no CRM com a identidade da sessao, sem expor campos extras", async t => {
  const chamadas: { method?: string | undefined; path: string; body: unknown }[] = [];
  const { app, headers } = await fixture("GESTOR", async (url, opcoes) => {
    assert.equal(new URL(String(url)).origin, "https://crm.local");
    assert.equal(new Headers(opcoes?.headers).get("authorization"), "Bearer fixture-nao-expor");
    assert.equal(opcoes?.redirect, "error");
    const method = opcoes?.method;
    chamadas.push({ method, path: new URL(String(url)).pathname,
      body: opcoes?.body ? JSON.parse(String(opcoes.body)) : null });
    const dados = { id, ...etapa, interno: "nao deve vazar" };
    if (method === "DELETE") return new Response(null, { status: 204 });
    if (method === "GET") return Response.json([dados]);
    return Response.json(dados, { status: method === "POST" ? 201 : 200 });
  });
  t.after(() => app.close());
  const lista = await app.inject({ url: catalogo, headers });
  assert.equal(lista.statusCode, 200);
  assert.deepEqual(lista.json(), [{ id, ...etapa }]);
  const criada = await app.inject({ method: "POST", url: catalogo, headers, payload: etapa });
  assert.equal(criada.statusCode, 201);
  assert.deepEqual(criada.json(), { id, ...etapa });
  const editada = await app.inject({
    method: "PUT", url: catalogo + "/" + id, headers, payload: { ...etapa, descricao: "" },
  });
  assert.equal(editada.statusCode, 200);
  assert.equal((await app.inject({ method: "DELETE", url: catalogo + "/" + id, headers })).statusCode, 204);
  assert.deepEqual(chamadas, [
    { method: "GET", path: "/api/v1/etapas", body: null },
    { method: "POST", path: "/api/v1/etapas", body: etapa },
    { method: "PUT", path: "/api/v1/etapas/" + id, body: { ...etapa, descricao: "" } },
    { method: "DELETE", path: "/api/v1/etapas/" + id, body: null },
  ]);
});

test("painel bloqueia escrita sem sessao, sem origem confiavel ou sem papel de gestao", async t => {
  let chamadas = 0;
  const crm: typeof fetch = async () => { chamadas++; return Response.json([]); };
  const gestor = await fixture("ADMINISTRADOR", crm);
  const leitor = await fixture("SUBGESTOR", crm);
  t.after(() => Promise.all([gestor.app.close(), leitor.app.close()]));
  assert.equal((await gestor.app.inject(catalogo)).statusCode, 401);
  assert.equal((await leitor.app.inject({ url: catalogo, headers: leitor.headers })).statusCode, 200);
  for (const method of ["POST", "PUT", "DELETE"] as const) {
    const url = method === "POST" ? catalogo : catalogo + "/" + id;
    const dados = method === "DELETE" ? {} : { payload: etapa };
    const doLeitor = await leitor.app.inject({ method, url, headers: leitor.headers, ...dados });
    assert.equal(doLeitor.statusCode, 403);
    assert.equal(doLeitor.json().codigo, "ETAPA_SEM_PERMISSAO");
    for (const origin of ["", "https://fora.local"]) {
      const bloqueada = await gestor.app.inject({
        method, url, headers: { ...gestor.headers, origin }, ...dados,
      });
      assert.equal(bloqueada.statusCode, 403);
      assert.equal(bloqueada.json().codigo, "ORIGEM_INVALIDA");
    }
  }
  assert.equal(chamadas, 1);
});

test("painel valida campos e ID antes de enviar; mapeia erro do CRM sem divulgar seu corpo", async t => {
  let chamadas = 0;
  const { app, headers } = await fixture("GESTOR", async () => {
    chamadas++;
    return Response.json({ detail: "texto interno" }, { status: 409 });
  });
  t.after(() => app.close());
  for (const payload of [
    { ...etapa, nome: "  " }, { ...etapa, ordem: 0 }, { ...etapa, resultado: "INVALIDO" },
    { ...etapa, descricao: "x".repeat(1001) },
  ]) assert.equal((await app.inject({ method: "POST", url: catalogo, headers, payload })).statusCode, 400);
  assert.equal((await app.inject({ method: "DELETE", url: catalogo + "/invalido", headers })).statusCode, 400);
  assert.equal(chamadas, 0);
  const conflito = await app.inject({ method: "POST", url: catalogo, headers, payload: etapa });
  assert.equal(conflito.statusCode, 409);
  assert.deepEqual(conflito.json(), { codigo: "ETAPA_CONFLITO" });
  assert.equal(chamadas, 1);
});
