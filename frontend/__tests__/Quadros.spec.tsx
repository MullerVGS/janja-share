import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  ConnectionQuality,
  ConnectionState,
  RemoteTrackPublication,
  Track,
  VideoQuality,
  type TrackPublication,
} from 'livekit-client'
import { describe, expect, it, vi } from 'vitest'
import { Grade, Pilha } from '../src/telas/Sala/Quadros'
import { peca, volumesFalsos } from './apoio/pecas'
import { publicacaoFalsa } from './apoio/salaFalsa'

/** A câmera de outra pessoa como o SDK a entrega: uma `RemoteTrackPublication`, que aceita pedido de camada. */
function cameraRemota() {
  const camera = Object.create(RemoteTrackPublication.prototype) as RemoteTrackPublication
  const setVideoQuality = vi.fn()
  // Os campos são getters no protótipo: o dublê os sombreia como propriedades próprias.
  for (const [campo, valor] of Object.entries({ ...publicacaoFalsa(Track.Source.Camera), setVideoQuality }))
    Object.defineProperty(camera, campo, { value: valor })
  return { camera, setVideoQuality }
}

function grade(pecas = [peca('Bia', { ehTela: true }), peca('Bia'), peca('Caio', { microfoneLigado: false })]) {
  const aoEscolher = vi.fn()
  render(<Grade pecas={pecas} aoEscolher={aoEscolher} volumes={volumesFalsos()} minhaConexao={ConnectionState.Connected} />)
  return aoEscolher
}

describe('a grade da chamada', () => {
  it('Telas e Pessoas são quadros do mesmo tipo, e o clique põe em foco', async () => {
    const usuario = userEvent.setup()
    const aoEscolher = grade()

    await usuario.click(screen.getByRole('button', { name: 'Pôr a tela de Bia no palco' }))
    await usuario.click(screen.getByRole('button', { name: 'Pôr Caio no palco' }))

    expect(aoEscolher.mock.calls).toEqual([['tela:Bia'], ['pessoa:Caio']])
  })

  it('a Tela leva o selo "Ao vivo" e o nome "Tela de"; a Pessoa leva o nome', () => {
    grade()
    const tela = screen.getByRole('button', { name: 'Pôr a tela de Bia no palco' }).parentElement as HTMLElement
    expect(within(tela).getByText('Ao vivo')).toBeInTheDocument()
    expect(within(tela).getByText('Tela de Bia')).toBeInTheDocument()
    const caio = screen.getByRole('button', { name: 'Pôr Caio no palco' }).parentElement as HTMLElement
    expect(within(caio).queryByText('Ao vivo')).not.toBeInTheDocument()
    expect(within(caio).getByText('Caio')).toBeInTheDocument()
  })

  it('quem fala ganha a marca no quadro', () => {
    grade([peca('Bia', { falando: true })])
    expect(screen.getByRole('button', { name: 'Pôr Bia no palco' }).parentElement).toHaveAttribute('data-falando')
  })

  it('a conexão ruim de outra pessoa aparece no quadro dela, a própria não', () => {
    grade([
      peca('Bia', { qualidade: ConnectionQuality.Lost }),
      peca('Caio', { redeFraca: true }),
      peca('Eu', { proprio: true, qualidade: ConnectionQuality.Lost }),
    ])
    expect(screen.getByRole('img', { name: 'Bia pode estar com problemas de conexão' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Caio pode estar com problemas de conexão' })).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /Eu pode estar/ })).not.toBeInTheDocument()
  })

  it('a Tela que não chega diz isso por cima, curto', () => {
    grade([peca('Bia', { ehTela: true, pausada: true })])
    expect(screen.getByText('Pausada')).toBeInTheDocument()
  })
})

describe('a câmera no quadro da Pessoa', () => {
  it('com a câmera aberta, o quadro mostra o vídeo no lugar do avatar', () => {
    const camera = publicacaoFalsa(Track.Source.Camera) as unknown as TrackPublication
    grade([peca('Bia', { publicacao: camera }), peca('Caio')])

    const bia = screen.getByRole('button', { name: 'Pôr Bia no palco' })
    expect(bia.querySelector('video')).not.toBeNull()
    expect(bia.parentElement).toHaveAttribute('data-camera')
    const caio = screen.getByRole('button', { name: 'Pôr Caio no palco' })
    expect(caio.querySelector('video')).toBeNull()
  })

  it('a própria câmera vem espelhada; a dos outros, não', () => {
    const camera = () => publicacaoFalsa(Track.Source.Camera) as unknown as TrackPublication
    grade([peca('Ana', { publicacao: camera(), proprio: true }), peca('Bia', { publicacao: camera() })])

    const video = (nome: string) => screen.getByRole('button', { name: nome }).querySelector('video')
    expect(video('Pôr você no palco')).toHaveStyle({ transform: 'scaleX(-1)' })
    expect(video('Pôr Bia no palco')?.style.transform).toBe('')
  })

  it('na pilha a câmera alheia pede a camada pequena; na grade, a cheia', () => {
    const { camera, setVideoQuality } = cameraRemota()
    const pessoa = peca('Bia', { publicacao: camera })
    const props = { aoEscolher: vi.fn(), volumes: volumesFalsos(), minhaConexao: ConnectionState.Connected }

    const { unmount } = render(<Pilha pecas={[pessoa]} {...props} visivel />)
    expect(setVideoQuality).toHaveBeenLastCalledWith(VideoQuality.LOW)
    unmount()

    render(<Grade pecas={[pessoa]} {...props} />)
    expect(setVideoQuality).toHaveBeenLastCalledWith(VideoQuality.HIGH)
  })
})

describe('a pilha do foco', () => {
  it('mostra os outros quadros pequenos, sem volume', () => {
    render(
      <Pilha
        pecas={[peca('Bia', { ehTela: true }), peca('Caio', { ehTela: true })]}
        aoEscolher={vi.fn()}
        volumes={volumesFalsos()}
        minhaConexao={ConnectionState.Connected}
        visivel
      />,
    )
    const pilha = screen.getByLabelText('Outros quadros da chamada')
    expect(within(pilha).getAllByRole('button')).toHaveLength(2)
    expect(within(pilha).queryByRole('slider')).not.toBeInTheDocument()
  })

  it('com o ponteiro parado ela some, e some também para o teclado e para a leitura de tela', () => {
    const { container } = render(
      <Pilha
        pecas={[peca('Bia', { ehTela: true })]}
        aoEscolher={vi.fn()}
        volumes={volumesFalsos()}
        minhaConexao={ConnectionState.Connected}
        visivel={false}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Pôr a tela de Bia no palco' })).not.toBeInTheDocument()
    expect(container.querySelector('[inert]')).not.toBeNull()
  })

  it('sem outros quadros, não há pilha', () => {
    render(<Pilha pecas={[]} aoEscolher={vi.fn()} volumes={volumesFalsos()} minhaConexao={ConnectionState.Connected} visivel />)
    expect(screen.queryByLabelText('Outros quadros da chamada')).not.toBeInTheDocument()
  })
})
