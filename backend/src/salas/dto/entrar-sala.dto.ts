import { IsOptional, IsString, MaxLength } from 'class-validator'

/** Ver o comentário de CriarSalaDto — `seuNome` fica solto de propósito. */
export class EntrarSalaDto {
  @IsOptional() seuNome?: unknown
  /**
   * O nome que este navegador lembra da Sala. Só pesa se ela não estiver no SFU, e só vale se
   * gerar o slug do link (ver `salaPeloSlug`).
   */
  @IsOptional() @IsString() @MaxLength(40) nomeDaSala?: string
  /** A chave de dono que este navegador guarda para o slug (ADR 0026). */
  @IsOptional() @IsString() @MaxLength(64) chaveDeDono?: string
}
