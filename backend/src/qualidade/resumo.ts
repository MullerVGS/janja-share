/**
 * O resumo da qualidade do produto (ADR 0028): um minuto do que uma Pessoa viu de uma Tela, pelo
 * SFU ou pela conexão direta. Sem nome, sem Sala e sem endereço; a sessão é um sorteio da aba,
 * para agrupar os minutos de uma mesma ida à Sala. Só passa o que é da lista: texto livre vindo
 * do navegador não entra no log.
 */

const CAMINHOS = ['sfu', 'direta'] as const
const CODECS = ['VP8', 'VP9', 'H264', 'AV1'] as const
const PROTOCOLOS = ['udp', 'tcp'] as const
const NAVEGADORES = ['chrome', 'edge', 'opera', 'firefox', 'safari', 'outro'] as const

export interface ResumoDaQualidade {
  sessao: string
  caminho: (typeof CAMINHOS)[number]
  segundos: number
  pessoas: number
  telas: number
  fpsP50?: number
  fpsP5?: number
  bufferP50?: number
  bufferP95?: number
  travadas: number
  travadasMs: number
  perdaPct?: number
  kbpsP50?: number
  alturaP50?: number
  rttP50?: number
  codec?: (typeof CODECS)[number]
  decoderHardware?: boolean
  protocolo?: (typeof PROTOCOLOS)[number]
  navegador: (typeof NAVEGADORES)[number]
  movel: boolean
}

function um<T extends string>(lista: readonly T[], valor: unknown): T | undefined {
  if (typeof valor !== 'string') return undefined
  return lista.find((item) => item.toLowerCase() === valor.toLowerCase())
}

function numero(valor: unknown, teto: number, casas = 0): number | undefined {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0) return undefined
  const fator = 10 ** casas
  return Math.round(Math.min(valor, teto) * fator) / fator
}

export function lerResumo(corpo: unknown): ResumoDaQualidade | null {
  if (corpo === null || typeof corpo !== 'object' || Array.isArray(corpo)) return null
  const campo = corpo as Record<string, unknown>
  const caminho = um(CAMINHOS, campo.caminho)
  const segundos = numero(campo.segundos, 600)
  const sessao = typeof campo.sessao === 'string' && /^[a-z0-9]{4,16}$/.test(campo.sessao) ? campo.sessao : undefined
  if (!caminho || !segundos || !sessao) return null

  const resumo: ResumoDaQualidade = {
    sessao,
    caminho,
    segundos,
    pessoas: numero(campo.pessoas, 1_000) ?? 0,
    telas: numero(campo.telas, 100) ?? 0,
    travadas: numero(campo.travadas, 10_000) ?? 0,
    travadasMs: numero(campo.travadasMs, 600_000) ?? 0,
    navegador: um(NAVEGADORES, campo.navegador) ?? 'outro',
    movel: campo.movel === true,
  }
  const opcionais = {
    fpsP50: numero(campo.fpsP50, 240),
    fpsP5: numero(campo.fpsP5, 240),
    bufferP50: numero(campo.bufferP50, 60_000),
    bufferP95: numero(campo.bufferP95, 60_000),
    perdaPct: numero(campo.perdaPct, 100, 2),
    kbpsP50: numero(campo.kbpsP50, 1_000_000),
    alturaP50: numero(campo.alturaP50, 10_000),
    rttP50: numero(campo.rttP50, 60_000),
    codec: um(CODECS, campo.codec),
    decoderHardware: typeof campo.decoderHardware === 'boolean' ? campo.decoderHardware : undefined,
    protocolo: um(PROTOCOLOS, campo.protocolo),
  }
  for (const [chave, valor] of Object.entries(opcionais)) {
    if (valor !== undefined) Object.assign(resumo, { [chave]: valor })
  }
  return resumo
}
