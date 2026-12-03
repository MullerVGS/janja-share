import { Injectable } from '@nestjs/common'
import { randomBytes } from 'node:crypto'

/**
 * Quanto uma prévia vale depois de chegar. Quem compartilha manda uma a cada 30 s; três envios
 * perdidos e a Tela já não é aquela — a prévia some em vez de mostrar o passado.
 */
export const VALIDADE_DA_PREVIA_MS = 90_000

interface Previa {
  id: string
  jpeg: Buffer
  nomeNoSfu: string
  identidade: string
  em: number
}

/**
 * As prévias das Telas das Salas públicas (ADR 0026): uma foto por Pessoa no ar, em memória do
 * processo, como o freio — o app continua sem banco, e reiniciar só apaga fotos que voltam em
 * 30 s. Cada foto ganha um `id` novo e sorteado: é ele que o saguão pede, e por isso a resposta
 * pode ficar em cache sem nunca mostrar uma foto velha com cara de nova.
 */
@Injectable()
export class PreviasDasTelas {
  private readonly porId = new Map<string, Previa>()
  private readonly porPessoa = new Map<string, string>()

  constructor(private readonly relogio: () => number = Date.now) {}

  guardar(nomeNoSfu: string, identidade: string, jpeg: Buffer): string {
    this.varrer()
    const chave = chaveDaPessoa(nomeNoSfu, identidade)
    const anterior = this.porPessoa.get(chave)
    if (anterior) this.porId.delete(anterior)
    const id = randomBytes(9).toString('base64url')
    this.porId.set(id, { id, jpeg, nomeNoSfu, identidade, em: this.relogio() })
    this.porPessoa.set(chave, id)
    return id
  }

  /** O `id` da prévia viva desta Pessoa, se houver. */
  idDe(nomeNoSfu: string, identidade: string): string | null {
    const id = this.porPessoa.get(chaveDaPessoa(nomeNoSfu, identidade))
    return id && this.viva(this.porId.get(id)) ? id : null
  }

  foto(id: string): Buffer | null {
    const previa = this.porId.get(id)
    return previa && this.viva(previa) ? previa.jpeg : null
  }

  /** A Sala virou privada: nenhuma foto dela continua servida. */
  esquecerSala(nomeNoSfu: string): void {
    for (const previa of [...this.porId.values()]) {
      if (previa.nomeNoSfu === nomeNoSfu) this.esquecer(previa)
    }
  }

  private viva(previa: Previa | undefined): previa is Previa {
    return previa !== undefined && this.relogio() - previa.em < VALIDADE_DA_PREVIA_MS
  }

  /** Sem cron: cada envio leva embora as fotos vencidas, e a memória não cresce com Salas mortas. */
  private varrer(): void {
    for (const previa of [...this.porId.values()]) {
      if (!this.viva(previa)) this.esquecer(previa)
    }
  }

  private esquecer(previa: Previa): void {
    this.porId.delete(previa.id)
    const chave = chaveDaPessoa(previa.nomeNoSfu, previa.identidade)
    if (this.porPessoa.get(chave) === previa.id) this.porPessoa.delete(chave)
  }
}

function chaveDaPessoa(nomeNoSfu: string, identidade: string): string {
  return `${nomeNoSfu}\u0000${identidade}`
}
