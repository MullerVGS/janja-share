import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { mensagemDoErro } from '../../api/cliente'
import { presentesDa, type SalaNaLista } from '../../api/salas'
import { Avatar } from '../../ui/Avatar'
import {
  IconeCadeado,
  IconeMicrofoneMudo,
  IconePreferencias,
  IconeSalaDeVoz,
  IconeSetaBaixo,
} from '../../ui/Icone'
import { useGatilhosDoMenu } from './MenuDaPessoa'
import { PreviaFlutuante } from './PreviaFlutuante'
import type { PessoaNaColuna, SalaAtual } from './tipos'
import estilos from './ColunaDeSalas.module.css'

interface Props {
  noAr: SalaNaLista[] | undefined
  carregando: boolean
  erro: unknown
  salaAtual: SalaAtual | null
  aoEscolher(slug: string): void
  /** O "Ao vivo" de alguém: assistir a Tela daquela Pessoa, entrando na Sala se preciso. */
  aoAssistir?(slug: string, pessoa: PessoaNaColuna): void
  /** O ⚙ da Sala atual: mudar nome e visibilidade. */
  aoAjustar?(): void
  /** O que fecha a coluna por baixo, acima dos painéis — o rodapé do saguão no celular. */
  rodape?: ReactNode
}

interface Linha {
  slug: string
  nome: string
  privada: boolean
  cheia: boolean
  pessoas: PessoaNaColuna[]
}

function linhasDa(noAr: SalaNaLista[] | undefined, salaAtual: SalaAtual | null): Linha[] {
  // Em ordem de nome: o servidor devolve as Salas em qualquer ordem, e a coluna não pode dançar
  // a cada volta do poll.
  const ordenadas = [...(noAr ?? [])].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  const publicas: Linha[] = ordenadas.map((sala) => ({
    slug: sala.slug,
    nome: sala.nome,
    privada: false,
    cheia: sala.cheia,
    pessoas: presentesDa(sala).map((presente, indice) => ({ chave: `${presente.nome}-${indice}`, ...presente })),
  }))
  if (!salaAtual) return publicas
  // A Sala atual vale pelo `Room`, mais fresco que a lista; a privada não está na lista e entra
  // no alto, com o cadeado.
  const atual: Linha = {
    slug: salaAtual.slug,
    nome: salaAtual.nome,
    privada: salaAtual.privada,
    cheia: false,
    pessoas: salaAtual.pessoas,
  }
  const naLista = publicas.findIndex((linha) => linha.slug === salaAtual.slug)
  if (naLista === -1) return [atual, ...publicas]
  return publicas.map((linha, indice) => (indice === naLista ? atual : linha))
}

/** Quanto o popup espera antes de fechar: dá tempo de levar o ponteiro da linha até ele. */
const CARENCIA_DO_POPUP_MS = 150

/**
 * O popup da prévia abre com o ponteiro (só mouse, não toque) ou o foco do teclado na linha, e
 * fecha com uma carência curta, para que o caminho da linha até o popup não o feche.
 */
function usePopupDaPrevia(ativo: boolean) {
  const [aberto, setAberto] = useState(false)
  const fechamento = useRef<ReturnType<typeof setTimeout>>(undefined)
  const cancelar = () => clearTimeout(fechamento.current)
  const abrir = () => {
    cancelar()
    setAberto(true)
  }
  const fechar = () => {
    cancelar()
    fechamento.current = setTimeout(() => setAberto(false), CARENCIA_DO_POPUP_MS)
  }
  const fecharJa = () => {
    cancelar()
    setAberto(false)
  }
  useEffect(() => cancelar, [])
  useEffect(() => {
    if (!ativo) setAberto(false)
  }, [ativo])
  return { aberto: ativo && aberto, abrir, fechar, fecharJa }
}

