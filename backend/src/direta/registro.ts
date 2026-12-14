/**
 * O registro da conexão direta (ADR 0027): uma linha por tentativa, sem nome, sem Sala e sem
 * endereço — só o desfecho e o caminho que o ICE escolheu. É o que responde quantas Salas de
 * duas fecham direto, e portanto quanto sai do servidor.
 */

const RESULTADOS = ['fechou', 'nao-fechou', 'encerrou'] as const
const MOTIVOS = ['mudou', 'prazo', 'caiu'] as const
const CANDIDATOS = ['host', 'srflx', 'prflx', 'relay'] as const
const PROTOCOLOS = ['udp', 'tcp'] as const
const ESTADOS_DO_ICE = ['new', 'checking', 'connected', 'completed', 'failed', 'disconnected', 'closed'] as const

export interface RegistroDaDireta {
  resultado: (typeof RESULTADOS)[number]
  motivo?: (typeof MOTIVOS)[number]
  local?: (typeof CANDIDATOS)[number]
  remoto?: (typeof CANDIDATOS)[number]
  protocolo?: (typeof PROTOCOLOS)[number]
  ice?: (typeof ESTADOS_DO_ICE)[number]
  ms?: number
  segundos?: number
}

function um<T extends string>(lista: readonly T[], valor: unknown): T | undefined {
  return lista.find((item) => item === valor)
}

function inteiro(valor: unknown, teto: number): number | undefined {
  return typeof valor === 'number' && Number.isFinite(valor) && valor >= 0 ? Math.min(Math.round(valor), teto) : undefined
}

/** Só passa o que é da lista: texto livre vindo do navegador não entra no log. */
export function lerRegistro(corpo: unknown): RegistroDaDireta | null {
  if (corpo === null || typeof corpo !== 'object' || Array.isArray(corpo)) return null
  const campo = corpo as Record<string, unknown>
  const resultado = um(RESULTADOS, campo.resultado)
  if (!resultado) return null
  const registro: RegistroDaDireta = { resultado }
  const opcionais = {
    motivo: um(MOTIVOS, campo.motivo),
    local: um(CANDIDATOS, campo.local),
    remoto: um(CANDIDATOS, campo.remoto),
    protocolo: um(PROTOCOLOS, campo.protocolo),
    ice: um(ESTADOS_DO_ICE, campo.ice),
    ms: inteiro(campo.ms, 600_000),
    segundos: inteiro(campo.segundos, 7 * 24 * 3600),
  }
  for (const [chave, valor] of Object.entries(opcionais)) {
    if (valor !== undefined) Object.assign(registro, { [chave]: valor })
  }
  return registro
}
