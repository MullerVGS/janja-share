import { Injectable } from '@nestjs/common'
import { Espere, NaoEDono, PessoaNaoEsta, SalaNaoExiste } from '../../../shared/erros'
import { Freio } from '../../../shared/freio'
import { LivekitRoomProvider } from '../../../shared/livekit/livekit-room.provider'
import { conferirPresenca } from '../../presenca'

const LIMITE_POR_MINUTO = 20
const JANELA_MINUTO_MS = 60_000

export interface RemoverDaSalaComando {
  slug: string
  /** O JWT do LiveKit de quem pede: prova a presença e, pelo atributo, que é o dono. */
  token: string | null
  identidade: unknown
  ip: string
}

/**
 * O dono tira alguém da Sala (ADR 0026). Remover não é banir: o token de quem saiu continua
 * valendo, e o link o traz de volta. O que segura a pessoa fora é o app dela parar de religar
 * quando o SFU diz `PARTICIPANT_REMOVED`.
 */
@Injectable()
export class RemoverDaSalaUseCase {
  constructor(
    private readonly room: LivekitRoomProvider,
    private readonly freio: Freio,
  ) {}

  async execute({ slug, token, identidade, ip }: RemoverDaSalaComando): Promise<void> {
    if (!this.freio.permite(`remover:${ip}`, LIMITE_POR_MINUTO, JANELA_MINUTO_MS)) {
      throw new Espere()
    }

    const sala = (await this.room.listarSalasSemCache()).find((s) => s.slug === slug)
    if (!sala) throw new SalaNaoExiste()
    const quem = await conferirPresenca(this.room, sala, token)
    if (!quem.dono) throw new NaoEDono()

    if (typeof identidade !== 'string' || identidade === quem.identidade) throw new PessoaNaoEsta()
    if (!quem.presentes.some((p) => p.identidade === identidade)) throw new PessoaNaoEsta()

    await this.room.removerPessoa(sala.nomeNoSfu, identidade)
  }
}
