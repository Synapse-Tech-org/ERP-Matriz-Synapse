import { lerSaidaResponses } from "../conversa/agente/responses.js";
import { objeto } from "../conversa/json.js";
import type { TransporteJson } from "../followup/http.js";

export const campos = ["email", "cpf", "empresa", "localizacao"] as const;
export type Campo = typeof campos[number];

// O CRM rejeita o lote inteiro se um campo for invalido.
function validar(nome: string, valor: string, mensagens: Analise["mensagens"]) {
  if (nome === "resumo") return valor;
  if (nome === "cpf") {
    const cpf = valor.replace(/\D/g, "");
    if (!/^\d{11}$/.test(cpf) || /^(\d)\1+$/.test(cpf) ||
        !mensagens.some(m => m.conteudo.replace(/\D/g, "").includes(cpf))) return null;
    for (const tamanho of [9,10]) {
      let soma = 0;
      for (let i = 0; i < tamanho; i++) soma += Number(cpf[i]) * (tamanho + 1 - i);
      if ((soma * 10 % 11) % 10 !== Number(cpf[tamanho])) return null;
    }
    return cpf;
  }
  if (valor.length > (nome === "empresa" ? 150 : 200)) return null;
  if (nome === "email") {
    const email = valor.toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
      mensagens.some(m => m.conteudo.toLowerCase().includes(email)) ? email : null;
  }
  return valor;
}

export interface Analise {
  resumo: boolean;
  camposVazios: Campo[];
  mensagens: { remetente: string; conteudo: string }[];
}

export class ModeloEv05 {
  constructor(private http: TransporteJson, private chave: string, private modelo: string) {}

  async gerar(prompt: string, entrada: Analise) {
    const nomes = [...(entrada.resumo ? ["resumo"] : []), ...entrada.camposVazios];
    const properties = Object.fromEntries(nomes.map(n => [n, { type: ["string", "null"] }]));
    const r = await this.http.chamar("https://api.openai.com/v1/responses", {
      Authorization: "Bearer " + this.chave,
    }, {
      model: this.modelo, store: false, max_output_tokens: 1600,
      input: [{ role: "system", content: prompt }, { role: "user", content: JSON.stringify(entrada) }],
      text: { format: { type: "json_schema", name: "ev05", strict: true,
        schema: { type: "object", properties, required: nomes, additionalProperties: false } } },
    });
    const mensagem = lerSaidaResponses(objeto(r)).message;
    if (typeof mensagem.content !== "string") throw new Error("EV05_SEM_TEXTO");
    const resultado = objeto(JSON.parse(mensagem.content));
    const validado: Record<string, string | null> = {};
    for (const nome of nomes) {
      const valor = resultado[nome];
      if (valor !== null && (typeof valor !== "string" || valor.includes("\0")))
        throw new Error("EV05_SAIDA_INVALIDA");
      validado[nome] = valor?.trim() ? validar(nome, valor.trim(), entrada.mensagens) : null;
    }
    return validado;
  }
}
