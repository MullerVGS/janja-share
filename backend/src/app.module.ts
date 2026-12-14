import { Module } from '@nestjs/common'
import { ConfigController } from './config/config.controller'
import { DiretaController } from './direta/direta.controller'
import { QualidadeController } from './qualidade/qualidade.controller'
import { Freio } from './shared/freio'
import { SalasModule } from './salas/salas.module'

@Module({
  imports: [SalasModule],
  controllers: [ConfigController, DiretaController, QualidadeController],
  // O freio dos registros (conexão direta e qualidade) é deles: não divide janela com criar e entrar.
  providers: [{ provide: Freio, useFactory: () => new Freio() }],
})
export class AppModule {}
