/**
 * O "Ao vivo" de outra Sala, clicado na coluna: entrar nela já assistindo aquela Tela.
 *
 * O pedido vive na memória da aba, e não na URL: o link da Sala é só o slug (ADR 0024), e o
 * caminho até a Sala reescreve a barra (`useLinkDaSala`, a máscara da privada). De fora, a lista
 * só diz o nome de quem está ao vivo — a identidade não sai do servidor —, então a Sala casa
 * pelo nome quando a Tela chega. O pedido vence em um minuto: quem demora a entrar, ou a Tela
 * que saiu do ar no caminho, não deixa um foco atrasado para depois.
 */

export const VALIDADE_DO_PEDIDO_MS = 60_000

interface Pedido {
  slug: string
  nome: string
  em: number
}

let pedido: Pedido | null = null

export function pedirParaAssistir(slug: string, nome: string, agora = Date.now()): void {
  pedido = { slug, nome, em: agora }
}

/** O nome de quem assistir ao chegar nesta Sala; `null` sem pedido para ela, ou vencido. */
export function pedidoParaAssistir(slug: string, agora = Date.now()): string | null {
  if (!pedido || pedido.slug !== slug) return null
  if (agora - pedido.em > VALIDADE_DO_PEDIDO_MS) {
    pedido = null
    return null
  }
  return pedido.nome
}

export function esquecerPedidoParaAssistir(): void {
  pedido = null
}
