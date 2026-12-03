import { Injectable } from '@nestjs/common'
import { Espere, SalaExiste, SalaNaoExiste } from '../../../shared/erros'
import { Freio } from '../../../shared/freio'
import { LivekitRoomProvider, SalaNoSfu } from '../../../shared/livekit/livekit-room.provider'
import { slugDaSala, slugDaSalaPrivada, sufixoDoSlugPrivado, validarNomeDaSala } from '../../../shared/slug'
import { conferirPresenca } from '../../presenca'
import { PreviasDasTelas } from '../../previas'

const LIMITE_POR_MINUTO = 10
const JANELA_MINUTO_MS = 60_000
/** Quantos slugs antigos a encarnação lembra. Trocar de nome mais que isso numa semana é raro. */
const SLUGS_LEMBRADOS = 5

export interface AjustarSalaComando {
  slug: string
  /** O JWT do LiveKit de quem pede: é a prova de que a pessoa está nesta encarnação. */
  token: string | null
  nome: unknown
  privada: unknown
  ip: string
}

/** O que a Sala passa a ser — o mesmo que quem está dentro recebe pelo metadata. */
export interface SalaAjustada {
  slug: string
  nomeDaSala: string
  privada: boolean
  fixa: boolean
}

/**
 * Muda nome e visibilidade de uma Sala viva, sem recriá-la (ADR 0013). Qualquer Pessoa presente
 * pode — o dono só remove (ADR 0026) — e presente quer dizer as duas coisas: um token desta
 * encarnação e a identidade dele dentro da Sala agora.
 *
 * O slug segue o nome e a visibilidade: pública usa o slug do nome; privada que continua
 * privada guarda o sufixo sorteado, para o segredo do link não mudar junto com o nome; pública
 * que vira privada ganha sufixo novo. Quando o slug muda, o slug antigo vai para `anteriores`,
 * e o link antigo ainda chega aqui — menos o nome público antigo de uma Sala agora privada (ver
 * `EntrarNaSalaUseCase`, ADR 0024).
 */
@Injectable()
export class AjustarSalaUseCase {
  constructor(
    private readonly room: LivekitRoomProvider,
    private readonly freio: Freio,
    private readonly previas: PreviasDasTelas,
  ) {}

  async execute({ slug, token, nome: nomeBruto, privada: privadaBruta, ip }: AjustarSalaComando): Promise<SalaAjustada> {
    if (!this.freio.permite(`ajustar-sala:${ip}`, LIMITE_POR_MINUTO, JANELA_MINUTO_MS)) {
      throw new Espere()
    }

    const salas = await this.room.listarSalasSemCache()
    const sala = salas.find((s) => s.slug === slug)
    if (!sala) throw new SalaNaoExiste()
    await conferirPresenca(this.room, sala, token)

    const nome = nomeBruto === undefined ? sala.nome : validarNomeDaSala(nomeBruto)
    // O DTO garante booleano quando vem; ausente mantém a visibilidade de agora.
    const privada = typeof privadaBruta === 'boolean' ? privadaBruta : sala.privada === true
    const fixa = sala.fixa === true

    const novoSlug = slugAjustado(sala, nome, privada)
    if (novoSlug !== sala.slug && salas.some((s) => s.slug === novoSlug && s.nomeNoSfu !== sala.nomeNoSfu)) {
      throw new SalaExiste()
    }

    const anteriores = (novoSlug === sala.slug ? (sala.anteriores ?? []) : [sala.slug, ...(sala.anteriores ?? [])])
      .filter((antigo) => antigo !== novoSlug)
      .slice(0, SLUGS_LEMBRADOS)
    await this.room.ajustarSala(sala.nomeNoSfu, {
      slug: novoSlug,
      nome,
      privada,
      fixa,
      ...(anteriores.length > 0 ? { anteriores } : {}),
      ...(sala.dono ? { dono: sala.dono } : {}),
    })
    // A privada não aparece no saguão, e a prévia de quando ela era pública não fica para trás.
    if (privada) this.previas.esquecerSala(sala.nomeNoSfu)
    return { slug: novoSlug, nomeDaSala: nome, privada, fixa }
  }
}

function slugAjustado(sala: SalaNoSfu, nome: string, privada: boolean): string {
  if (!privada) return slugDaSala(nome)
  const sufixo = sala.privada === true ? sufixoDoSlugPrivado(sala.slug) : null
  return sufixo ? slugDaSalaPrivada(nome, sufixo) : slugDaSalaPrivada(nome)
}
