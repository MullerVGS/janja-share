import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common'
import { Response } from 'express'
import { PreviasDasTelas } from '../previas'

@Controller('previas')
export class PreviasController {
  constructor(private readonly previas: PreviasDasTelas) {}

  /**
   * A foto pelo `id` que a listagem deu (ADR 0026). Cada foto tem `id` próprio, então o cache
   * nunca serve uma foto velha no lugar da nova; ele só dura o que a prévia vale.
   */
  @Get(':id')
  foto(@Param('id') id: string, @Res() res: Response): void {
    const jpeg = this.previas.foto(id)
    if (!jpeg) throw new NotFoundException()
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=90' }).send(jpeg)
  }
}
