import { useState, type FocusEvent, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { SalaNaLista } from '../../api/salas'
import { iniciaisDoNome } from '../../ui/avatares'
import { IconeFechar, IconeMais, IconeMarca } from '../../ui/Icone'
import type { SalaLembrada } from '../../salas/suasSalas'
import type { SalaAtual } from './tipos'
import estilos from './Trilho.module.css'

interface Props {
  suasSalas: SalaLembrada[]
  noAr: SalaNaLista[] | undefined
  salaAtual: SalaAtual | null
  /** O saguão está à mostra na página. */
  noSaguao: boolean
  aoIrAoSaguao(): void
  aoEscolher(sala: SalaLembrada): void
  /** Tira a Sala de "Suas salas" neste navegador. A Sala continua existindo e o link a abre. */
  aoEsquecer(slug: string): void
  aoCriar(): void
}

function frasePessoas(quantas: number): string {
  return quantas === 1 ? '1 pessoa agora' : `${quantas} pessoas agora`
}

interface Dica {
  titulo: string
  detalhe?: string
  /** Meio do ícone na vertical e a borda direita dele, na janela. */
  meio: number
  direita: number
}

/**
 * A dica do trilho: aparece na hora, ao lado do ícone, com o nome em destaque e quantas pessoas
 * estão na Sala. Mora num portal porque o trilho rola e cortaria qualquer coisa que saísse dele.
 */
function useDica() {
  const [dica, setDica] = useState<Dica | null>(null)

  function gatilhos(titulo: string, detalhe?: string) {
    const mostrar = (evento: PointerEvent<HTMLElement> | FocusEvent<HTMLElement>) => {
      const caixa = evento.currentTarget.getBoundingClientRect()
      setDica({ titulo, detalhe, meio: caixa.top + caixa.height / 2, direita: caixa.right })
    }
    return {
      onPointerEnter: mostrar,
      onFocus: mostrar,
      onPointerLeave: () => setDica(null),
      onBlur: () => setDica(null),
    }
  }

  const balao: ReactNode =
    dica &&
    createPortal(
      <div className={estilos.dica} role="tooltip" style={{ top: dica.meio, left: dica.direita + 12 }}>
        <span className={estilos.tituloDaDica}>{dica.titulo}</span>
        {dica.detalhe && <span className={estilos.detalheDaDica}>{dica.detalhe}</span>}
      </div>,
      document.body,
    )

  return { gatilhos, balao, esconder: () => setDica(null) }
}

/**
 * O trilho da esquerda: o saguão no alto, um traço, "Suas salas" em ícones com as iniciais e,
 * por último, o "+" de criar. A pílula branca na borda diz o estado de cada ícone: alta na Sala à
 * mostra, média sob o ponteiro, um ponto na Sala que tem gente agora.
 *
 * Sob o ponteiro, a Sala lembrada mostra o "×" de esquecer: ela sai do trilho deste navegador, e
 * só isso — a Sala continua existindo para quem tem o link. A Sala em que a pessoa está não tem
 * "×": ela entra no trilho mesmo antes de "Suas salas" se lembrar dela, porque o trilho é o mapa
 * de onde se está.
 */
export function Trilho({ suasSalas, noAr, salaAtual, noSaguao, aoIrAoSaguao, aoEscolher, aoEsquecer, aoCriar }: Props) {
  const { gatilhos, balao, esconder } = useDica()
  const salas: SalaLembrada[] =
    salaAtual?.fixa && !suasSalas.some((sala) => sala.slug === salaAtual.slug)
      ? [
          {
            slug: salaAtual.slug,
            nome: salaAtual.nome,
            privada: salaAtual.privada,
            em: Date.now(),
          },
          ...suasSalas,
        ]
      : suasSalas

  return (
    <nav className={estilos.trilho} aria-label="Suas salas">
      <div className={estilos.item}>
        <span className={estilos.pilula} data-estado={noSaguao ? 'escolhido' : undefined} aria-hidden="true" />
        <button
          type="button"
          className={estilos.icone}
          data-saguao=""
          aria-current={noSaguao ? 'page' : undefined}
          aria-label="Saguão"
          onClick={aoIrAoSaguao}
          {...gatilhos('Saguão')}
        >
          <IconeMarca tamanho={24} />
        </button>
      </div>

      <span className={estilos.separador} aria-hidden="true" />

      {salas.map((sala) => {
        const atual = salaAtual?.slug === sala.slug
        const escolhida = atual && salaAtual.aMostra
        const pessoas = atual ? salaAtual.pessoas.length : (noAr?.find((viva) => viva.slug === sala.slug)?.pessoas.length ?? 0)
        const detalhe = pessoas > 0 ? frasePessoas(pessoas) : undefined
        return (
          <div key={sala.slug} className={estilos.item}>
            <span
              className={estilos.pilula}
              data-estado={escolhida ? 'escolhido' : pessoas > 0 ? 'comGente' : undefined}
              aria-hidden="true"
            />
            <button
              type="button"
              className={estilos.icone}
              aria-current={escolhida ? 'page' : undefined}
              aria-label={detalhe ? `${sala.nome} · ${detalhe}` : sala.nome}
              onClick={() => aoEscolher(sala)}
              {...gatilhos(sala.nome, detalhe)}
            >
              {iniciaisDoNome(sala.nome)}
            </button>
            {!atual && (
              <button
                type="button"
                className={estilos.esquecer}
                aria-label={`Esquecer ${sala.nome}`}
                onClick={() => {
                  esconder()
                  aoEsquecer(sala.slug)
                }}
                {...gatilhos(`Esquecer ${sala.nome}`, 'Sai do trilho; o link ainda abre a sala')}
              >
                <IconeFechar tamanho={10} />
              </button>
            )}
          </div>
        )
      })}

      <div className={estilos.item}>
        <span className={estilos.pilula} aria-hidden="true" />
        <button
          type="button"
          className={estilos.icone}
          data-criar=""
          aria-label="Criar uma sala"
          onClick={aoCriar}
          {...gatilhos('Criar uma sala')}
        >
          <IconeMais tamanho={20} />
        </button>
      </div>
      {balao}
    </nav>
  )
}
