import { chaveDeDonoDe, guardarChaveDeDono, moverChaveDeDono } from '../salas/chavesDeDono'
import { enviarJson, pedir } from './cliente'

/** `nome` (da sala) e `seuNome` (da pessoa): 1 a 40 caracteres, pelo contrato. */
export const LIMITE_DO_NOME = 40

/** Resposta de `POST /api/salas` e `POST /api/salas/:slug/entrar`: tudo que a sala precisa para conectar. */
export interface Credenciais {
  token: string
  urlSfu: string
  slug: string
  nomeDaSala: string
  identidade: string
  nome: string
  /**
   * Os dois abaixo chegam desde a Sala fixa (ADR 0013). Opcionais porque uma sessão guardada
   * antes dela não os tem — e ausência é a Sala pública e efêmera de antes.
   */
  privada?: boolean
  /** Fixa adormece quando todos saem; a efêmera some. As duas voltam pelo link (ADR 0024). */
  fixa?: boolean
  /** Esta Pessoa é a dona da encarnação e pode remover quem está dentro (ADR 0026). */
  dono?: boolean
  /** A chave do dono, quando nasceu nesta resposta. Esta camada a guarda; a tela não precisa. */
  chaveDeDono?: string
}

/** Resposta de `PATCH /api/salas/:slug`: o que a Sala passou a ser. */
export interface SalaAjustada {
  slug: string
  nomeDaSala: string
  privada: boolean
  fixa: boolean
}

/** Quem está numa Sala da lista: o nome, a Tela no ar e o microfone aberto. */
export interface PresenteNaLista {
  nome: string
  aoVivo: boolean
  microfoneAberto: boolean
  /** O `id` da foto da Tela no ar (`GET /api/previas/:id`), quando a Sala é pública e há uma recente (ADR 0026). */
  previa?: string
}

/** Item de `GET /api/salas`. Sala vazia em carência aparece aqui — é o que explica o nome ocupado. */
export interface SalaNaLista {
  slug: string
  nome: string
  pessoas: string[]
  /** Ausente num servidor anterior à coluna de salas: aí cada nome de `pessoas` vale sem Tela nem microfone. */
  presentes?: PresenteNaLista[]
  telasNoAr: number
  cheia: boolean
}

export function listarSalas(): Promise<SalaNaLista[]> {
  return pedir<SalaNaLista[]>('/api/salas')
}

export async function sugerirNomeDeSala(nomeAtual?: string): Promise<string> {
  const busca = nomeAtual ? `?nomeAtual=${encodeURIComponent(nomeAtual)}` : ''
  const sugestao = await pedir<{ nome: string }>(`/api/salas/nome-sugerido${busca}`)
  return sugestao.nome
}

// `nome` continua opcional no contrato porque a ação de compartilhar em um clique pede para o
// backend gerar um. O diálogo, por sua vez, mostra uma sugestão e a envia explicitamente.
// `fixa` ausente é fixa — o padrão; só `false` pede a Sala efêmera.
export function criarSala({
  nome,
  privada,
  fixa,
  seuNome,
}: {
  nome?: string
  privada?: boolean
  fixa?: boolean
  seuNome: string
}): Promise<Credenciais> {
  return enviarJson<Credenciais>('/api/salas', 'POST', { nome, privada, fixa, seuNome }).then(lembrarDono)
}

/** A chave que chegou fica neste navegador, sob o slug com que a Sala respondeu. */
function lembrarDono(credenciais: Credenciais): Credenciais {
  if (credenciais.chaveDeDono) guardarChaveDeDono(credenciais.slug, credenciais.chaveDeDono)
  return credenciais
}

/**
 * Entrar pelo slug. Se a Sala não estiver no ar, o servidor a traz de volta (ADR 0024), e
 * `nomeDaSala` — o nome que este navegador lembra — é o nome com que ela volta. A chave de dono
 * guardada para o slug vai junto (ADR 0026).
 */
export async function entrarNaSala(
  slug: string,
  { seuNome, nomeDaSala }: { seuNome: string; nomeDaSala?: string },
): Promise<Credenciais> {
  const chaveDeDono = chaveDeDonoDe(slug)
  const credenciais = await enviarJson<Credenciais>(`/api/salas/${encodeURIComponent(slug)}/entrar`, 'POST', {
    seuNome,
    nomeDaSala,
    chaveDeDono,
  })
  // Achada por um slug de antes da troca de nome: a chave passa a morar no slug de agora.
  if (chaveDeDono && credenciais.slug !== slug) moverChaveDeDono(slug, credenciais.slug)
  return lembrarDono(credenciais)
}

/** Nome e visibilidade, por quem está na Sala: o token do LiveKit é a prova de presença. */
export function ajustarSala(
  slug: string,
  ajuste: { nome?: string; privada?: boolean },
  token: string,
): Promise<SalaAjustada> {
  return enviarJson<SalaAjustada>(`/api/salas/${encodeURIComponent(slug)}`, 'PATCH', ajuste, {
    authorization: `Bearer ${token}`,
  })
}

/** O dono tira alguém da Sala (ADR 0026). O token prova a presença e o direito. */
export function removerDaSala(slug: string, identidade: string, token: string): Promise<void> {
  return enviarJson<void>(`/api/salas/${encodeURIComponent(slug)}/remover`, 'POST', { identidade }, {
    authorization: `Bearer ${token}`,
  })
}

/** A foto da própria Tela no ar, em JPEG base64, para o saguão de uma Sala pública (ADR 0026). */
export function enviarPrevia(slug: string, imagem: string, token: string): Promise<void> {
  return enviarJson<void>(`/api/salas/${encodeURIComponent(slug)}/previa`, 'PUT', { imagem }, {
    authorization: `Bearer ${token}`,
  })
}

/** Os presentes de uma Sala da lista, mesmo vindos de um servidor que ainda só mandava os nomes. */
export function presentesDa(sala: SalaNaLista): PresenteNaLista[] {
  return sala.presentes ?? sala.pessoas.map((nome) => ({ nome, aoVivo: false, microfoneAberto: false }))
}
