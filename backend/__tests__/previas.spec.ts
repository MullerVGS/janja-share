import { PreviasDasTelas, VALIDADE_DA_PREVIA_MS } from '../src/salas/previas'

const FOTO = Buffer.from([0xff, 0xd8, 0xff])

describe('PreviasDasTelas', () => {
  it('a foto vale por 90 s e depois some, da lista e do id', () => {
    let agora = 1_000
    const previas = new PreviasDasTelas(() => agora)
    const id = previas.guardar('sala-x1', 'ana-1', FOTO)

    agora += VALIDADE_DA_PREVIA_MS - 1
    expect(previas.idDe('sala-x1', 'ana-1')).toBe(id)
    expect(previas.foto(id)).toEqual(FOTO)

    agora += 1
    expect(previas.idDe('sala-x1', 'ana-1')).toBeNull()
    expect(previas.foto(id)).toBeNull()
  })

  it('uma foto por Pessoa: a nova apaga a anterior; outra Pessoa não mexe nela', () => {
    const previas = new PreviasDasTelas(() => 0)
    const primeira = previas.guardar('sala-x1', 'ana-1', FOTO)
    const daBea = previas.guardar('sala-x1', 'bea-1', FOTO)
    const segunda = previas.guardar('sala-x1', 'ana-1', FOTO)

    expect(previas.foto(primeira)).toBeNull()
    expect(previas.idDe('sala-x1', 'ana-1')).toBe(segunda)
    expect(previas.idDe('sala-x1', 'bea-1')).toBe(daBea)
  })

  it('esquecer a Sala apaga só as fotos dela', () => {
    const previas = new PreviasDasTelas(() => 0)
    const daSala = previas.guardar('sala-x1', 'ana-1', FOTO)
    const daOutra = previas.guardar('outra-x1', 'ana-1', FOTO)

    previas.esquecerSala('sala-x1')

    expect(previas.foto(daSala)).toBeNull()
    expect(previas.foto(daOutra)).toEqual(FOTO)
  })
})
