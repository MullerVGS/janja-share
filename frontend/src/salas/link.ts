/**
 * O link da Sala (ADR 0013, ADR 0024): `/sala/<slug>`, e só. O link é a identidade da Sala: é
 * ele que vai no convite, na barra de endereço e em "Suas salas" — e é ele que traz de volta a
 * Sala que expirou, sem nada a mais no endereço.
 */

/** O que a Sala fixa promete, na mesma frase em todo lugar onde o prazo aparece. */
export const FRASE_DA_SALA_FIXA = 'Volta pelo mesmo link depois que todos saírem.'
export const FRASE_DA_SALA_EFEMERA = 'Some quando todos saírem.'

export function fraseDaGuarda(fixa: boolean): string {
  return fixa ? FRASE_DA_SALA_FIXA : FRASE_DA_SALA_EFEMERA
}

export function enderecoDaSala(slug: string): string {
  return `/sala/${encodeURIComponent(slug)}`
}

/** O sufixo sorteado de 6 hex que a Sala privada ganha no slug (ADR 0011). */
const SUFIXO_PRIVADO = /-[0-9a-f]{6}$/

/**
 * O melhor palpite do nome e da visibilidade de uma Sala antes de entrar, quando "Suas salas"
 * não sabe — a mesma regra com que o servidor a traz de volta: o slug sem o sufixo privado,
 * com espaços no lugar dos hífens. Uma Sala pública cujo nome termine em seis letras
 * hexadecimais seria lida como privada — raro, e o pior que acontece é ela voltar privada.
 */
export function palpiteDoSlug(slug: string): { nome: string; privada: boolean } {
  const privada = SUFIXO_PRIVADO.test(slug)
  const base = (privada ? slug.replace(SUFIXO_PRIVADO, '') : slug).replace(/-+/g, ' ').trim()
  const nome = base === '' ? slug : base.charAt(0).toUpperCase() + base.slice(1)
  return { nome, privada }
}
