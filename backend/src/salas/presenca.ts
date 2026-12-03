import { TokenVerifier } from 'livekit-server-sdk'
import { env } from '../shared/env'
import { ForaDaSala } from '../shared/erros'
import type { LivekitRoomProvider, ParticipanteSala, SalaNoSfu } from '../shared/livekit/livekit-room.provider'

/** Quem pede, segundo o próprio token do LiveKit da encarnação. */
export interface QuemPede {
  identidade: string
  /** O token saiu com o atributo de dono desta encarnação (ADR 0026). */
  dono: boolean
  /** Quem está na Sala agora, lido do SFU para conferir a presença. */
  presentes: ParticipanteSala[]
}

/**
 * Presente quer dizer as duas coisas: um token desta encarnação (assinado por nós, então o
 * atributo de dono dentro dele vale) e a identidade dele dentro da Sala agora. Qualquer falta é
 * `fora_da_sala`, sem dizer qual.
 */
export async function conferirPresenca(room: LivekitRoomProvider, sala: SalaNoSfu, token: string | null): Promise<QuemPede> {
  if (!token) throw new ForaDaSala()
  const { livekitApiKey, livekitApiSecret } = env()
  let identidade: string | undefined
  let encarnacao: string | undefined
  let dono = false
  try {
    const claims = await new TokenVerifier(livekitApiKey, livekitApiSecret).verify(token)
    identidade = claims.sub
    encarnacao = claims.video?.room
    dono = claims.attributes?.dono === '1'
  } catch {
    throw new ForaDaSala()
  }
  if (!identidade || encarnacao !== sala.nomeNoSfu) throw new ForaDaSala()

  const presentes = await room.participantes(sala.nomeNoSfu)
  if (!presentes.some((p) => p.identidade === identidade)) throw new ForaDaSala()
  return { identidade, dono, presentes }
}

/** O `Bearer` do cabeçalho, ou nada. */
export function tokenDoCabecalho(autorizacao: string | undefined): string | null {
  return autorizacao?.startsWith('Bearer ') ? autorizacao.slice('Bearer '.length).trim() : null
}
