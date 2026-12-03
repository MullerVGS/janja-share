import { IsOptional } from 'class-validator'

/** `identidade` solta: o use case decide, e qualquer coisa que não seja uma Pessoa da Sala é `pessoa_nao_esta`. */
export class RemoverDaSalaDto {
  @IsOptional() identidade?: unknown
}
