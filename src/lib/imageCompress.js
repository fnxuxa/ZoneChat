// src/lib/imageCompress.js
//
// Reduz fotos no cliente antes do upload (menos storage e, principalmente, menos egress
// a cada vez que alguem baixa a imagem). Fotos de celular de 3-8MB viram ~100-300KB.

const SKIP_BELOW_BYTES = 100 * 1024
// GIF animado ate esse tamanho e mantido; acima vira imagem estatica (1o frame).
// Um GIF de 5MB visto por 100 pessoas = 500MB de egress.
const GIF_KEEP_MAX_BYTES = 1024 * 1024

// Redimensiona para caber em maxDim e converte para WebP (fallback JPEG).
// Devolve o arquivo original se nao for imagem comprimivel, se ja for pequeno,
// se falhar ou se o resultado nao ficar menor.
export async function compressImageFile(file, { maxDim = 1080, quality = 0.75, flattenGif = false } = {}) {
  try {
    if (!file || !file.type?.startsWith('image/')) return file
    if (file.type === 'image/svg+xml') return file
    if (file.type === 'image/gif' && !flattenGif && file.size <= GIF_KEEP_MAX_BYTES) return file
    if (file.type !== 'image/gif' && file.size < SKIP_BELOW_BYTES) return file

    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height)
    bitmap.close?.()

    let type = 'image/webp'
    let blob = await new Promise((resolve) => canvas.toBlob(resolve, type, quality))
    if (!blob || blob.type !== type) {
      type = 'image/jpeg'
      blob = await new Promise((resolve) => canvas.toBlob(resolve, type, quality))
    }
    if (!blob || blob.size >= file.size) return file

    const ext = type === 'image/webp' ? 'webp' : 'jpg'
    const baseName = (file.name || 'image').replace(/\.[^.]+$/, '')
    return new File([blob], `${baseName}.${ext}`, { type, lastModified: Date.now() })
  } catch {
    return file
  }
}

// Avatar aparece pequeno (lista, chat, header): 384px sobra ate em tela retina.
export const AVATAR_COMPRESS = { maxDim: 384, quality: 0.78, flattenGif: true }
// Foto de slot do mapa: vira miniatura de 26px ou overlay pequeno no mapa.
export const MAP_PHOTO_COMPRESS = { maxDim: 720, quality: 0.72 }
