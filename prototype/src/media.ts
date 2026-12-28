import { matchExample, styles, type Draft, type Work } from './data'

function readBlob(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

async function loadImage(src: string) {
  const image = new Image()
  image.src = src
  await image.decode()
  return image
}

function surface(image: HTMLImageElement, ratio: string, size: number) {
  const [x, y] = ratio.split(':').map(Number)
  const aspect = x / y || image.naturalWidth / image.naturalHeight
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(2, Math.round(size * Math.min(1, aspect) / 2) * 2)
  canvas.height = Math.max(2, Math.round(size * Math.min(1, 1 / aspect) / 2) * 2)
  return canvas.getContext('2d')!
}

function paint(ctx: CanvasRenderingContext2D, image: HTMLImageElement, zoom = 1, offset = 0) {
  const {width, height} = ctx.canvas
  const scale = Math.max(width / image.width, height / image.height) * zoom
  const w = image.width * scale, h = image.height * scale
  ctx.drawImage(image, (width - w) * (.5 + offset), (height - h) / 2, w, h)
}

export async function upload(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw Error('请选择 JPG、PNG 或 WebP 图片')
  if (file.size > 15 * 1024 * 1024) throw Error('图片大小请控制在 15 MB 以内')
  const image = await loadImage(await readBlob(file))
  const ctx = surface(image, '原比例', Math.min(1600, Math.max(image.width, image.height)))
  paint(ctx, image)
  return ctx.canvas.toDataURL('image/webp', .94)
}

function color(draft: Draft, index: number) {
  const filters = ['none', 'contrast(1.2) saturate(.86) hue-rotate(-9deg)', 'sepia(.48) contrast(1.08)',
    'brightness(1.11) saturate(1.15)', 'grayscale(1) contrast(1.18)', 'brightness(1.15) contrast(.78) saturate(1.28)']
  let style = styles.indexOf(draft.style)
  if (!style && draft.mode === 'edit') {
    style = /黑白|灰度/.test(draft.prompt) ? 4 : /复古|暖/.test(draft.prompt) ? 2 :
      /柔|梦/.test(draft.prompt) ? 5 : /电影|冷/.test(draft.prompt) ? 1 : 3
  }
  if (!style && draft.model === 'Mira Art') style = 5
  if (!style && draft.model === 'Mira Cinema') style = 1
  return [filters[style], ['', 'hue-rotate(20deg)', 'saturate(.72) contrast(1.22)', 'hue-rotate(-28deg)'][index]]
    .filter(part => part && part !== 'none').join(' ') || 'none'
}

// Record a silent camera move locally. A cancelled recording never enters history.
export async function record(src: string, seconds: number, rain: boolean, signal: AbortSignal, extra: string[] = []) {
  const frames = await Promise.all([src, ...extra].map(loadImage))
  signal.throwIfAborted()
  const ctx = surface(frames[0], '原比例', 768)
  const { width, height } = ctx.canvas
  const stream = ctx.canvas.captureStream(24)
  try {
    const type = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find(t => MediaRecorder.isTypeSupported(t))
    if (!type) throw Error('当前浏览器不支持视频录制，请使用新版 Chrome 或 Edge')
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 3_000_000 })
    const parts: Blob[] = []
    await new Promise<void>((resolve, reject) => {
      let timer = 0
      const stop = () => {
        clearInterval(timer)
        if (recorder.state !== 'inactive') recorder.stop()
      }
      recorder.onstop = () => {
        signal.removeEventListener('abort', stop)
        clearInterval(timer)
        resolve()
      }
      recorder.onerror = () => { stop(); reject(Error('录制失败，请重试')) }
      recorder.ondataavailable = e => { if (e.data.size) parts.push(e.data) }
      recorder.start()
      signal.addEventListener('abort', stop)
      const start = performance.now()
      function frame() {
        const elapsed = (performance.now() - start) / 1000
        const t = Math.min(elapsed / seconds, 1)
        const frameIndex = Math.min(Math.floor(t * frames.length), frames.length - 1)
        const local = t * frames.length - frameIndex
        paint(ctx, frames[frameIndex], 1.02 + .18 * local, .11 * Math.sin(local * Math.PI))
        if (rain) {
          ctx.strokeStyle = 'rgba(211,243,255,.36)'
          ctx.beginPath()
          for (let i = 1; i <= 160; i++) {
            const y = (i * 119.7 + elapsed * (320 + i * 2)) % (height + 20)
            const x = (i * i * 5.3) % (width + 50) - y * .08
            ctx.moveTo(x, y)
            ctx.lineTo(x + 1, y - 13)
          }
          ctx.stroke()
        }
        if (t >= 1) stop()
      }
      frame()
      timer = window.setInterval(frame, 1000 / 24)
    })
    signal.throwIfAborted()
    if (!parts.length) throw Error('没有录制到画面，请保持页面可见并重试')
    return readBlob(new Blob(parts, {type: type.split(';')[0]}))
  } finally {
    stream.getTracks().forEach(track => track.stop())
  }
}

export async function generate(draft: Draft, signal: AbortSignal, variant=0): Promise<Work[]> {
  const example = matchExample(draft.prompt, draft.mode)
  const image = await loadImage(draft.reference || example.cover)
  const video = draft.mode === 'video'
  const results: Work[] = []
  const created = Date.now()
  for (let i = 0; i < (video ? 1 : draft.count); i++) {
    signal.throwIfAborted()
    const ctx = surface(image, draft.ratio, video ? 768 : 1024)
    const index=variant+i
    ctx.filter = color(draft, index)
    paint(ctx, image, 1 + index * .045, (index % 2 ? 1 : -1) * index * .04)
    const cover = ctx.canvas.toDataURL('image/jpeg', .94)
    const clip = video ? await record(cover, draft.duration, /雨|rain/i.test(draft.prompt), signal) : undefined
    results.push({
      ...draft, id: crypto.randomUUID(), cover, clip, time: created - i,
      title: draft.prompt.slice(0, 26),
    })
  }
  if (!video) await new Promise(resolve => setTimeout(resolve, 2900))
  signal.throwIfAborted()
  return results
}

export function download(work: Work) {
  const a = document.createElement('a')
  a.href = work.clip || work.cover
  const ext = work.clip ? (work.clip.startsWith('data:video/mp4') ? 'mp4' : 'webm')
    : work.cover.startsWith('data:') ? 'jpg' : 'png'
  a.download = 'Mira-' + work.id.slice(0, 8) + '.' + ext
  a.click()
}
