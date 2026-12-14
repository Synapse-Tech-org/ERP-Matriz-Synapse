import { MAX_AGE_COOKIE_REFRESH_SEGUNDOS } from "./constants";

const SEGUNDOS_POR_UNIDADE: Record<string, number> = { s: 1, m: 60, h: 3_600, d: 86_400 };
/** Os navegadores cortam cookies em cerca de 400 dias. */
const LIMITE_SEGUNDOS = 400 * SEGUNDOS_POR_UNIDADE.d;

/**
 * Validade do cookie, no formato do backend (`7d`, `720h`). Lida a cada chamada: a imagem é uma só e o
 * ambiente é de cada instância. Ausente ou inválida vale 7 dias.
 *
 * <p>Precisa do mesmo valor no backend. Se aqui for maior, o cookie sobrevive a um token já expirado e
 * a pessoa volta para o login.
 */
export function validadeDoCookieRefresh(): number {
  const [, quantidade, unidade] = /^(\d+)([smhd])$/i.exec(process.env.SYNAPSE_REFRESH_TOKEN_VALIDADE?.trim() ?? "") ?? [];
  const segundos = quantidade ? Number(quantidade) * SEGUNDOS_POR_UNIDADE[unidade.toLowerCase()] : 0;
  return segundos > 0 ? Math.min(segundos, LIMITE_SEGUNDOS) : MAX_AGE_COOKIE_REFRESH_SEGUNDOS;
}

/** A mesma política precisa ser aplicada a cada emissão/rotação do refresh token. */
export function opcoesCookieRefresh(manterSessaoAtiva: boolean) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    ...(manterSessaoAtiva ? { maxAge: validadeDoCookieRefresh() } : {}),
  };
}
