import { useEffect, useRef, useState } from 'react'
import { ErroDaApi, mensagemDoErro } from '../../api/cliente'
import { LIMITE_DO_NOME, type Credenciais } from '../../api/salas'
import { gravarPreferencias, lerPreferencias } from '../../preferencias'
import { useEntradaNaSala } from '../../sala/useEntradaNaSala'
import { palpiteDoSlug } from '../../salas/link'
import { salaLembrada } from '../../salas/suasSalas'
import { Aviso } from '../../ui/Aviso'
import { Botao } from '../../ui/Botao'
import { Campo } from '../../ui/Campo'
import { Dialogo } from '../../ui/Dialogo'
import estilos from './EntradaDaSala.module.css'

interface Props {
  slug: string
  aoEntrar(credenciais: Credenciais): void
  aoVoltar(): void
}

/**
 * Porta para quem abriu o link em outra aba ou navegador e ainda não tem o passe da Sala.
 *
 * O link é a identidade (ADR 0013): com o nome da pessoa já guardado neste navegador, a entrada
 * é direta, sem formulário. O formulário fica para quem nunca deu nome — e para quando a
 * entrada direta esbarra num erro que a pessoa pode tentar de novo. A Sala que não está no ar
 * volta pelo próprio link (ADR 0024), com o nome que "Suas salas" lembra, se lembra.
 */
export function EntradaDaSala({ slug, aoEntrar, aoVoltar }: Props) {
  const [lembrada] = useState(() => salaLembrada(slug))
  const sala = lembrada ? { nome: lembrada.nome, privada: lembrada.privada } : palpiteDoSlug(slug)
  const [meuNome] = useState(() => lerPreferencias().nome)
  const direta = meuNome.trim() !== ''
  const entrada = useEntradaNaSala({
    slug,
    nomeDaSala: lembrada?.nome,
    meuNome,
    nomeSempreEditavel: true,
    aoDefinirNome: (nome) => gravarPreferencias({ nome }),
    aoEntrar,
  })

  // Uma tentativa só por montagem, mesmo com o efeito rodando duas vezes no StrictMode.
  const tentou = useRef(false)
  useEffect(() => {
    if (!direta || tentou.current) return
    tentou.current = true
    void entrada.enviar()
  }, [])

  const codigo = entrada.erro instanceof ErroDaApi ? entrada.erro.codigo : null

  if (codigo === 'sala_nao_existe') {
    return (
      <Dialogo aberto titulo="Este link não abre a sala" aoFechar={aoVoltar}>
        <div className={estilos.formulario}>
          <p className={estilos.contexto}>
            O endereço chegou alterado ou incompleto. Peça o convite de novo a quem está na sala.
          </p>
          <div className={estilos.acoes}>
            <Botao type="button" aparencia="primario" onClick={aoVoltar}>
              Voltar ao saguão
            </Botao>
          </div>
        </div>
      </Dialogo>
    )
  }

  // Entrada direta em andamento: nada a perguntar, só a espera e a saída.
  if (direta && entrada.erro === null) {
    return (
      <Dialogo aberto titulo="Entrando na sala" aoFechar={aoVoltar}>
        <div className={estilos.formulario}>
          <p className={estilos.contexto} role="status">
            Entrando em <strong>{sala.nome}</strong> como <strong>{meuNome.trim()}</strong>…
          </p>
          <div className={estilos.acoes}>
            <Botao type="button" aparencia="fantasma" onClick={aoVoltar}>
              Voltar ao saguão
            </Botao>
          </div>
        </div>
      </Dialogo>
    )
  }

  return (
    <Dialogo aberto titulo="Entrar na sala" aoFechar={aoVoltar}>
      <form className={estilos.formulario} onSubmit={entrada.enviar} noValidate>
        <p className={estilos.contexto}>
          Você recebeu um link para <strong>#{slug}</strong>. Escolha como os outros vão te ver.
        </p>
        {entrada.erro !== null && <Aviso tom="erro">{mensagemDoErro(entrada.erro)}</Aviso>}
        <Campo
          rotulo="Seu nome"
          autoFocus
          maxLength={LIMITE_DO_NOME}
          placeholder="como os outros vão te ver"
          value={entrada.nomeLocal}
          onChange={(evento) => entrada.setNomeLocal(evento.target.value)}
        />
        <div className={estilos.acoes}>
          <Botao type="button" aparencia="fantasma" disabled={entrada.enviando} onClick={aoVoltar}>
            Voltar ao saguão
          </Botao>
          <Botao
            type="submit"
            aparencia="primario"
            ocupado={entrada.enviando}
            disabled={!entrada.podeEntrar}
          >
            {entrada.enviando ? 'entrando…' : 'Entrar'}
          </Botao>
        </div>
      </form>
    </Dialogo>
  )
}
