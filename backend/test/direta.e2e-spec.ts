import { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { criarApp } from './helpers'

describe('POST /api/direta', () => {
  let app: INestApplication

  beforeAll(async () => {
    app = await criarApp()
  })

  afterAll(async () => {
    await app.close()
  })

  it('responde 204 com registro válido ou não — o registro é bônus', async () => {
    await request(app.getHttpServer()).post('/api/direta').send({ resultado: 'fechou', local: 'srflx' }).expect(204)
    await request(app.getHttpServer()).post('/api/direta').send({ qualquer: 'coisa' }).expect(204)
  })
})
