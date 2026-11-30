/**
 * A decoração da época. Ela é só CSS, pendurada no atributo `data-estacao` da raiz do documento:
 * nenhum componente sabe que ela existe, e fora da época o atributo nem aparece.
 *
 * O Natal vai de 30 de novembro a 6 de janeiro, o Dia de Reis, quando a árvore sai da sala.
 * `?estacao=natal` mostra a decoração fora da época e `?estacao=nenhuma` tira dentro dela.
 */
export type Estacao = 'natal'

export function estacaoDe(data: Date): Estacao | null {
  const mes = data.getMonth()
  const dia = data.getDate()
  if ((mes === 10 && dia >= 30) || mes === 11 || (mes === 0 && dia <= 6)) return 'natal'
  return null
}

export function marcarEstacao(raiz: HTMLElement = document.documentElement, agora = new Date(), busca = location.search) {
  const pedida = new URLSearchParams(busca).get('estacao')
  const estacao = pedida === 'natal' ? 'natal' : pedida === 'nenhuma' ? null : estacaoDe(agora)
  if (estacao) raiz.dataset.estacao = estacao
  else delete raiz.dataset.estacao
}
