import type { AmostraDoEspectador } from './amostra'

/**
 * A qualidade do produto: o que cada Pessoa viu de cada Tela, resumido por minuto e mandado ao
 * servidor numa linha anônima (ADR 0028). É o mesmo resumo pelo SFU e pela conexão direta, para
 * comparar os dois caminhos com a mesma régua.
 *
 * Só entra o segundo em que a Tela estava sendo vista: aba à vista e Tela chegando (a pausada no
 * SFU porque está fora de vista não conta; a que chega direto, sim). A primeira leitura de cada
 * caminho não tem taxa e fica de fora.
 */

export type Caminho = 'sfu' | 'direta'

export interface ContextoDaAmostra {
  caminho: Caminho
  /** Pessoas na Sala, contando quem assiste. */
  pessoas: number
  /** Telas no ar na Sala. */
  telas: number
  /** A aba está à vista. */
  visivel: boolean
}

export interface ResumoDaQualidade {
  sessao: string
  caminho: Caminho
  /** Segundos vistos que entraram no resumo. */
  segundos: number
  pessoas: number
  telas: number
  fpsP50: number | null
  /** O pior momento: o fps que só 5% dos segundos ficaram abaixo. */
  fpsP5: number | null
  /** Espera média no buffer de recepção, em ms. */
  bufferP50: number | null
  bufferP95: number | null
  /** Travadas no minuto, como o navegador as conta (`freezeCount`), e quanto tempo somaram. */
  travadas: number
  travadasMs: number
  /** Pacotes perdidos no minuto, em %. */
  perdaPct: number | null
  kbpsP50: number | null
  alturaP50: number | null
  rttP50: number | null
  codec: string | null
  decoderHardware: boolean | null
  protocolo: string | null
  navegador: string
  movel: boolean
}

export const JANELA_DO_RESUMO_MS = 60_000
/** Menos que isto de segundos vistos não diz nada sobre o minuto. */
export const SEGUNDOS_MINIMOS = 5

interface Janela {
  inicioMs: number
  caminho: Caminho
  pessoas: number
  telas: number
  fps: number[]
  buffer: number[]
  kbps: number[]
  altura: number[]
  rtt: number[]
  perdas: number[]
  travadas: number
  travadasMs: number
  codec: string | null
  decoderHardware: boolean | null
  protocolo: string | null
}

/** O percentil `p` (0–1) de uma lista; `null` se vazia. */
export function percentil(valores: readonly number[], p: number): number | null {
  if (valores.length === 0) return null
  const ordenados = [...valores].sort((a, b) => a - b)
  const indice = Math.min(ordenados.length - 1, Math.max(0, Math.ceil(p * ordenados.length) - 1))
  return ordenados[indice] ?? null
}

const arredondar = (valor: number | null, casas = 0) =>
  valor === null ? null : Math.round(valor * 10 ** casas) / 10 ** casas

