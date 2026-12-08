/**
 * Cores de destaque oferecidas em Configurações › Interface › Aparência. Fica fora de módulo
 * "use client" porque o TemaSchema, que roda no servidor, valida `corDestaquePadrao` com esta lista.
 * `docker/provisionamento/marca/contraste-tema.mjs` repete a lista; um teste garante que são iguais.
 */
export const cores = ["azul", "indigo", "petroleo", "verde", "ambar", "vermelho"] as const;

export type CorDeDestaque = (typeof cores)[number];

/** Vale quando o tema da instância não traz `corDestaquePadrao`. */
export const COR_DE_DESTAQUE_PADRAO: CorDeDestaque = "azul";
