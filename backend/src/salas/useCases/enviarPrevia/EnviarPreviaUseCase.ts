import { Injectable } from '@nestjs/common'
import { Espere, PreviaInvalida, SalaNaoExiste, SemPrevia } from '../../../shared/erros'
import { Freio } from '../../../shared/freio'
import { LivekitRoomProvider } from '../../../shared/livekit/livekit-room.provider'
import { conferirPresenca } from '../../presenca'
import { PreviasDasTelas } from '../../previas'

/** Uma a cada 30 s, mais a da troca de Tela: 6 por minuto sobra. */
const LIMITE_POR_MINUTO = 6
const JANELA_MINUTO_MS = 60_000
/** Uma foto de 480 px em JPEG fica perto de 30 KB; o teto deixa folga sem virar depósito. */
export const TAMANHO_MAXIMO_DA_PREVIA = 64 * 1024

export interface EnviarPreviaComando {
  slug: string
  token: string | null
  /** O JPEG em base64, sem o prefixo `data:`. */
  imagem: unknown
  ip: string
}

/**
 * Quem está no ar numa Sala pública manda uma foto da própria Tela, e o saguão a mostra
 * (ADR 0026). Sala privada não tem prévia: ela nem aparece no saguão.
 */
@Injectable()
export class EnviarPreviaUseCase {
  constructor(
    private readonly room: LivekitRoomProvider,
    private readonly freio: Freio,
    private readonly previas: PreviasDasTelas,
  ) {}

  async execute({ slug, token, imagem, ip }: EnviarPreviaComando): Promise<void> {
    if (!this.freio.permite(`previa:${ip}`, LIMITE_POR_MINUTO, JANELA_MINUTO_MS)) {
      throw new Espere()
    }

    const jpeg = jpegDe(imagem)
    const sala = (await this.room.listarSalas()).find((s) => s.slug === slug)
    if (!sala) throw new SalaNaoExiste()
    const quem = await conferirPresenca(this.room, sala, token)
    if (sala.privada === true) throw new SemPrevia()
    if (!quem.presentes.some((p) => p.identidade === quem.identidade && p.publicandoTela)) throw new SemPrevia()

    this.previas.guardar(sala.nomeNoSfu, quem.identidade, jpeg)
  }
}

function jpegDe(imagem: unknown): Buffer {
  if (typeof imagem !== 'string' || imagem === '') throw new PreviaInvalida()
  const jpeg = Buffer.from(imagem, 'base64')
  // FF D8 FF abre todo JPEG; o resto o navegador decide ao desenhar.
  if (jpeg.length < 4 || jpeg.length > TAMANHO_MAXIMO_DA_PREVIA) throw new PreviaInvalida()
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8 || jpeg[2] !== 0xff) throw new PreviaInvalida()
  return jpeg
}
