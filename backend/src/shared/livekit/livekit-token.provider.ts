import { Injectable } from '@nestjs/common'
import { AccessToken, TrackSource } from 'livekit-server-sdk'
import { env } from '../env'

const TTL_TOKEN = '8h'

/** Voz, tela, o som da tela e a câmera, que só abre quando a Pessoa pede (ADR 0023). */
const FONTES_PUBLICAVEIS = [
  TrackSource.MICROPHONE,
  TrackSource.SCREEN_SHARE,
  TrackSource.SCREEN_SHARE_AUDIO,
  TrackSource.CAMERA,
]

@Injectable()
export class LivekitTokenProvider {
  /**
   * Grant no nome interno da sala, nunca no slug público, com mídia, dados e TTL de 8h. As fontes
   * publicáveis são listadas uma a uma: fonte nova é decisão, não default do SFU.
   */
  async emitir(nomeNoSfu: string, identidade: string, nome: string): Promise<string> {
    const { livekitApiKey, livekitApiSecret } = env()
    const at = new AccessToken(livekitApiKey, livekitApiSecret, { identity: identidade, name: nome, ttl: TTL_TOKEN })
    at.addGrant({
      roomJoin: true,
      room: nomeNoSfu,
      canPublish: true,
      canPublishSources: FONTES_PUBLICAVEIS,
      canSubscribe: true,
      canPublishData: true,
    })
    return at.toJwt()
  }
}
