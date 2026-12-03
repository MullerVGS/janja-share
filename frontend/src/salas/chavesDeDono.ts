/**
 * As chaves de dono deste navegador, por slug (ADR 0026). Quem cria uma Sala — ou a traz de
 * volta pelo link — recebe uma chave; mandá-la ao entrar é o que faz o dono continuar dono depois
 * do F5, da Sala adormecer ou de o SFU reiniciar.
 *
 * Mesmo esquema de "Suas salas": `localStorage`, objeto versionado, leitura tolerante e escrita
 * que nunca lança. Diferente dela, guarda também a efêmera: o dono dela precisa da chave enquanto
 * ela viver.
 */
export const CHAVE_DAS_CHAVES_DE_DONO = 'janja-share.chaves-de-dono'
const VERSAO = 1
/** Mais que isso é gente criando sala sem parar; a mais antiga sai. */
const LIMITE = 40
/** O mesmo mês de "Suas salas": depois disso a Sala já expirou há muito. */
const ESQUECER_DEPOIS_MS = 30 * 24 * 60 * 60 * 1000

interface ChaveGuardada {
  chave: string
  em: number
}

type Mapa = Record<string, ChaveGuardada>

function ler(agora: number): Mapa {
  let cru: unknown
  try {
    cru = JSON.parse(localStorage.getItem(CHAVE_DAS_CHAVES_DE_DONO) ?? 'null')
  } catch {
    return {}
  }
  if (cru === null || typeof cru !== 'object') return {}
  const { versao, chaves } = cru as { versao?: unknown; chaves?: unknown }
  if (versao !== VERSAO || chaves === null || typeof chaves !== 'object' || Array.isArray(chaves)) return {}
  const mapa: Mapa = {}
  for (const [slug, valor] of Object.entries(chaves as Record<string, unknown>)) {
    if (valor === null || typeof valor !== 'object') continue
    const { chave, em } = valor as Partial<ChaveGuardada>
    if (typeof chave === 'string' && chave !== '' && typeof em === 'number' && agora - em < ESQUECER_DEPOIS_MS) {
      mapa[slug] = { chave, em }
    }
  }
  return mapa
}

function gravar(mapa: Mapa): void {
  const recentes = Object.entries(mapa)
    .sort(([, a], [, b]) => b.em - a.em)
    .slice(0, LIMITE)
  try {
    localStorage.setItem(CHAVE_DAS_CHAVES_DE_DONO, JSON.stringify({ versao: VERSAO, chaves: Object.fromEntries(recentes) }))
  } catch {
    // Armazenamento bloqueado: o dono só deixa de ser dono no próximo F5.
  }
}

export function chaveDeDonoDe(slug: string, agora = Date.now()): string | undefined {
  return ler(agora)[slug]?.chave
}

export function guardarChaveDeDono(slug: string, chave: string, agora = Date.now()): void {
  gravar({ ...ler(agora), [slug]: { chave, em: agora } })
}

/** A Sala mudou de slug (nome ou visibilidade): a chave segue com ela. */
export function moverChaveDeDono(de: string, para: string, agora = Date.now()): void {
  const mapa = ler(agora)
  const guardada = mapa[de]
  if (!guardada || de === para) return
  const { [de]: _fora, ...resto } = mapa
  gravar({ ...resto, [para]: { chave: guardada.chave, em: agora } })
}