function PessoaDaSala({ pessoa, aoAssistir }: { pessoa: PessoaNaColuna; aoAssistir?: () => void }) {
  const gatilhos = useGatilhosDoMenu(
    pessoa.identidade && !pessoa.proprio ? { identidade: pessoa.identidade, nome: pessoa.nome } : null,
  )
  // A foto da Tela no ar, nas Salas públicas de fora (ADR 0026), só num popup com o ponteiro em
  // cima de quem transmite, como no Discord (ADR 0029). Clicar nela é o mesmo que "Ao vivo".
  const temPrevia = Boolean(pessoa.aoVivo && pessoa.previa)
  const popup = usePopupDaPrevia(temPrevia)
  const linha = useRef<HTMLLIElement>(null)
  const eventosDaLinha = temPrevia
    ? {
        onPointerEnter: (evento: PointerEvent) => evento.pointerType === 'mouse' && popup.abrir(),
        onPointerLeave: popup.fechar,
        onFocus: popup.abrir,
        onBlur: popup.fechar,
        onKeyDown: (evento: KeyboardEvent) => evento.key === 'Escape' && popup.fecharJa(),
      }
    : {}
  const previa = popup.aberto && pessoa.previa && (
    <PreviaFlutuante
      ancora={linha}
      nome={pessoa.nome}
      previa={pessoa.previa}
      aoAssistir={aoAssistir}
      aoEntrar={popup.abrir}
      aoSair={popup.fechar}
    />
  )
  const conteudo = (
    <>
      <Avatar nome={pessoa.nome} tamanho={24} falando={pessoa.falando} />
      <span className={estilos.nomeDaPessoa} data-falando={pessoa.falando || undefined}>
        {pessoa.nome}
      </span>
      <span className={estilos.icones}>
        {pessoa.comProblema && (
          <span
            className={estilos.alerta}
            role="img"
            aria-label={`${pessoa.nome} pode estar com problemas de conexão`}
            title={`${pessoa.nome} pode estar com problemas para se conectar à sala`}
          >
            !
          </span>
        )}
        {pessoa.aoVivo && <span className={estilos.aoVivo}>Ao vivo</span>}
        {!pessoa.microfoneAberto && (
          <span className={estilos.mudo} title="microfone fechado" aria-label="microfone fechado" role="img">
            <IconeMicrofoneMudo tamanho={16} />
          </span>
        )}
      </span>
    </>
  )
  // Quem está ao vivo é a linha que se clica, como no Discord: é ali que se procura a Tela, e
  // não na pilha do palco. A sua não — ela você já vê no próprio monitor.
  if (pessoa.aoVivo && !pessoa.proprio && aoAssistir) {
    const rotulo = `Assistir a tela de ${pessoa.nome}`
    return (
      <li ref={linha} className={estilos.pessoa} {...gatilhos} {...eventosDaLinha}>
        <button
          type="button"
          className={estilos.conteudoDaPessoa}
          aria-label={rotulo}
          title={temPrevia ? undefined : rotulo}
          onClick={aoAssistir}
        >
          {conteudo}
        </button>
        {previa}
      </li>
    )
  }
  return (
    <li ref={linha} className={estilos.pessoa} {...gatilhos} {...eventosDaLinha}>
      <span className={estilos.conteudoDaPessoa}>{conteudo}</span>
      {previa}
    </li>
  )
}

/**
 * A coluna das salas: o cabeçalho com o nome do produto e as Salas públicas acordadas como
 * canais de voz, cada uma com quem está dentro — avatar, microfone fechado e o selo "Ao vivo" de
 * quem compartilha. Clicar entra; a Sala atual fica acesa e ganha o ⚙ de ajustar. Clicar em quem
 * está ao vivo assiste a Tela dessa Pessoa (ADR 0025).
 */
export function ColunaDeSalas({ noAr, carregando, erro, salaAtual, aoEscolher, aoAssistir, aoAjustar, rodape }: Props) {
  const linhas = linhasDa(noAr, salaAtual)

  return (
    <div className={estilos.coluna} data-coluna-de-salas>
      <header className={estilos.cabecalho}>
        <span className={estilos.titulo}>janja-share</span>
        <IconeSetaBaixo tamanho={16} />
      </header>

      <div className={estilos.rolagem}>
        <h2 className={estilos.categoria}>
          <IconeSetaBaixo tamanho={12} />
          Salas no ar
        </h2>

        {carregando && linhas.length === 0 && <p className={estilos.nota}>Carregando salas…</p>}
        {Boolean(erro) && (
          <p className={estilos.nota} role="alert" data-tom="erro">
            {mensagemDoErro(erro)}
            {!noAr && ' Tentando de novo…'}
          </p>
        )}
        {!carregando && !erro && linhas.length === 0 && (
          <p className={estilos.nota}>Nenhuma sala no ar agora. Crie uma no + do trilho.</p>
        )}

        <ul className={estilos.lista} aria-label="Salas no ar">
          {linhas.map((linha) => {
            const atual = salaAtual?.slug === linha.slug
            const escolhida = atual && salaAtual.aMostra
            return (
              <li key={linha.slug} className={estilos.sala} data-escolhida={escolhida || undefined} data-atual={atual || undefined}>
                <div className={estilos.linhaDaSala}>
                  <button
                    type="button"
                    className={estilos.entrar}
                    aria-current={escolhida ? 'page' : undefined}
                    disabled={linha.cheia && !atual}
                    onClick={() => aoEscolher(linha.slug)}
                  >
                    <span className={estilos.iconeDaSala} aria-hidden="true">
                      <IconeSalaDeVoz tamanho={20} />
                      {linha.privada && (
                        <span className={estilos.cadeado}>
                          <IconeCadeado tamanho={10} />
                        </span>
                      )}
                    </span>
                    <span className={estilos.nomeDaSala}>{linha.nome}</span>
                    {linha.cheia && !atual && <span className={estilos.cheia}>cheia</span>}
                  </button>
                  {atual && aoAjustar && (
                    <button
                      type="button"
                      className={estilos.ajustar}
                      aria-label="Mudar nome ou visibilidade"
                      title="Mudar nome ou visibilidade"
                      onClick={aoAjustar}
                    >
                      <IconePreferencias tamanho={16} />
                    </button>
                  )}
                </div>
                {linha.pessoas.length > 0 && (
                  <ul className={estilos.pessoas} aria-label={`Quem está em ${linha.nome}`}>
                    {linha.pessoas.map((pessoa) => (
                      <PessoaDaSala
                        key={pessoa.chave}
                        pessoa={pessoa}
                        aoAssistir={aoAssistir && !(linha.cheia && !atual) ? () => aoAssistir(linha.slug, pessoa) : undefined}
                      />
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
        {rodape}
      </div>
    </div>
  )
}
