import { describe, expect, it } from "vitest";

import {
  escreverForaDoExpediente, lerForaDoExpediente, lerPeriodos,
} from "./conteudo-expedientes";
import { escreverFaq, lerFaq } from "./conteudo-faq";
import {
  escreverMensagens, gravarMensagem, lerMensagens, outrasMensagens, preverMensagem, variaveisNaoFornecidas, eventoDaChave,
} from "./conteudo-mensagens";
import {
  comLinhaAlterada, comLinhaNova, estaIncompleta, estaIntocada, filtrarLinhas, itensParaGravar, linhasDaBase, semLinha,
} from "./planilha-faq";

const FAQ = JSON.stringify([
  { pergunta: "Qual o horário?", resposta: "Das 8h às 18h.", ativo: true, categoria: "geral" },
  { pergunta: "Vocês entregam?", resposta: "Sim, em toda a região.", ativo: false },
]);

function linhasDaFaq() {
  const leitura = lerFaq(FAQ);
  if (!leitura.valido) throw new Error("fixture inválida");
  return linhasDaBase(leitura.itens);
}

describe("ia.faq", () => {
  it("regrava o array inteiro preservando campos desconhecidos e ordem", () => {
    const linhas = linhasDaFaq();
    const gravado = escreverFaq(itensParaGravar(comLinhaAlterada(linhas, linhas[0].id, { resposta: "Das 9h às 17h." })));
    expect(JSON.parse(gravado)).toEqual([
      { pergunta: "Qual o horário?", resposta: "Das 9h às 17h.", ativo: true, categoria: "geral" },
      { pergunta: "Vocês entregam?", resposta: "Sim, em toda a região.", ativo: false },
    ]);
  });

  it("linha nova intocada não é gravada; pela metade, bloqueia", () => {
    const linhas = comLinhaNova(linhasDaFaq(), "nova-0");
    expect(estaIntocada(linhas[2])).toBe(true);
    expect(itensParaGravar(linhas)).toHaveLength(2);
    const pelaMetade = comLinhaAlterada(linhas, "nova-0", { pergunta: "Aceita cartão?" });
    expect(estaIncompleta(pelaMetade[2])).toBe(true);
    expect(itensParaGravar(pelaMetade)).toHaveLength(3);
  });

  it("excluir não muda a identidade das outras linhas", () => {
    const linhas = linhasDaFaq();
    expect(semLinha(linhas, linhas[0].id)).toEqual([linhas[1]]);
  });

  it("busca sem diferenciar acento e caixa, mantendo o número e a linha em edição", () => {
    const linhas = linhasDaFaq();
    expect(filtrarLinhas(linhas, "REGIAO").map((r) => r.numero)).toEqual([2]);
    expect(filtrarLinhas(linhas, "REGIAO", linhas[0].id)).toHaveLength(2);
    expect(filtrarLinhas(linhas, "  ")).toHaveLength(2);
    expect(filtrarLinhas(linhas, "nada disso")).toEqual([]);
  });

  it.each([
    ["{", "json"],
    ['{"a":1}', "naoArray"],
    ['[{"pergunta":"a","resposta":"b"}]', "itemSemAtivo"],
    ['[{"pergunta":" ","resposta":"b","ativo":true}]', "semPergunta"],
    ['[{"pergunta":"a","resposta":"","ativo":false}]', "semResposta"],
    ["[null]", "itemSemAtivo"],
  ])("recusa o que o backend recusaria: %s", (valor, motivo) => {
    expect(lerFaq(valor)).toMatchObject({ valido: false, motivo });
  });
});

describe("automacao.mensagens_sistema", () => {
  const BASE = [
    { chave: "BOAS_VINDAS", texto: "Olá!", ativo: true, origem: "importado" },
    { chave: "FORA_DO_EXPEDIENTE", texto: "{{nome}}, voltamos {horario}.\nAté logo.", ativo: true },
  ];

  it("altera o evento no lugar, preservando o resto, as quebras de linha e os itens fora do catálogo", () => {
    const gravado = JSON.parse(escreverMensagens(gravarMensagem(BASE, "FORA_DO_EXPEDIENTE", { ativo: false })));
    expect(gravado).toEqual([BASE[0], { ...BASE[1], ativo: false }]);
    expect(outrasMensagens(BASE)).toEqual([BASE[0]]);
  });

  it.each([
    "TRANSFERENCIA_INDISPONIVEL", "TRANSFERENCIA_AGUARDANDO_ATENDENTE", "TRANSFERENCIA_AGUARDANDO_FORA_EXPEDIENTE",
  ])("%s é aceita, editável e só preenche o nome", (chave) => {
    expect(lerMensagens(JSON.stringify([{ chave, texto: "Olá, {nome}", ativo: true }])).valido).toBe(true);
    expect(eventoDaChave(chave)).toMatchObject({ variaveis: ["nome"], temTextoPadrao: true });
  });

  it("aceita a mensagem do atendente escolhido indisponível, com nome e atendente", () => {
    const chave = "ATENDENTE_ESCOLHIDO_INDISPONIVEL";
    expect(lerMensagens(JSON.stringify([{ chave, texto: "{atendente} saiu", ativo: true }])).valido).toBe(true);
    expect(eventoDaChave(chave)).toMatchObject({ variaveis: ["nome", "atendente"], temTextoPadrao: true });
  });

  it("acrescenta no fim o evento que ainda não existe", () => {
    expect(gravarMensagem(BASE, "PEDIDO_DE_AVALIACAO", { texto: "Como foi?", ativo: true }).at(-1))
      .toEqual({ chave: "PEDIDO_DE_AVALIACAO", texto: "Como foi?", ativo: true });
  });

  it.each([
    ['[{"chave":"BOAS_VINDAS","texto":"","ativo":true}]', "semTexto"],
    ['[{"chave":"BOAS_VINDAS","texto":"a","ativo":true},{"chave":"BOAS_VINDAS","texto":"b","ativo":false}]', "chaveDuplicada"],
    ['[{"chave":"CHAVE_INEXISTENTE","texto":"a","ativo":true}]', "chaveDesconhecida"],
    ['[{"texto":"a","ativo":true}]', "semChave"],
  ])("recusa o que o backend recusaria: %s", (valor, motivo) => {
    expect(lerMensagens(valor)).toMatchObject({ valido: false, motivo });
  });

  it("aponta a variável que o evento não preenche e monta a prévia como a automação", () => {
    const texto = "Oi {{nome}}, [atendente] atende às {horario}.";
    expect(variaveisNaoFornecidas(texto, ["nome", "atendente"])).toEqual(["horario"]);
    expect(preverMensagem(texto, { nome: "Ana", atendente: "Bia" })).toBe("Oi Ana, Bia atende às {horario}.");
  });
});

describe("expedientes", () => {
  it("só aceita janelas que a automação aceita", () => {
    expect(lerPeriodos('[{"dia":1,"inicio":"08:00","fim":"12:00"}]')).toHaveLength(1);
    expect(lerPeriodos('[{"dia":1,"inicio":"12:00","fim":"08:00"}]')).toBeNull();
    expect(lerPeriodos('[{"dia":7,"inicio":"08:00","fim":"12:00"}]')).toBeNull();
  });

  it("preserva campos desconhecidos do fora do expediente e tira o aviso vazio", () => {
    expect(lerForaDoExpediente("")).toEqual({ ativa: false });
    expect(lerForaDoExpediente('{"ativa":true,"avisoFallback":""}')).toBeNull();
    expect(JSON.parse(escreverForaDoExpediente({ ativa: false, setor: "x" }, true, "  "))).toEqual({ ativa: true, setor: "x" });
  });
});
