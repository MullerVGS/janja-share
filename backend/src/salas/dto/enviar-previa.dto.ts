import { IsOptional } from 'class-validator'

/** `imagem` solta: o use case confere que é um JPEG em base64 e responde `previa_invalida`. */
export class EnviarPreviaDto {
  @IsOptional() imagem?: unknown
}
