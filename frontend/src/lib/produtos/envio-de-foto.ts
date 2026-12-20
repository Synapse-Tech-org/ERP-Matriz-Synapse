import type { EnvioDeFoto } from "./types";

export class FalhaNoEnvioAoArmazenamento extends Error {
  constructor(readonly status: number) {
    super(`Envio ao armazenamento recusado (${status})`);
    this.name = "FalhaNoEnvioAoArmazenamento";
  }
}

/**
 * POST `multipart/form-data` direto ao MinIO com os campos da política (§3.4, passo 2): sem o token do
 * CRM, que não pode ir para outro host. XHR em vez de `fetch` porque só ele informa o progresso do envio.
 */
export function enviarAoArmazenamento(envio: EnvioDeFoto, arquivo: File, aoProgredir: (porcentagem: number) => void): Promise<void> {
  const corpo = new FormData();
  for (const [campo, valor] of Object.entries(envio.campos)) corpo.append(campo, valor);
  // O arquivo vai por último: a política S3 ignora campos depois de `file`.
  corpo.append("file", arquivo);
  return new Promise((resolver, rejeitar) => {
    const requisicao = new XMLHttpRequest();
    requisicao.open("POST", envio.url);
    requisicao.upload.onprogress = (evento) => {
      if (evento.lengthComputable) aoProgredir(Math.round((evento.loaded / evento.total) * 100));
    };
    requisicao.onload = () => (requisicao.status >= 200 && requisicao.status < 300
      ? resolver()
      : rejeitar(new FalhaNoEnvioAoArmazenamento(requisicao.status)));
    requisicao.onerror = () => rejeitar(new FalhaNoEnvioAoArmazenamento(0));
    requisicao.send(corpo);
  });
}
