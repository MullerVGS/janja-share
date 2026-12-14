import { describe, expect, it } from 'vitest'
import {
  aceitaOferta,
  codecsDaDireta,
  ESPERA_DEPOIS_DE_FALHAR_MS,
  ESPERA_DEPOIS_DE_MUDAR_MS,
  ESPERA_DEPOIS_DE_RECUSA_MS,
  esperaDepoisDoFim,
  motivoParaRecusar,
  desempacotarDireta,
  empacotarDireta,
  parDaDireta,
  parEscolhido,
  somEmEstereo,
  TETO_DO_SOM_BPS,
  type MensagemDaDireta,
} from '../src/sala/direta'

function bytes(valor: unknown): Uint8Array {
  return new TextEncoder().encode(typeof valor === 'string' ? valor : JSON.stringify(valor))
}

describe('parDaDireta: com quem quem compartilha abre', () => {
  const sala = { telaNoAr: true, outras: ['bia'], esperas: new Map<string, number>() }

  it('com a Tela no ar e uma Pessoa só do outro lado, é ela', () => {
    expect(parDaDireta(sala, 0)).toBe('bia')
  })

  it('sem Tela no ar, ou com duas ou mais assistindo, fica no SFU', () => {
    expect(parDaDireta({ ...sala, telaNoAr: false }, 0)).toBeNull()
    expect(parDaDireta({ ...sala, outras: ['bia', 'caio'] }, 0)).toBeNull()
    expect(parDaDireta({ ...sala, outras: [] }, 0)).toBeNull()
  })

  it('o par que acabou de falhar espera a vez', () => {
    const esperas = new Map([['bia', 1_000]])
    expect(parDaDireta({ ...sala, esperas }, 999)).toBeNull()
    expect(parDaDireta({ ...sala, esperas }, 1_000)).toBe('bia')
  })

  it('a falha espera muito, a recusa um pouco, e a terceira Pessoa que eu vi entrar, nada', () => {
    expect(esperaDepoisDoFim('prazo', 'par')).toBe(ESPERA_DEPOIS_DE_FALHAR_MS)
    expect(esperaDepoisDoFim('caiu', 'eu')).toBe(ESPERA_DEPOIS_DE_FALHAR_MS)
    expect(esperaDepoisDoFim('recusa', 'par')).toBe(ESPERA_DEPOIS_DE_RECUSA_MS)
    expect(esperaDepoisDoFim('mudou', 'eu')).toBe(0)
    expect(esperaDepoisDoFim('mudou', 'par')).toBe(ESPERA_DEPOIS_DE_MUDAR_MS)
  })
})

describe('aceitaOferta: quem assiste confere antes de aceitar', () => {
  const vista = { temTela: true, querVer: true, outras: ['ana'] }

  it('aceita de quem tem Tela, quando só há essa Pessoa na Sala', () => {
    expect(aceitaOferta('ana', vista)).toBe(true)
  })

  it('não querer ver é recusa; a Tela que ainda não chegou daqui e gente a mais passam logo', () => {
    expect(motivoParaRecusar('ana', vista)).toBeNull()
    expect(motivoParaRecusar('ana', { ...vista, querVer: false })).toBe('recusa')
    expect(motivoParaRecusar('ana', { ...vista, temTela: false, querVer: false })).toBe('mudou')
    expect(motivoParaRecusar('ana', { ...vista, outras: ['ana', 'caio'] })).toBe('mudou')
  })

  it('recusa quem deixou de ver, quem não tem Tela e a Sala que daqui tem mais gente', () => {
    expect(aceitaOferta('ana', { ...vista, querVer: false })).toBe(false)
    expect(aceitaOferta('ana', { ...vista, temTela: false })).toBe(false)
    expect(aceitaOferta('ana', { ...vista, outras: ['ana', 'caio'] })).toBe(false)
    expect(aceitaOferta('caio', vista)).toBe(false)
  })
})

