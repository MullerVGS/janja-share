import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { removerDaSala } from '../../api/salas'
import { mensagemDoErro } from '../../api/cliente'
import { IconeRemover } from '../../ui/Icone'
import estilos from './MenuDaPessoa.module.css'

/** Quem o menu mira: uma Pessoa da Sala atual, pela identidade do SFU. */
export interface AlvoDoMenu {
  identidade: string
  nome: string
}

type AbrirMenu = (x: number, y: number, alvo: AlvoDoMenu) => void

/** Só existe para o dono da Sala atual: fora dela, ou sem ser dono, ninguém abre o menu. */
const ContextoDoMenu = createContext<AbrirMenu | null>(null)

/** Segurar o dedo por isto abre o menu no celular — o Safari não dá `contextmenu` no toque. */
const TOQUE_LONGO_MS = 550
/** Dedo que anda mais que isto está rolando, não segurando. */
const FOLGA_DO_TOQUE_PX = 10
/** Largura e altura que a caixa ocupa, para não sair da janela perto da borda. */
const CAIXA_PX = { largura: 240, altura: 56 }

interface Props {
  /** Esta Pessoa é a dona da encarnação (`Credenciais.dono`). */
  dono: boolean
  slug: string
  token: string
  aoFalhar(mensagem: string): void
  children: ReactNode
}

/**
 * O menu do dono (ADR 0026): botão direito (ou dedo segurado) numa Pessoa ou na Tela dela, no
 * palco ou na coluna, e "Remover da sala". Nada fica à vista o tempo todo — quem não é dono não
 * vê nem o menu, e o botão direito dele continua o do navegador.
 */
export function ProvedorDoMenuDaPessoa({ dono, slug, token, aoFalhar, children }: Props) {
  const [aberto, setAberto] = useState<{ x: number; y: number; alvo: AlvoDoMenu } | null>(null)
  const caixa = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!aberto) return
    caixa.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const fora = (evento: globalThis.PointerEvent) => {
      if (!caixa.current?.contains(evento.target as Node)) setAberto(null)
    }
    const tecla = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') setAberto(null)
    }
    const fechar = () => setAberto(null)
    document.addEventListener('pointerdown', fora)
    document.addEventListener('keydown', tecla)
    window.addEventListener('resize', fechar)
    window.addEventListener('blur', fechar)
    return () => {
      document.removeEventListener('pointerdown', fora)
      document.removeEventListener('keydown', tecla)
      window.removeEventListener('resize', fechar)
      window.removeEventListener('blur', fechar)
    }
  }, [aberto])

  const abrir: AbrirMenu = (x, y, alvo) => {
    setAberto({
      x: Math.max(8, Math.min(x, window.innerWidth - CAIXA_PX.largura - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - CAIXA_PX.altura - 8)),
      alvo,
    })
  }

  function remover(alvo: AlvoDoMenu) {
    setAberto(null)
    removerDaSala(slug, alvo.identidade, token).catch((falha: unknown) => {
      aoFalhar(`Não deu para tirar ${alvo.nome} da sala: ${mensagemDoErro(falha)}`)
    })
  }

  return (
    <ContextoDoMenu value={dono ? abrir : null}>
      {children}
      {aberto &&
        createPortal(
          <div
            ref={caixa}
            className={estilos.menu}
            role="menu"
            aria-label={`Ações para ${aberto.alvo.nome}`}
            style={{ left: aberto.x, top: aberto.y }}
            onContextMenu={(evento) => evento.preventDefault()}
          >
            <button type="button" role="menuitem" className={estilos.item} onClick={() => remover(aberto.alvo)}>
              <span className={estilos.icone} aria-hidden="true">
                <IconeRemover tamanho={18} />
              </span>
              Remover {aberto.alvo.nome} da sala
            </button>
          </div>,
          document.body,
        )}
    </ContextoDoMenu>
  )
}

interface Gatilhos {
  onContextMenu(evento: MouseEvent): void
  onPointerDown(evento: PointerEvent): void
  onPointerMove(evento: PointerEvent): void
  onPointerUp(): void
  onPointerCancel(): void
  onClickCapture(evento: MouseEvent): void
}

/**
 * Os eventos que abrem o menu sobre um elemento. `undefined` quando não há menu — o alvo é a
 * própria Pessoa, ou quem olha não é dono —, e o elemento fica como sempre foi.
 */
export function useGatilhosDoMenu(alvo: AlvoDoMenu | null): Gatilhos | undefined {
  const abrir = useContext(ContextoDoMenu)
  const toque = useRef<{ x: number; y: number; espera: ReturnType<typeof setTimeout> } | null>(null)
  // O toque longo que abriu o menu ainda termina num clique; esse clique não pode focar o quadro.
  const engolirClique = useRef(false)

  useEffect(() => () => {
    if (toque.current) clearTimeout(toque.current.espera)
  }, [])

  if (!abrir || !alvo) return undefined

  const soltar = () => {
    if (toque.current) clearTimeout(toque.current.espera)
    toque.current = null
  }

  return {
    onContextMenu(evento) {
      evento.preventDefault()
      soltar()
      abrir(evento.clientX, evento.clientY, alvo)
    },
    onPointerDown(evento) {
      if (evento.pointerType !== 'touch') return
      soltar()
      const { clientX: x, clientY: y } = evento
      toque.current = {
        x,
        y,
        espera: setTimeout(() => {
          toque.current = null
          engolirClique.current = true
          abrir(x, y, alvo)
        }, TOQUE_LONGO_MS),
      }
    },
    onPointerMove(evento) {
      const inicio = toque.current
      if (inicio && Math.hypot(evento.clientX - inicio.x, evento.clientY - inicio.y) > FOLGA_DO_TOQUE_PX) soltar()
    },
    onPointerUp: soltar,
    onPointerCancel: soltar,
    onClickCapture(evento) {
      if (!engolirClique.current) return
      engolirClique.current = false
      evento.preventDefault()
      evento.stopPropagation()
    },
  }
}
