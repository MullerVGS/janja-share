import { lerRegistro } from '../src/direta/registro'

describe('lerRegistro', () => {
  it('passa o desfecho e o caminho que o ICE escolheu', () => {
    expect(lerRegistro({ resultado: 'fechou', ms: 812.4, local: 'srflx', remoto: 'prflx', protocolo: 'udp' })).toEqual({
      resultado: 'fechou',
      ms: 812,
      local: 'srflx',
      remoto: 'prflx',
      protocolo: 'udp',
    })
  })

  it('deixa de fora campo fora da lista, texto livre e número esquisito', () => {
    expect(lerRegistro({ resultado: 'nao-fechou', motivo: 'prazo', ice: 'failed', nome: 'Bia', sala: 'x', ms: -3 })).toEqual({
      resultado: 'nao-fechou',
      motivo: 'prazo',
      ice: 'failed',
    })
    expect(lerRegistro({ resultado: 'encerrou', local: '192.168.0.2', segundos: 1e12 })).toEqual({
      resultado: 'encerrou',
      segundos: 7 * 24 * 3600,
    })
  })

  it('sem desfecho conhecido, nada', () => {
    expect(lerRegistro({ resultado: 'talvez' })).toBeNull()
    expect(lerRegistro(null)).toBeNull()
    expect(lerRegistro(['fechou'])).toBeNull()
  })
})
