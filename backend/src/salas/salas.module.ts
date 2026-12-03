import { Module } from '@nestjs/common'
import { LivekitRoomProvider } from '../shared/livekit/livekit-room.provider'
import { LivekitTokenProvider } from '../shared/livekit/livekit-token.provider'
import { Freio } from '../shared/freio'
import { PreviasController } from './controllers/previas.controller'
import { SalasController } from './controllers/salas.controller'
import { PreviasDasTelas } from './previas'
import { AjustarSalaUseCase } from './useCases/ajustarSala/AjustarSalaUseCase'
import { CriarSalaUseCase } from './useCases/criarSala/CriarSalaUseCase'
import { EntrarNaSalaUseCase } from './useCases/entrarNaSala/EntrarNaSalaUseCase'
import { EnviarPreviaUseCase } from './useCases/enviarPrevia/EnviarPreviaUseCase'
import { ListarSalasUseCase } from './useCases/listarSalas/ListarSalasUseCase'
import { RemoverDaSalaUseCase } from './useCases/removerDaSala/RemoverDaSalaUseCase'
import { SugerirNomeDeSalaUseCase } from './useCases/sugerirNomeDeSala/SugerirNomeDeSalaUseCase'

@Module({
  controllers: [SalasController, PreviasController],
  providers: [
    LivekitRoomProvider,
    LivekitTokenProvider,
    // useFactory (não a classe direto): o construtor de Freio tem um parâmetro de tipo função
    // (o relógio injetado) que o Nest tentaria resolver por DI e nunca vai achar provider para
    // — useFactory chama `new Freio()` sem passar pelo reflection de construtor.
    { provide: Freio, useFactory: () => new Freio() },
    // Mesmo motivo: o relógio do construtor.
    { provide: PreviasDasTelas, useFactory: () => new PreviasDasTelas() },
    ListarSalasUseCase,
    SugerirNomeDeSalaUseCase,
    CriarSalaUseCase,
    EntrarNaSalaUseCase,
    AjustarSalaUseCase,
    RemoverDaSalaUseCase,
    EnviarPreviaUseCase,
  ],
})
export class SalasModule {}
