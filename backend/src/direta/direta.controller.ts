import { Body, Controller, HttpCode, Logger, Post, Req } from '@nestjs/common'
import { Request } from 'express'
import { Freio } from '../shared/freio'
import { ipDoPedido } from '../shared/ip'
import { lerRegistro } from './registro'

/** Uma aba manda poucas linhas por Sala; o freio só segura quem manda em laço. */
const LIMITE_POR_MINUTO = 30

@Controller('direta')
export class DiretaController {
  private readonly log = new Logger('ConexaoDireta')

  constructor(private readonly freio: Freio) {}

  /** Sempre 204: o registro é bônus, e quem manda não tem o que fazer com um erro. */
  @Post()
  @HttpCode(204)
  registrar(@Body() corpo: unknown, @Req() req: Request): void {
    if (!this.freio.permite(`direta:${ipDoPedido(req)}`, LIMITE_POR_MINUTO, 60_000)) return
    const registro = lerRegistro(corpo)
    if (registro) this.log.log(JSON.stringify(registro))
  }
}
