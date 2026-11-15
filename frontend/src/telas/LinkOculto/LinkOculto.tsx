import { useNavigate } from 'react-router-dom'
import { Botao } from '../../ui/Botao'
import { Dialogo } from '../../ui/Dialogo'
import { Inicio } from '../Inicio/Inicio'
import estilos from './LinkOculto.module.css'

/**
 * O endereço mascarado de uma Sala privada (ADR 0017, ADR 0024), aberto fora da aba que o
 * mascarou — alguém copiou a barra durante o compartilhamento. Ele não leva à Sala, e não deve
 * criar outra: só diz onde está o link de verdade, por cima do saguão.
 */
export function LinkOculto() {
  const navegar = useNavigate()
  const irAoSaguao = () => navegar('/', { replace: true })

  return (
    <>
      <Inicio />
      <Dialogo aberto titulo="Este endereço foi escondido" aoFechar={irAoSaguao}>
        <div className={estilos.corpo}>
          <p className={estilos.texto}>
            Ele aparecia na barra enquanto alguém compartilhava a tela de uma sala privada, e não abre a
            sala. Peça o convite a quem está nela: o botão <strong>Convidar</strong> copia o link certo.
          </p>
          <div className={estilos.acoes}>
            <Botao type="button" aparencia="primario" onClick={irAoSaguao}>
              Ir ao saguão
            </Botao>
          </div>
        </div>
      </Dialogo>
    </>
  )
}
