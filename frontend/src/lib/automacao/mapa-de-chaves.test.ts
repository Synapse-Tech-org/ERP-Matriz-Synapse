import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { TEXTOS_AUTOMACAO_V2_PADRAO } from "@/lib/config/textos-automacao-v2.padrao";

import { ABAS_COM_CHAVES, MAPA_DE_CHAVES, destinoDaChave, parametrosDoGrupo } from "./mapa-de-chaves";

const BANCO = resolve(process.cwd(), "../backend/crm-app/src/main/resources/db");

/** Chaves inseridas em `configuracao_automacao` por migration ou seed. */
function chavesDoBanco(): string[] {
  const chaves = new Set<string>();
  for (const pasta of ["migration", "seed"]) {
    for (const arquivo of readdirSync(resolve(BANCO, pasta)).filter((nome) => nome.endsWith(".sql"))) {
      const sql = readFileSync(resolve(BANCO, pasta, arquivo), "utf8").replace(/--[^\n]*/g, "");
      for (const comando of sql.split(/(?=\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|CREATE|ALTER)\b)/i)) {
        if (!/^INSERT\s+INTO\s+configuracao_automacao\b/i.test(comando)) continue;
        for (const m of comando.matchAll(/(?:\(|SELECT)\s*'([a-z]+(?:[._-][a-z0-9]+)+)'\s*,/gi)) chaves.add(m[1]);
      }
    }
  }
  return [...chaves];
}

describe("mapa de chaves da Automação", () => {
  it("dá um destino declarado a toda chave criada no banco", () => {
    const chaves = chavesDoBanco();
    expect(chaves.length).toBeGreaterThan(70);
    const semDestino = chaves.filter((chave) => !Object.hasOwn(MAPA_DE_CHAVES, chave) && !chave.startsWith("clinica."));
    expect(semDestino).toEqual([]);
  });

  it("põe cada chave em no máximo uma aba, e as sem aba têm dona ou estão aposentadas", () => {
    for (const [chave, destino] of Object.entries(MAPA_DE_CHAVES)) {
      if (destino.aba === null) expect(Boolean(destino.outraTela) !== Boolean(destino.aposentada), chave).toBe(true);
      else expect(ABAS_COM_CHAVES, chave).toContain(destino.aba);
    }
  });

  it("manda chave desconhecida para Avançado e chave clínica para a tela clínica", () => {
    expect(destinoDaChave("instancia.chave_criada_a_mao")).toEqual({ aba: "avancado", editor: "generico" });
    expect(destinoDaChave("clinica.outra")).toMatchObject({ aba: null, outraTela: "clinica" });
    expect(destinoDaChave("toString").aba).toBe("avancado");
  });

  it("não mostra a chave de férias em lugar nenhum: as férias valem sempre", () => {
    expect(destinoDaChave("ia.distribuicao.ferias_substituicao")).toMatchObject({ aba: null, aposentada: true });
  });

  it("manda tudo da finalização para Configurações gerais", () => {
    const finalizacao = Object.entries(MAPA_DE_CHAVES).filter(([chave]) => /^atendimento\.finaliza|^atendimentos\.limite/.test(chave));
    expect(finalizacao.length).toBeGreaterThanOrEqual(8);
    for (const [chave, destino] of finalizacao) expect(destino, chave).toMatchObject({ aba: null, outraTela: "configuracoesGerais" });
  });

  it.each([
    ["ia.perfil.nome", "personalidade"], ["ia.saudacao.habilitada", "personalidade"], ["ia.resumo.intervalo_horas", "personalidade"],
    ["automacao.comando_reset", "geral"], ["funil.classificacao.habilitada", "geral"],
    ["transferencia.por_lista", "distribuicao"], ["ia.distribuicao.lista.atendente_indisponivel", "distribuicao"],
    ["avaliacao_atendimento.habilitada", "envio"], ["sistematicas.expediente", "envio"],
  ])("%s mora em %s", (chave, aba) => {
    expect(destinoDaChave(chave).aba).toBe(aba);
  });

  it("tira a FAQ e as mensagens do sistema de Avançado", () => {
    expect(destinoDaChave("ia.faq")).toEqual({ aba: "conhecimento", editor: "faq" });
    expect(destinoDaChave("automacao.mensagens_sistema")).toEqual({ aba: "sistema", editor: "mensagens" });
  });

  it("tem rótulo e ajuda em português para tudo o que aparece fora de Avançado em controle genérico", () => {
    const textos = TEXTOS_AUTOMACAO_V2_PADRAO.chaves as Record<string, { rotulo: string; ajuda: string } | undefined>;
    const semTexto = Object.entries(MAPA_DE_CHAVES)
      // Expediente e fora do expediente têm editor e textos próprios.
      .filter(([, destino]) => ["generico", "texto-longo", "leitura"].includes(destino.editor) && destino.grupo !== undefined)
      .map(([chave]) => chave)
      .filter((chave) => !textos[chave]?.rotulo || !textos[chave]?.ajuda);
    expect(semTexto).toEqual([]);
  });

  it("devolve os parâmetros do cartão na ordem do mapa, sem inventar os ausentes", () => {
    const parametros = [{ chave: "ia.distribuicao.fora_expediente" }, { chave: "ia.distribuicao.atendente_vinculado" },
      { chave: "ia.distribuicao.sequencial" }];
    expect(parametrosDoGrupo(parametros, "escolha").map((p) => p.chave))
      .toEqual(["ia.distribuicao.sequencial", "ia.distribuicao.atendente_vinculado"]);
  });
});
