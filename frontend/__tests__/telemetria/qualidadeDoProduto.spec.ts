import { describe, expect, it } from 'vitest'
import { amostraVaziaDoEspectador, type AmostraDoEspectador } from '../../src/telemetria/amostra'
import {
  AgregadorDeQualidade,
  ehMovel,
  JANELA_DO_RESUMO_MS,
  navegadorDe,
  percentil,
  type ContextoDaAmostra,
} from '../../src/telemetria/qualidadeDoProduto'

const SFU: ContextoDaAmostra = { caminho: 'sfu', pessoas: 3, telas: 1, visivel: true }
const DIRETA: ContextoDaAmostra = { caminho: 'direta', pessoas: 2, telas: 1, visivel: true }

function amostra(segundo: number, parcial: Partial<AmostraDoEspectador> = {}): AmostraDoEspectador {
  return {
    ...amostraVaziaDoEspectador(segundo * 1000),
    kbps: 4000,
    fpsDecodificado: 30,
    atrasoDoBufferMs: 40,
    altura: 1080,
    rtt: 20,
    perda: 0,
    codec: 'VP9',
    decoderEmHardware: true,
    protocolo: 'udp',
    ...parcial,
  }
}

function agregador() {
  return new AgregadorDeQualidade('s1', 'chrome', false)
}

describe('AgregadorDeQualidade', () => {
  it('resume o minuto visto: percentis, travadas pela diferença do contador e o contexto da Sala', () => {
    const a = agregador()
    for (let s = 0; s < 60; s++) {
      const travadas = s < 30 ? 2 : 3
      a.anotar('bia', amostra(s, { fpsDecodificado: s === 10 ? 4 : 30, freezes: { quantidade: travadas, duracaoMs: travadas * 100 } }), SFU, s * 1000)
    }
    expect(a.fechar(59_000)).toEqual([])
    const [resumo] = a.fechar(JANELA_DO_RESUMO_MS)
    expect(resumo).toMatchObject({
      sessao: 's1',
      caminho: 'sfu',
      segundos: 60,
      pessoas: 3,
      telas: 1,
      fpsP50: 30,
      fpsP5: 30,
      bufferP50: 40,
      travadas: 1,
      travadasMs: 100,
      perdaPct: 0,
      kbpsP50: 4000,
      alturaP50: 1080,
      codec: 'VP9',
      decoderHardware: true,
      protocolo: 'udp',
      navegador: 'chrome',
      movel: false,
    })
  })

  it('o pior momento aparece no p5', () => {
    const a = agregador()
    for (let s = 0; s < 20; s++) a.anotar('bia', amostra(s, { fpsDecodificado: s < 2 ? 1 : 30 }), SFU, s * 1000)
    expect(a.fechar(0, true)[0]?.fpsP5).toBe(1)
  })

  it('separa os caminhos da mesma Tela', () => {
    const a = agregador()
    for (let s = 0; s < 10; s++) a.anotar('bia', amostra(s), SFU, s * 1000)
    for (let s = 10; s < 20; s++) a.anotar('bia', amostra(s, { emPausa: true, direta: true }), DIRETA, s * 1000)
    expect(a.fechar(20_000, true).map((r) => [r.caminho, r.segundos])).toEqual([
      ['sfu', 10],
      ['direta', 10],
    ])
  })

  it('fora: aba escondida, Tela pausada no SFU, a leitura sem taxa e o minuto curto demais', () => {
    const a = agregador()
    for (let s = 0; s < 10; s++) a.anotar('bia', amostra(s), { ...SFU, visivel: false }, s * 1000)
    for (let s = 0; s < 10; s++) a.anotar('caio', amostra(s, { emPausa: true }), SFU, s * 1000)
    for (let s = 0; s < 10; s++) a.anotar('dani', amostra(s, { kbps: null }), SFU, s * 1000)
    for (let s = 0; s < 4; s++) a.anotar('edu', amostra(s), SFU, s * 1000)
    expect(a.fechar(0, true)).toEqual([])
  })

  it('o contador que zera (faixa nova) não vira travada negativa', () => {
    const a = agregador()
    a.anotar('bia', amostra(0, { freezes: { quantidade: 5, duracaoMs: 900 } }), SFU, 0)
    for (let s = 1; s < 6; s++) a.anotar('bia', amostra(s, { freezes: { quantidade: 0, duracaoMs: 0 } }), SFU, s * 1000)
    expect(a.fechar(0, true)[0]).toMatchObject({ travadas: 0, travadasMs: 0 })
  })
})

describe('apoio', () => {
  it('percentil', () => {
    expect(percentil([], 0.5)).toBeNull()
    expect(percentil([5, 1, 3], 0.5)).toBe(3)
    expect(percentil([1, 2, 3, 4], 0.95)).toBe(4)
  })

  it('navegador e celular pelo agente', () => {
    expect(navegadorDe('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/158.0 Safari/537.36')).toBe('chrome')
    expect(navegadorDe('Mozilla/5.0 Chrome/158.0 Safari/537.36 Edg/158.0')).toBe('edge')
    expect(navegadorDe('Mozilla/5.0 Chrome/158.0 Safari/537.36 OPR/120.0')).toBe('opera')
    expect(navegadorDe('Mozilla/5.0 Gecko/20100101 Firefox/153.0')).toBe('firefox')
    expect(ehMovel('Mozilla/5.0 (Linux; Android 14) Mobile Safari')).toBe(true)
    expect(ehMovel('Mozilla/5.0 (Windows NT 10.0)')).toBe(false)
  })
})
