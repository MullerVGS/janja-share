import { useLayoutEffect, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Botao } from '../../ui/Botao'
import estilos from './PreviaFlutuante.module.css'

interface Props {
  /** A linha da Pessoa na coluna: o popup abre à direita dela. */
  ancora: RefObject<HTMLElement | null>
  nome: string
  /** O `id` da foto (`GET /api/previas/:id`). */
  previa: string
  aoAssistir?(): void
  /** O ponteiro entrou ou saiu do popup: ele conta como parte da linha para não fechar no caminho. */
  aoEntrar(): void
  aoSair(): void
}

/** Folga entre a coluna e o popup. */
const FOLGA_PX = 8
/** Margem mínima até a borda da janela. */
const MARGEM_PX = 8

/**
 * A prévia da Tela de quem está ao vivo, num popup à direita da linha, como no Discord: aparece só
 * com o ponteiro em cima da Pessoa (ADR 0029). Mora num portal no `body`, porque a coluna rola e
 * cortaria qualquer coisa absoluta dentro dela. A foto só é pedida quando o popup abre.
 */
export function PreviaFlutuante({ ancora, nome, previa, aoAssistir, aoEntrar, aoSair }: Props) {
  const [posicao, setPosicao] = useState<{ left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    const medir = () => {
      const linha = ancora.current?.getBoundingClientRect()
      if (!linha) return
      // À direita da coluna inteira, não só da linha: a linha termina antes da borda da coluna.
      const coluna = ancora.current?.closest('[data-coluna-de-salas]')?.getBoundingClientRect()
      const left = (coluna?.right ?? linha.right) + FOLGA_PX
      const top = Math.max(MARGEM_PX, Math.min(linha.top - 4, window.innerHeight - 260))
      setPosicao({ left, top })
    }
    medir()
    window.addEventListener('resize', medir)
    window.addEventListener('scroll', medir, true)
    return () => {
      window.removeEventListener('resize', medir)
      window.removeEventListener('scroll', medir, true)
    }
  }, [ancora])

  const foto = <img src={`/api/previas/${encodeURIComponent(previa)}`} alt="" decoding="async" />
  return createPortal(
    <div
      className={estilos.previa}
      role="dialog"
      aria-label={`Prévia da tela de ${nome}`}
      style={posicao ?? { visibility: 'hidden' }}
      onPointerEnter={aoEntrar}
      onPointerLeave={aoSair}
    >
      {aoAssistir ? (
        <button type="button" className={estilos.foto} tabIndex={-1} aria-hidden="true" onClick={aoAssistir}>
          {foto}
        </button>
      ) : (
        <span className={estilos.foto}>{foto}</span>
      )}
      <div className={estilos.rodape}>
        <span className={estilos.nome}>
          <span className={estilos.aoVivo}>Ao vivo</span>
          {nome}
        </span>
        {aoAssistir && (
          <Botao aparencia="primario" onClick={aoAssistir}>
            Assistir
          </Botao>
        )}
      </div>
    </div>,
    document.body,
  )
}
