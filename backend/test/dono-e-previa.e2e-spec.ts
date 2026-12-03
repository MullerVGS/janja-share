import { INestApplication } from '@nestjs/common'
import { TokenVerifier } from 'livekit-server-sdk'
import request from 'supertest'
import { hashDaChave } from '../src/salas/dono'
import { SalaNoSfu } from '../src/shared/livekit/livekit-room.provider'
import { LivekitRoomProviderFalso } from './salas-fake'
import { criarApp } from './helpers'

let proximoIp = 1
function ipDeTeste(): string {
  proximoIp += 1
  return `10.2.0.${proximoIp}`
}

async function atributosDoToken(token: string): Promise<Record<string, string> | undefined> {
  const claims = await new TokenVerifier(process.env.LIVEKIT_API_KEY!, process.env.LIVEKIT_API_SECRET!).verify(token)
  return claims.attributes
}

/** Um JPEG mínimo de verdade não é preciso: o servidor só confere o começo e o tamanho. */
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9])

interface Entrada {
  token: string
  identidade: string
  slug: string
  dono: boolean
  chaveDeDono?: string
}

describe('dono da Sala e prévia da Tela (ADR 0026)', () => {
  let app: INestApplication
  let sfu: LivekitRoomProviderFalso

  beforeAll(async () => {
    sfu = new LivekitRoomProviderFalso()
    app = await criarApp({ roomProvider: sfu })
  })

  afterAll(async () => {
    await app.close()
  })

  beforeEach(() => {
    sfu.salasAtuais = []
    sfu.presentes = {}
    sfu.metadataGravado = {}
    sfu.removidos = {}
    sfu.deveFalhar = false
  })

  const servidor = () => app.getHttpServer()

  async function criar(corpo: Record<string, unknown> = {}): Promise<Entrada> {
    const res = await request(servidor()).post('/api/salas').set('X-Forwarded-For', ipDeTeste()).send({ seuNome: 'Ana', ...corpo }).expect(201)
    return res.body as Entrada
  }

  async function entrar(slug: string, corpo: Record<string, unknown> = {}): Promise<Entrada> {
    const res = await request(servidor())
      .post(`/api/salas/${slug}/entrar`)
      .set('X-Forwarded-For', ipDeTeste())
      .send({ seuNome: 'Bea', ...corpo })
      .expect(200)
    return res.body as Entrada
  }

  function nomeNoSfuDe(slug: string): string {
    return sfu.salasAtuais.find((s) => s.slug === slug)!.nomeNoSfu
  }

  /** Põe as Pessoas dentro da Sala no SFU, com as identidades dos tokens. */
  function dentro(slug: string, ...pessoas: { identidade: string; nome: string; publicandoTela?: boolean }[]) {
    sfu.presentes[nomeNoSfuDe(slug)] = pessoas.map((p) => ({ publicandoTela: false, ...p }))
    const sala = sfu.salasAtuais.find((s) => s.slug === slug)!
    sala.pessoas = pessoas.map((p) => p.nome)
    sala.presentes = pessoas.map((p) => ({
      identidade: p.identidade,
      nome: p.nome,
      aoVivo: p.publicandoTela === true,
      microfoneAberto: false,
    }))
  }

  describe('quem é o dono', () => {
    it('quem cria é o dono: a chave vai para o navegador, o hash para o metadata, o atributo para o token', async () => {
      const ana = await criar({ nome: 'Jogatina' })

      expect(ana.dono).toBe(true)
      expect(ana.chaveDeDono).toEqual(expect.any(String))
      expect(sfu.salasAtuais[0]!.dono).toBe(hashDaChave(ana.chaveDeDono!))
      expect(await atributosDoToken(ana.token)).toEqual({ dono: '1' })
    })

    it('quem entra sem a chave não é dono; com a chave, é', async () => {
      const ana = await criar({ nome: 'Jogatina' })

      const bea = await entrar('jogatina')
      expect(bea.dono).toBe(false)
      expect(bea.chaveDeDono).toBeUndefined()
      expect(await atributosDoToken(bea.token)).toBeUndefined()

      const anaDeNovo = await entrar('jogatina', { seuNome: 'Ana', chaveDeDono: ana.chaveDeDono })
      expect(anaDeNovo.dono).toBe(true)
      expect(anaDeNovo.chaveDeDono).toBeUndefined()

      expect((await entrar('jogatina', { chaveDeDono: 'chute' })).dono).toBe(false)
    })

    it('quem traz a Sala de volta pelo link é o dono da encarnação nova; com a chave antiga, ela continua valendo', async () => {
      const semChave = await entrar('lua-cheia')
      expect(semChave.dono).toBe(true)
      expect(semChave.chaveDeDono).toEqual(expect.any(String))

      sfu.salasAtuais = []
      const comChave = await entrar('lua-cheia', { chaveDeDono: semChave.chaveDeDono })
      expect(comChave.dono).toBe(true)
      expect(comChave.chaveDeDono).toBeUndefined()
      expect(sfu.salasAtuais[0]!.dono).toBe(hashDaChave(semChave.chaveDeDono!))
    })

    it('a encarnação de antes do dono ganha um quando alguém a acorda vazia, e só um', async () => {
      const antiga: SalaNoSfu = { slug: 'antiga', nomeNoSfu: 'antiga-x1', nome: 'antiga', fixa: true, pessoas: [], telasNoAr: 0, cheia: false }
      sfu.salasAtuais = [antiga]

      const [primeira, segunda] = await Promise.all([entrar('antiga'), entrar('antiga')])

      expect([primeira.dono, segunda.dono].sort()).toEqual([false, true])
      const dona = primeira.dono ? primeira : segunda
      expect(sfu.salasAtuais[0]!.dono).toBe(hashDaChave(dona.chaveDeDono!))
    })

    it('com gente dentro, a encarnação sem dono continua sem dono', async () => {
      sfu.salasAtuais = [
        { slug: 'cheia-de-gente', nomeNoSfu: 'cheia-de-gente-x1', nome: 'cheia de gente', pessoas: ['Cid'], telasNoAr: 0, cheia: false },
      ]

      const bea = await entrar('cheia-de-gente')

      expect(bea.dono).toBe(false)
      expect(sfu.salasAtuais[0]!.dono).toBeUndefined()
    })
  })

  describe('POST /api/salas/:slug/remover', () => {
    function remover(slug: string, token: string | null, identidade: unknown) {
      const pedido = request(servidor()).post(`/api/salas/${slug}/remover`).set('X-Forwarded-For', ipDeTeste())
      if (token) pedido.set('Authorization', `Bearer ${token}`)
      return pedido.send({ identidade })
    }

    async function anaEBea() {
      const ana = await criar({ nome: 'Jogatina' })
      const bea = await entrar('jogatina')
      dentro('jogatina', { identidade: ana.identidade, nome: 'Ana' }, { identidade: bea.identidade, nome: 'Bea' })
      return { ana, bea }
    }

    it('o dono tira alguém da Sala: 204, e o SFU remove aquela identidade', async () => {
      const { ana, bea } = await anaEBea()

      await remover('jogatina', ana.token, bea.identidade).expect(204)

      expect(sfu.removidos[nomeNoSfuDe('jogatina')]).toEqual([bea.identidade])
    })

    it('quem não é dono: 403 nao_e_dono, e ninguém sai', async () => {
      const { ana, bea } = await anaEBea()

      const res = await remover('jogatina', bea.token, ana.identidade).expect(403)

      expect(res.body).toEqual({ erro: 'nao_e_dono' })
      expect(sfu.removidos).toEqual({})
    })

    it('sem token ou fora da Sala: 403 fora_da_sala', async () => {
      const { ana, bea } = await anaEBea()

      expect((await remover('jogatina', null, bea.identidade).expect(403)).body).toEqual({ erro: 'fora_da_sala' })
      dentro('jogatina', { identidade: bea.identidade, nome: 'Bea' })
      expect((await remover('jogatina', ana.token, bea.identidade).expect(403)).body).toEqual({ erro: 'fora_da_sala' })
    })

    it('quem não está na Sala, ou o próprio dono: 404 pessoa_nao_esta', async () => {
      const { ana } = await anaEBea()

      expect((await remover('jogatina', ana.token, 'ninguem-000000').expect(404)).body).toEqual({ erro: 'pessoa_nao_esta' })
      expect((await remover('jogatina', ana.token, ana.identidade).expect(404)).body).toEqual({ erro: 'pessoa_nao_esta' })
      expect((await remover('jogatina', ana.token, 42).expect(404)).body).toEqual({ erro: 'pessoa_nao_esta' })
    })
  })

  describe('prévia da Tela', () => {
    function enviar(slug: string, token: string | null, imagem: unknown) {
      const pedido = request(servidor()).put(`/api/salas/${slug}/previa`).set('X-Forwarded-For', ipDeTeste())
      if (token) pedido.set('Authorization', `Bearer ${token}`)
      return pedido.send({ imagem })
    }

    async function anaNoAr(corpo: Record<string, unknown> = {}) {
      const ana = await criar({ nome: 'Jogatina', ...corpo })
      dentro(ana.slug, { identidade: ana.identidade, nome: 'Ana', publicandoTela: true })
      return ana
    }

    async function previaNaLista(): Promise<string | undefined> {
      const res = await request(servidor()).get('/api/salas').expect(200)
      const [sala] = res.body as { presentes: { previa?: string }[] }[]
      return sala?.presentes[0]?.previa
    }

    it('quem está no ar numa Sala pública manda a foto; a lista dá o id, e o id dá o JPEG', async () => {
      const ana = await anaNoAr()

      await enviar('jogatina', ana.token, JPEG.toString('base64')).expect(204)

      const id = await previaNaLista()
      expect(id).toEqual(expect.any(String))
      const foto = await request(servidor()).get(`/api/previas/${id}`).expect(200)
      expect(foto.headers['content-type']).toBe('image/jpeg')
      expect(Buffer.from(foto.body as Buffer)).toEqual(JPEG)
    })

    it('a lista não devolve a identidade de ninguém', async () => {
      const ana = await anaNoAr()
      await enviar('jogatina', ana.token, JPEG.toString('base64')).expect(204)

      const res = await request(servidor()).get('/api/salas').expect(200)

      expect(JSON.stringify(res.body)).not.toContain(ana.identidade)
    })

    it('foto nova troca o id, e o id velho deixa de servir', async () => {
      const ana = await anaNoAr()
      await enviar('jogatina', ana.token, JPEG.toString('base64')).expect(204)
      const primeira = await previaNaLista()

      await enviar('jogatina', ana.token, JPEG.toString('base64')).expect(204)

      const segunda = await previaNaLista()
      expect(segunda).not.toBe(primeira)
      await request(servidor()).get(`/api/previas/${primeira}`).expect(404)
    })

    it('Sala privada e quem não está no ar: 403 sem_previa', async () => {
      const privada = await anaNoAr({ privada: true })
      expect((await enviar(privada.slug, privada.token, JPEG.toString('base64')).expect(403)).body).toEqual({ erro: 'sem_previa' })

      const bea = await entrar('jogatina-dois', { seuNome: 'Bea' })
      dentro('jogatina-dois', { identidade: bea.identidade, nome: 'Bea' })
      expect((await enviar('jogatina-dois', bea.token, JPEG.toString('base64')).expect(403)).body).toEqual({ erro: 'sem_previa' })
    })

    it('o que não é JPEG, ou passa de 64 KB: 400 previa_invalida', async () => {
      const ana = await anaNoAr()

      await enviar('jogatina', ana.token, Buffer.from('<svg/>').toString('base64')).expect(400)
      const grande = Buffer.concat([JPEG, Buffer.alloc(64 * 1024)])
      expect((await enviar('jogatina', ana.token, grande.toString('base64')).expect(400)).body).toEqual({ erro: 'previa_invalida' })
      await enviar('jogatina', ana.token, 7).expect(400)
    })

    it('a Sala que vira privada leva as prévias junto', async () => {
      const ana = await anaNoAr()
      await enviar('jogatina', ana.token, JPEG.toString('base64')).expect(204)
      const id = await previaNaLista()

      await request(servidor())
        .patch('/api/salas/jogatina')
        .set('X-Forwarded-For', ipDeTeste())
        .set('Authorization', `Bearer ${ana.token}`)
        .send({ privada: true })
        .expect(200)

      await request(servidor()).get(`/api/previas/${id}`).expect(404)
    })
  })
})
