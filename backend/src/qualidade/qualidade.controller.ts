import { Body, Controller, HttpCode, Logger, Post, Req } from '@nestjs/common'
import { Request } from 'express'
import { Freio } from '../shared/freio'
import { ipDoPedido } from '../shared/ip'
import { lerResumo } from './resumo'

/** Um resumo por minuto por Tela vista; o freio só segura quem manda em laço. */
const LIMITE_POR_MINUTO = 60

@Controller('qualidade')
export class QualidadeController {
  private readonly log = new Logger('Qualidade')

  constructor(private readonly freio: Freio) {}

  /** Sempre 204: o registro é bônus, e quem manda não tem o que fazer com um erro. */
  @Post()
  @HttpCode(204)
  registrar(@Body() corpo: unknown, @Req() req: Request): void {
    if (!this.freio.permite(`qualidade:${ipDoPedido(req)}`, LIMITE_POR_MINUTO, 60_000)) return
    const resumo = lerResumo(corpo)
    if (resumo) this.log.log(JSON.stringify(resumo))
  }
}