export function navegadorDe(agente: string): string {
  if (/Edg\//.test(agente)) return 'edge'
  if (/OPR\//.test(agente)) return 'opera'
  if (/Firefox\//.test(agente)) return 'firefox'
  if (/Chrome\//.test(agente)) return 'chrome'
  if (/Safari\//.test(agente)) return 'safari'
  return 'outro'
}

export function ehMovel(agente: string): boolean {
  return /Mobi|Android|iPhone|iPad/.test(agente)
}

export class AgregadorDeQualidade {
  private readonly janelas = new Map<string, Janela>()
  /** O último contador acumulado de travadas por Tela e caminho, para tirar a diferença. */
  private readonly travadasAntes = new Map<string, { quantidade: number; duracaoMs: number }>()

  constructor(
    private readonly sessao: string,
    private readonly navegador: string,
    private readonly movel: boolean,
  ) {}

  anotar(identidade: string, amostra: AmostraDoEspectador, contexto: ContextoDaAmostra, agoraMs: number): void {
    const chave = `${identidade}:${contexto.caminho}`
    // Os contadores de travada são acumulados: a diferença vale mesmo no segundo que não entra.
    const antes = this.travadasAntes.get(chave)
    const { quantidade, duracaoMs } = amostra.freezes
    const zerou = !antes || quantidade < antes.quantidade
    const novas = zerou ? 0 : quantidade - antes.quantidade
    const novasMs = zerou ? 0 : Math.max(0, duracaoMs - antes.duracaoMs)
    this.travadasAntes.set(chave, { quantidade, duracaoMs })

    const vendo = contexto.visivel && (!amostra.emPausa || amostra.direta === true)
    if (!vendo || amostra.kbps === null) return

    let janela = this.janelas.get(chave)
    if (!janela) {
      janela = {
        inicioMs: agoraMs,
        caminho: contexto.caminho,
        pessoas: contexto.pessoas,
        telas: contexto.telas,
        fps: [],
        buffer: [],
        kbps: [],
        altura: [],
        rtt: [],
        perdas: [],
        travadas: 0,
        travadasMs: 0,
        codec: null,
        decoderHardware: null,
        protocolo: null,
      }
      this.janelas.set(chave, janela)
    }
    janela.pessoas = Math.max(janela.pessoas, contexto.pessoas)
    janela.telas = Math.max(janela.telas, contexto.telas)
    janela.kbps.push(amostra.kbps)
    if (amostra.fpsDecodificado !== null) janela.fps.push(amostra.fpsDecodificado)
    if (amostra.atrasoDoBufferMs !== null) janela.buffer.push(amostra.atrasoDoBufferMs)
    if (amostra.altura !== null) janela.altura.push(amostra.altura)
    if (amostra.rtt !== null) janela.rtt.push(amostra.rtt)
    if (amostra.perda !== null) janela.perdas.push(amostra.perda)
    janela.travadas += novas
    janela.travadasMs += novasMs
    janela.codec = amostra.codec ?? janela.codec
    janela.decoderHardware = amostra.decoderEmHardware ?? janela.decoderHardware
    janela.protocolo = amostra.protocolo ?? janela.protocolo
  }

  /** Os resumos das janelas que fecharam (ou de todas, com `tudo`), e esquece o que saiu. */
  fechar(agoraMs: number, tudo = false): ResumoDaQualidade[] {
    const resumos: ResumoDaQualidade[] = []
    for (const [chave, janela] of this.janelas) {
      if (!tudo && agoraMs - janela.inicioMs < JANELA_DO_RESUMO_MS) continue
      this.janelas.delete(chave)
      if (janela.kbps.length < SEGUNDOS_MINIMOS) continue
      const perdaMedia =
        janela.perdas.length === 0
          ? null
          : janela.perdas.reduce((soma, valor) => soma + valor, 0) / janela.perdas.length
      resumos.push({
        sessao: this.sessao,
        caminho: janela.caminho,
        segundos: janela.kbps.length,
        pessoas: janela.pessoas,
        telas: janela.telas,
        fpsP50: arredondar(percentil(janela.fps, 0.5)),
        fpsP5: arredondar(percentil(janela.fps, 0.05)),
        bufferP50: arredondar(percentil(janela.buffer, 0.5)),
        bufferP95: arredondar(percentil(janela.buffer, 0.95)),
        travadas: janela.travadas,
        travadasMs: Math.round(janela.travadasMs),
        perdaPct: arredondar(perdaMedia, 2),
        kbpsP50: arredondar(percentil(janela.kbps, 0.5)),
        alturaP50: arredondar(percentil(janela.altura, 0.5)),
        rttP50: arredondar(percentil(janela.rtt, 0.5)),
        codec: janela.codec,
        decoderHardware: janela.decoderHardware,
        protocolo: janela.protocolo,
        navegador: this.navegador,
        movel: this.movel,
      })
    }
    return resumos
  }
}
