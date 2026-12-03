import { Injectable } from '@nestjs/common'
import { Espere, SalaCheia, SalaNaoExiste } from '../../../shared/erros'
import { Freio } from '../../../shared/freio'
import { LivekitRoomProvider, SalaNoSfu } from '../../../shared/livekit/livekit-room.provider'
import { LivekitTokenProvider } from '../../../shared/livekit/livekit-token.provider'
import { salaPeloSlug, sufixoDoSlugPrivado } from '../../../shared/slug'
import { Credenciais, DonoDaEntrada, emitirCredenciais } from '../../credenciais'
import { chaveRecebida, ehDono, gerarChaveDeDono, hashDaChave, type ChaveDeDono } from '../../dono'
import { validarNome } from '../../nome'
import { conferirTeto } from '../../teto'
import { JANELA_MINUTO_MS as JANELA_DE_CRIAR_MS, LIMITE_DE_CRIACOES_POR_MINUTO } from '../criarSala/CriarSalaUseCase'

const LIMITE_POR_MINUTO = 30
const JANELA_MINUTO_MS = 60_000

export interface EntrarNaSalaComando {
  slug: string
  seuNome: unknown
  /** O nome que o navegador lembra da Sala. Só é lido se ela não estiver no SFU. */
  nomeDaSala?: unknown
  /** A chave de dono que este navegador guarda para o slug (ADR 0026). */
  chaveDeDono?: unknown
  ip: string
}

interface SalaDaEntrada {
  sala: SalaNoSfu
  dono: DonoDaEntrada
}

@Injectable()
export class EntrarNaSalaUseCase {
  /**
   * Recriações em voo, por slug. O grupo costuma chegar junto — dois links abertos no mesmo
   * segundo de uma Sala que expirou fariam duas encarnações do mesmo slug. Em memória do
   * processo, como o freio: um processo só (ver shared/freio.ts).
   */
  private readonly recriando = new Map<string, Promise<SalaNoSfu>>()
  /**
   * Encarnações sem dono sendo reivindicadas, por `nomeNoSfu`, com o hash que ficou. Duas
   * entradas na mesma Sala vazia fariam dois donos — e o segundo apagaria o primeiro.
   */
  private readonly reivindicando = new Map<string, Promise<string | null>>()

  constructor(
    private readonly room: LivekitRoomProvider,
    private readonly tokens: LivekitTokenProvider,
    private readonly freio: Freio,
  ) {}

  async execute({ slug, seuNome: seuNomeBruto, nomeDaSala, chaveDeDono, ip }: EntrarNaSalaComando): Promise<Credenciais> {
    if (!this.freio.permite(`entrar:${ip}`, LIMITE_POR_MINUTO, JANELA_MINUTO_MS)) {
      throw new Espere()
    }

    const seuNome = validarNome(seuNomeBruto)
    const chave = chaveRecebida(chaveDeDono)

    const lista = await this.room.listarSalas()
    const viva = lista.find((s) => s.slug === slug)
    const { sala, dono } = viva
      ? { sala: viva, dono: await this.donoDaViva(viva, chave) }
      : await this.trazerDeVolta(slug, nomeDaSala, ip, chave)

    if (sala.cheia) throw new SalaCheia()

    // `sala.slug`, não o do pedido: a Sala achada por um slug anterior já tem outro, e é ele que
    // o app põe na URL.
    return emitirCredenciais(
      this.tokens,
      { nomeNoSfu: sala.nomeNoSfu, slug: sala.slug, nome: sala.nome, privada: sala.privada === true, fixa: sala.fixa === true },
      seuNome,
      dono,
    )
  }

  /**
   * O dono de uma encarnação viva é quem tem a chave dela (ADR 0026). A encarnação sem dono —
   * nascida antes dele — ganha um quando alguém a acorda vazia: é o mesmo que trazê-la de volta.
   * Com gente dentro, ela segue sem dono até esvaziar.
   */
  private async donoDaViva(sala: SalaNoSfu, chave: string | null): Promise<DonoDaEntrada> {
    if (sala.dono) return { dono: ehDono(chave, sala.dono) }
    if (sala.pessoas.length > 0) return { dono: false }

    const emVoo = this.reivindicando.get(sala.nomeNoSfu)
    if (emVoo) return { dono: ehDono(chave, (await emVoo) ?? undefined) }

    const nova = chaveDeDonoPara(chave)
    const reivindicacao = this.reivindicar(sala, nova.hash)
    this.reivindicando.set(sala.nomeNoSfu, reivindicacao)
    try {
      const hash = await reivindicacao
      if (hash !== nova.hash) return { dono: ehDono(chave, hash ?? undefined) }
      return { dono: true, ...(chave ? {} : { chaveDeDono: nova.chave }) }
    } finally {
      this.reivindicando.delete(sala.nomeNoSfu)
    }
  }

