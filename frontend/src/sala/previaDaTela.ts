import { CriticalTimers, Track, type Room } from 'livekit-client'
import { useEffect } from 'react'
import { enviarPrevia } from '../api/salas'

/** Uma foto a cada 30 s: o saguão a mostra por 90 s, então dois envios perdidos ainda não a apagam. */
export const INTERVALO_DA_PREVIA_MS = 30_000
/** A primeira sai logo, mas depois de a Tela ter quadros de verdade. */
const PRIMEIRA_PREVIA_MS = 3_000
/** Largura da foto: nítida na coluna, leve no envio. */
const LARGURA_DA_PREVIA = 480
/** O servidor aceita até 64 KB; acima disto a foto sai de novo, com menos qualidade. */
const TETO_DA_FOTO = 60 * 1024

/** O `grabFrame` do Chrome, que a DOM do TypeScript ainda não declara. */
interface CapturaDeImagem {
  grabFrame(): Promise<ImageBitmap>
}
type ConstrutorDaCaptura = new (faixa: MediaStreamTrack) => CapturaDeImagem

/**
 * Um quadro da faixa, em JPEG base64. O `ImageCapture` pega o quadro direto da faixa, inclusive
 * com a aba escondida (o normal de quem compartilha outra janela); sem ele, um `<video>` fora da
 * página faz o mesmo papel.
 */
export async function fotografar(faixa: MediaStreamTrack): Promise<string | null> {
  const quadro = await quadroDaFaixa(faixa)
  if (!quadro) return null
  const { largura, altura, desenhar, liberar } = quadro
  try {
    if (largura === 0 || altura === 0) return null
    const escala = Math.min(1, LARGURA_DA_PREVIA / largura)
    const tela = document.createElement('canvas')
    tela.width = Math.round(largura * escala)
    tela.height = Math.round(altura * escala)
    const contexto = tela.getContext('2d')
    if (!contexto) return null
    desenhar(contexto, tela.width, tela.height)
    let foto = await jpeg(tela, 0.7)
    if (foto && foto.size > TETO_DA_FOTO) foto = await jpeg(tela, 0.45)
    if (!foto || foto.size > TETO_DA_FOTO) return null
    return emBase64(new Uint8Array(await foto.arrayBuffer()))
  } finally {
    liberar()
  }
}

interface Quadro {
  largura: number
  altura: number
  desenhar(contexto: CanvasRenderingContext2D, largura: number, altura: number): void
  liberar(): void
}

async function quadroDaFaixa(faixa: MediaStreamTrack): Promise<Quadro | null> {
  const Captura = (globalThis as unknown as { ImageCapture?: ConstrutorDaCaptura }).ImageCapture
  if (Captura) {
    try {
      const bitmap = await new Captura(faixa).grabFrame()
      return {
        largura: bitmap.width,
        altura: bitmap.height,
        desenhar: (contexto, largura, altura) => contexto.drawImage(bitmap, 0, 0, largura, altura),
        liberar: () => bitmap.close(),
      }
    } catch {
      // Cai no `<video>`: o grabFrame falha às vezes logo depois de trocar a fonte.
    }
  }
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = new MediaStream([faixa])
  try {
    await video.play()
    if (video.readyState < 2) {
      await new Promise<void>((pronto, falhou) => {
        video.addEventListener('loadeddata', () => pronto(), { once: true })
        CriticalTimers.setTimeout(() => falhou(new Error('sem quadro')), 2_000)
      })
    }
  } catch {
    video.srcObject = null
    return null
  }
  return {
    largura: video.videoWidth,
    altura: video.videoHeight,
    desenhar: (contexto, largura, altura) => contexto.drawImage(video, 0, 0, largura, altura),
    liberar: () => {
      video.pause()
      video.srcObject = null
    },
  }
}

function jpeg(tela: HTMLCanvasElement, qualidade: number): Promise<Blob | null> {
  return new Promise((pronto) => tela.toBlob(pronto, 'image/jpeg', qualidade))
}

function emBase64(bytes: Uint8Array): string {
  let binario = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binario)
}

interface OpcoesDaPrevia {
  /** A Tela desta Pessoa está no ar, numa Sala pública e conectada. */
  ativa: boolean
  slug: string
  token: string
}

/**
 * Quem compartilha numa Sala pública manda, a cada 30 s, uma foto da própria Tela para o saguão
 * (ADR 0026). Não há como desligar: a Sala pública mostra o que passa nela; quem não quer isso
 * faz a Sala privada. No relógio do worker, porque a aba de quem compartilha costuma estar
 * escondida, e o `setTimeout` da página ali anda uma vez por minuto.
 */
export function usePreviaDaTela(sala: Room | null, { ativa, slug, token }: OpcoesDaPrevia): void {
  useEffect(() => {
    if (!sala || !ativa) return
    let vivo = true
    let espera: ReturnType<typeof setTimeout> | undefined

    const tirar = async () => {
      const faixa = sala.localParticipant.getTrackPublication(Track.Source.ScreenShare)?.track?.mediaStreamTrack
      if (faixa && faixa.readyState === 'live') {
        const foto = await fotografar(faixa).catch(() => null)
        // Prévia que não chega não é problema de ninguém na Sala: a próxima tenta de novo.
        if (vivo && foto) await enviarPrevia(slug, foto, token).catch(() => undefined)
      }
      if (vivo) espera = CriticalTimers.setTimeout(() => void tirar(), INTERVALO_DA_PREVIA_MS)
    }
    espera = CriticalTimers.setTimeout(() => void tirar(), PRIMEIRA_PREVIA_MS)

    return () => {
      vivo = false
      if (espera !== undefined) CriticalTimers.clearTimeout(espera)
    }
  }, [sala, ativa, slug, token])
}
