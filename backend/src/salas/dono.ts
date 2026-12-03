import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

/** Uma chave de dono e o hash que vai para o metadata da encarnação (ADR 0026). */
export interface ChaveDeDono {
  chave: string
  hash: string
}

/** 16 bytes: ninguém adivinha, e cabe folgado no `localStorage`. */
const TAMANHO_DA_CHAVE = 16
/** Chave que não pode ter saído de `gerarChaveDeDono` nem merece um hash. */
const LIMITE_DA_CHAVE = 64

export function hashDaChave(chave: string): string {
  return createHash('sha256').update(chave).digest('hex')
}

export function gerarChaveDeDono(): ChaveDeDono {
  const chave = randomBytes(TAMANHO_DA_CHAVE).toString('base64url')
  return { chave, hash: hashDaChave(chave) }
}

/** A chave que o navegador mandou, se for uma chave plausível; qualquer outra coisa é nenhuma. */
export function chaveRecebida(valor: unknown): string | null {
  return typeof valor === 'string' && valor !== '' && valor.length <= LIMITE_DA_CHAVE ? valor : null
}

/** A chave abre esta encarnação: ela tem dono, e o hash confere. */
export function ehDono(chave: string | null, hashDoDono: string | undefined): boolean {
  if (!chave || !hashDoDono) return false
  const recebido = Buffer.from(hashDaChave(chave), 'hex')
  const guardado = Buffer.from(hashDoDono, 'hex')
  return recebido.length === guardado.length && timingSafeEqual(recebido, guardado)
}