  /** Grava o dono na encarnação, se ela ainda estiver vazia e sem dono. Devolve o hash que ficou. */
  private async reivindicar(sala: SalaNoSfu, hash: string): Promise<string | null> {
    const atual = (await this.room.listarSalasSemCache()).find((s) => s.nomeNoSfu === sala.nomeNoSfu)
    if (!atual) return null
    if (atual.dono) return atual.dono
    if (atual.pessoas.length > 0) return null
    await this.room.ajustarSala(atual.nomeNoSfu, {
      slug: atual.slug,
      nome: atual.nome,
      privada: atual.privada === true,
      fixa: atual.fixa === true,
      ...(atual.anteriores && atual.anteriores.length > 0 ? { anteriores: atual.anteriores } : {}),
      dono: hash,
    })
    return hash
  }

  /**
   * A Sala não está no SFU com este slug, e o link basta para trazê-la de volta (ADR 0024): como
   * Sala fixa, numa encarnação nova, com nonce novo — um token da encarnação antiga continua sem
   * entrar (ADR 0002). Nome e visibilidade saem do próprio slug (`salaPeloSlug`). Quem a trouxe
   * de volta é o dono da encarnação nova (ADR 0026); quem chegou junto, não.
   */
  private async trazerDeVolta(slug: string, nomeSugerido: unknown, ip: string, chave: string | null): Promise<SalaDaEntrada> {
    const sala = salaPeloSlug(slug, nomeSugerido)
    if (!sala) throw new SalaNaoExiste()

    // O link é de antes de alguém mudar o nome da Sala: ela está viva com outro slug. Seguir
    // para lá — e não recriar a antiga — é o que mantém o grupo junto. Só o nome público antigo
    // de uma Sala que virou privada não segue: quem sabia esse nome não tinha a chave dela.
    const renomeada = (await this.room.listarSalasSemCache()).find((s) => s.anteriores?.includes(slug))
    if (renomeada && (renomeada.privada !== true || sufixoDoSlugPrivado(slug) !== null)) {
      return { sala: renomeada, dono: await this.donoDaViva(renomeada, chave) }
    }

    const emVoo = this.recriando.get(slug)
    if (emVoo) {
      const sala = await emVoo
      return { sala, dono: { dono: ehDono(chave, sala.dono) } }
    }

    if (!this.freio.permite(`criar-sala:${ip}`, LIMITE_DE_CRIACOES_POR_MINUTO, JANELA_DE_CRIAR_MS)) {
      throw new Espere()
    }

    const nova = chaveDeDonoPara(chave)
    const recriacao = this.recriar(slug, sala.nome, sala.privada, nova.hash)
    this.recriando.set(slug, recriacao)
    try {
      const recriada = await recriacao
      if (recriada.dono !== nova.hash) return { sala: recriada, dono: await this.donoDaViva(recriada, chave) }
      return { sala: recriada, dono: { dono: true, ...(chave ? {} : { chaveDeDono: nova.chave }) } }
    } finally {
      this.recriando.delete(slug)
    }
  }

  private async recriar(slug: string, nome: string, privada: boolean, dono: string): Promise<SalaNoSfu> {
    // Sem cache, como em criar: o teto e a unicidade não podem ler uma lista de 2 s atrás.
    const salasAtuais = await this.room.listarSalasSemCache()
    const viva = salasAtuais.find((s) => s.slug === slug)
    if (viva) return viva

    conferirTeto(salasAtuais, true)
    const nomeNoSfu = await this.room.criarSala({ slug, nomeDaSala: nome, privada, fixa: true, dono })
    return { slug, nomeNoSfu, nome, privada, fixa: true, dono, pessoas: [], telasNoAr: 0, cheia: false }
  }
}

/** A chave que o navegador já tem continua valendo; sem ela, nasce uma. */
function chaveDeDonoPara(chave: string | null): ChaveDeDono {
  return chave ? { chave, hash: hashDaChave(chave) } : gerarChaveDeDono()
}
