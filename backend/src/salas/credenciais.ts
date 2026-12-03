import { env } from '../shared/env'
import { LivekitTokenProvider } from '../shared/livekit/livekit-token.provider'
import { gerarIdentidade } from './identidade'

/** Devolvido por criar sala e por entrar — o front lê `slug` para conectar, `nomeDaSala` para mostrar. */
export interface Credenciais {
  token: string
  urlSfu: string
  slug: string
  nomeDaSala: string
  identidade: string
  nome: string
  privada: boolean
  /** Sala fixa adormece quando todos saem; a efêmera some em 120 s. */
  fixa: boolean
  /** Esta Pessoa é a dona da encarnação e pode remover quem está dentro (ADR 0026). */
  dono: boolean
  /**
   * A chave do dono, só quando nasceu agora — na criação ou quando esta entrada trouxe a Sala de
   * volta. O navegador a guarda e a manda nas próximas entradas.
   */
  chaveDeDono?: string
}

export interface SalaParaEntrar {
  nomeNoSfu: string
  slug: string
  nome: string
  privada: boolean
  fixa: boolean
}

export interface DonoDaEntrada {
  dono: boolean
  chaveDeDono?: string
}

/** Uma Pessoa nova na encarnação: identidade sorteada e token no nome com nonce. */
export async function emitirCredenciais(
  tokens: LivekitTokenProvider,
  sala: SalaParaEntrar,
  seuNome: string,
  { dono, chaveDeDono }: DonoDaEntrada = { dono: false },
): Promise<Credenciais> {
  const identidade = gerarIdentidade(seuNome)
  // nomeNoSfu carrega o nonce — é ele, não o slug, que vai no grant do token.
  const token = await tokens.emitir(sala.nomeNoSfu, identidade, seuNome, dono)
  const { livekitUrl } = env()
  return {
    token,
    urlSfu: livekitUrl,
    slug: sala.slug,
    nomeDaSala: sala.nome,
    identidade,
    nome: seuNome,
    privada: sala.privada,
    fixa: sala.fixa,
    dono,
    ...(chaveDeDono ? { chaveDeDono } : {}),
  }
}