describe('o fio da conexão direta', () => {
  const mensagens: MensagemDaDireta[] = [
    { tipo: 'oferta', id: 'a1', sdp: 'v=0\r\n' },
    { tipo: 'resposta', id: 'a1', sdp: 'v=0\r\n' },
    { tipo: 'ice', id: 'a1', candidato: { candidate: 'candidate:1 1 udp 1 1.2.3.4 5 typ srflx', sdpMid: '0', sdpMLineIndex: 0 } },
    { tipo: 'pronto', id: 'a1' },
    { tipo: 'fim', id: 'a1', motivo: 'caiu' },
  ]

  it.each(mensagens)('$tipo vai e volta inteira', (mensagem) => {
    expect(desempacotarDireta(empacotarDireta(mensagem))).toEqual(mensagem)
  })

  it('recusa o que não é mensagem dela', () => {
    expect(desempacotarDireta(bytes('{{{'))).toBeNull()
    expect(desempacotarDireta(bytes(['oferta']))).toBeNull()
    expect(desempacotarDireta(bytes({ tipo: 'oferta', sdp: 'v=0' }))).toBeNull()
    expect(desempacotarDireta(bytes({ tipo: 'oferta', id: 'a', sdp: 7 }))).toBeNull()
    expect(desempacotarDireta(bytes({ tipo: 'oferta', id: 'a', sdp: 'x'.repeat(70_000) }))).toBeNull()
    expect(desempacotarDireta(bytes({ tipo: 'fim', id: 'a', motivo: 'porque sim' }))).toBeNull()
    expect(desempacotarDireta(bytes({ tipo: 'ice', id: 'a', candidato: {} }))).toBeNull()
    expect(desempacotarDireta(bytes({ tipo: 'chat', id: 'a' }))).toBeNull()
  })
})

describe('codecsDaDireta', () => {
  const capacidades = ['video/VP8', 'video/rtx', 'video/VP9', 'video/VP9', 'video/H264', 'video/AV1', 'video/red', 'video/ulpfec'].map(
    (mimeType) => ({ mimeType }),
  )

  it('põe o codec da Tela na frente, VP8 de reserva e os auxiliares; o resto sai', () => {
    expect(codecsDaDireta(capacidades, 'video/VP9').map((c) => c.mimeType)).toEqual([
      'video/VP9',
      'video/VP9',
      'video/VP8',
      'video/rtx',
      'video/red',
      'video/ulpfec',
    ])
  })

  it('com VP8 na Tela, não repete a reserva', () => {
    expect(codecsDaDireta(capacidades, 'video/VP8').map((c) => c.mimeType)).toEqual([
      'video/VP8',
      'video/rtx',
      'video/red',
      'video/ulpfec',
    ])
  })
})

describe('somEmEstereo', () => {
  const sdp = ['m=audio 9 UDP/TLS/RTP/SAVPF 111 63', 'a=rtpmap:111 opus/48000/2', 'a=fmtp:111 minptime=10;useinbandfec=1', 'a=rtpmap:63 red/48000/2', 'a=fmtp:63 111/111', ''].join('\r\n')

  it('anuncia estéreo e folga de bitrate no Opus, e só nele', () => {
    const linhas = somEmEstereo(sdp).split('\r\n')
    expect(linhas[2]).toBe(`a=fmtp:111 minptime=10;useinbandfec=1;stereo=1;sprop-stereo=1;maxaveragebitrate=${TETO_DO_SOM_BPS}`)
    expect(linhas[4]).toBe('a=fmtp:63 111/111')
  })

  it('não repete o que já está lá', () => {
    expect(somEmEstereo(somEmEstereo(sdp))).toBe(somEmEstereo(sdp))
  })
})

describe('parEscolhido', () => {
  it('lê o par que o ICE escolheu', () => {
    const relatorio = new Map<string, Record<string, unknown>>([
      ['T', { type: 'transport', id: 'T', selectedCandidatePairId: 'P' }],
      ['P', { type: 'candidate-pair', id: 'P', localCandidateId: 'L', remoteCandidateId: 'R' }],
      ['L', { type: 'local-candidate', id: 'L', candidateType: 'srflx', protocol: 'udp' }],
      ['R', { type: 'remote-candidate', id: 'R', candidateType: 'prflx' }],
    ]) as unknown as RTCStatsReport
    expect(parEscolhido(relatorio)).toEqual({ local: 'srflx', remoto: 'prflx', protocolo: 'udp' })
  })

  it('sem par escolhido, nada', () => {
    expect(parEscolhido(new Map() as unknown as RTCStatsReport)).toEqual({ local: null, remoto: null, protocolo: null })
  })
})
