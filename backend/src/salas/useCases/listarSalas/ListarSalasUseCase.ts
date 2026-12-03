import { Injectable } from '@nestjs/common'
import { estaAdormecida, LivekitRoomProvider } from '../../../shared/livekit/livekit-room.provider'
import { PreviasDasTelas } from '../../previas'

/** Quem está numa Sala da lista. A identidade fica no servidor; a prévia vai pelo `id` dela. */
export interface PresenteNaLista {
  nome: string
  aoVivo: boolean
  microfoneAberto: boolean
  /** O `id` da foto da Tela no ar (`GET /api/previas/:id`), quando há uma recente (ADR 0026). */
  previa?: string
}

export interface SalaNaLista {
  slug: string
  nome: string
  pessoas: string[]
  /** Quem está dentro, com Tela no ar e microfone — o que a coluna de salas desenha. */
  presentes: PresenteNaLista[]
  telasNoAr: number
  cheia: boolean
}

@Injectable()
export class ListarSalasUseCase {
  constructor(
    private readonly room: LivekitRoomProvider,
    private readonly previas: PreviasDasTelas,
  ) {}

  /**
   * O SFU é a verdade de quais salas existem, quem está dentro e quem publica tela. O saguão
   * mostra as públicas acordadas: a Sala adormecida é de um grupo que vai voltar pelo link, e
   * não um convite a quem passa (ADR 0013).
   * `listarSalas()` já lança SfuIndisponivel (503) se o SFU não responder — devolver lista
   * vazia mentiria "não há salas" (contrato), então não há try/catch aqui.
   */
  async execute(): Promise<SalaNaLista[]> {
    const salasNoSfu = await this.room.listarSalas()

    return salasNoSfu
      .filter((sala) => sala.privada !== true && !estaAdormecida(sala))
      .map((sala) => ({
        slug: sala.slug,
        nome: sala.nome,
        pessoas: sala.pessoas,
        presentes: (sala.presentes ?? sala.pessoas.map((nome) => ({ nome, aoVivo: false, microfoneAberto: false }))).map(
          ({ identidade, nome, aoVivo, microfoneAberto }) => {
            const previa = aoVivo && identidade ? this.previas.idDe(sala.nomeNoSfu, identidade) : null
            return { nome, aoVivo, microfoneAberto, ...(previa ? { previa } : {}) }
          },
        ),
        telasNoAr: sala.telasNoAr,
        cheia: sala.cheia,
      }))
  }
}
