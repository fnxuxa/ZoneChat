// src/lib/nsfwCheck.js
//
// Deteccao de imagem +18 no navegador (nsfwjs, MobileNetV2). Carrega sob demanda:
// o modelo so e baixado quando alguem escolhe uma imagem para postar.
// Roda no cliente, entao e uma barreira de UX (marca +18 e borra); nao substitui
// denuncia/moderacao.

let modelPromise = null

function loadModel() {
  if (!modelPromise) {
    modelPromise = (async () => {
      const tf = await import('@tensorflow/tfjs')
      await tf.ready()
      const nsfwjs = await import('nsfwjs')
      return nsfwjs.load('MobileNetV2')
    })().catch((err) => {
      modelPromise = null
      throw err
    })
  }
  return modelPromise
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => { URL.revokeObjectURL(url); resolve(img) }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image_load_failed')) }
    img.src = url
  })
}

// Devolve true se a imagem parece conteudo adulto. Em caso de falha devolve false
// (o usuario ainda pode marcar +18 manualmente).
export async function isLikelyNsfw(file) {
  try {
    const [model, img] = await Promise.all([loadModel(), loadImageElement(file)])
    const predictions = await model.classify(img)
    const score = (name) => predictions.find((p) => p.className === name)?.probability || 0
    return score('Porn') + score('Hentai') >= 0.5 || score('Sexy') >= 0.7
  } catch (err) {
    console.error('nsfw check:', err)
    return false
  }
}
