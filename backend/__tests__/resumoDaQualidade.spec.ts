import { lerResumo } from '../src/qualidade/resumo'

const VALIDO = {
  sessao: 'k3j9x2ab',
  caminho: 'direta',
  segundos: 58,
  pessoas: 2,
  telas: 1,
  fpsP50: 59.6,
  fpsP5: 31,
  bufferP50: 42,
  bufferP95: 88,
  travadas: 1,
  travadasMs: 340,
  perdaPct: 0.123,
  kbpsP50: 6100,
  alturaP50: 1080,
  rttP50: 24,
  codec: 'VP9',
  decoderHardware: true,
  protocolo: 'udp',
  navegador: 'chrome',
  movel: false,
}

describe('lerResumo', () => {
  it('passa o minuto inteiro, arredondado', () => {
    expect(lerResumo(VALIDO)).toEqual({ ...VALIDO, fpsP50: 60, perdaPct: 0.12 })
  })

  it('deixa de fora texto livre, campo fora da lista e número esquisito', () => {
    const resumo = lerResumo({ ...VALIDO, nome: 'Bia', sala: 'x', codec: 'H265', navegador: 'Brave 1.2', fpsP5: -1, kbpsP50: 'muito' })
    expect(resumo).not.toHaveProperty('nome')
    expect(resumo).not.toHaveProperty('sala')
    expect(resumo).not.toHaveProperty('codec')
    expect(resumo).not.toHaveProperty('fpsP5')
    expect(resumo).not.toHaveProperty('kbpsP50')
    expect(resumo?.navegador).toBe('outro')
  })

  it('sem caminho, sessão ou segundos válidos, nada', () => {
    expect(lerResumo({ ...VALIDO, caminho: 'turn' })).toBeNull()
    expect(lerResumo({ ...VALIDO, sessao: 'Bia da Silva' })).toBeNull()
    expect(lerResumo({ ...VALIDO, segundos: 0 })).toBeNull()
    expect(lerResumo(null)).toBeNull()
  })
})
