// Разбор .anim.binltl — покадровой анимации слоя.
//
// Файл не зашифрован и повторяет структуры игры один в один: указатели внутри
// него — просто смещения от начала файла. Формат описан на goofans, гадать не
// пришлось.
//
//   +0x00 есть ли цвет, прозрачность, звук, преобразования (по int на каждое)
//   +0x10 сколько преобразований, +0x14 сколько кадров
//   +0x18 виды преобразований: 0 — масштаб, 1 — поворот, 2 — перенос
//   +0x1c времена кадров (float, секунды)
//   +0x20 кадры преобразований: на каждое преобразование — массив указателей
//   +0x24 кадры прозрачности, +0x28 цвета, +0x2c звука
//   +0x30 таблица строк
//
// Кадр — 32 байта: x, y, угол (float), прозрачность, цвет, номер следующего
// кадра, строка звука, вид сглаживания (int).
//
// Значение -1 означает «не задано»: у поворота свои x и y не имеют смысла, у
// переноса — угол.

import fs from 'node:fs'

const SCALE = 0, ROTATE = 1, TRANSLATE = 2
const KIND = { [SCALE]: 'scale', [ROTATE]: 'rotate', [TRANSLATE]: 'move' }

export function readAnim(file) {
  const b = fs.readFileSync(file)
  const i32 = (o) => b.readInt32LE(o)
  const f32 = (o) => b.readFloatLE(o)

  const hasColor = i32(0), hasAlpha = i32(4), hasSound = i32(8), hasXform = i32(12)
  const nXform = i32(16), nFrames = i32(20)
  const pTypes = i32(24), pTimes = i32(28), pXform = i32(32)
  const pAlpha = i32(36), pColor = i32(40)

  const times = Array.from({ length: nFrames }, (_, i) => f32(pTimes + i * 4))

  const keyframe = (at) => (at ? {
    x: f32(at), y: f32(at + 4), angle: f32(at + 8),
    alpha: i32(at + 12), color: i32(at + 16),
    next: i32(at + 20), ease: i32(at + 28),
  } : null)

  // Кадры одного трека: массив указателей, по одному на кадр. Нулевой указатель
  // значит, что на этом кадре трек ничего не говорит.
  const track = (base) => (base
    ? Array.from({ length: nFrames }, (_, i) => keyframe(i32(base + i * 4)))
    : [])

  const tracks = []
  if (hasXform) {
    for (let t = 0; t < nXform; t++) {
      const kind = KIND[i32(pTypes + t * 4)] || 'scale'
      tracks.push({ kind, frames: track(i32(pXform + t * 4)) })
    }
  }
  if (hasAlpha) tracks.push({ kind: 'alpha', frames: track(pAlpha) })
  if (hasColor) tracks.push({ kind: 'color', frames: track(pColor) })
  if (hasSound) tracks.push({ kind: 'sound', frames: [] })

  return { times, tracks, frames: nFrames }
}

// Приводит разобранный файл к тому, что понимает сущность: по дорожке на каждое
// свойство, время в секундах, значение числом.
//
// Отбрасываем то, что не влияет: у поворота значимы только углы, у переноса —
// только x и y, а -1 означает «не задано».
export function toTracks(anim) {
  const out = {}
  const put = (name, t, v) => {
    if (!Number.isFinite(v)) return
    ;(out[name] ||= []).push([+t.toFixed(4), +v.toFixed(4)])
  }
  for (const tr of anim.tracks) {
    tr.frames.forEach((k, i) => {
      if (!k) return
      const t = anim.times[i] ?? 0
      if (tr.kind === 'rotate') put('rot', t, k.angle)
      else if (tr.kind === 'move') { put('dx', t, k.x); put('dy', t, k.y) }
      else if (tr.kind === 'scale') { put('sx', t, k.x); put('sy', t, k.y) }
      else if (tr.kind === 'alpha') { if (k.alpha >= 0) put('alpha', t, k.alpha / 255) }
    })
  }
  // Дорожка из одного значения ничего не анимирует.
  for (const k of Object.keys(out)) {
    if (out[k].length < 2 || out[k].every(([, v]) => v === out[k][0][1])) delete out[k]
  }
  return out
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const f of process.argv.slice(2)) {
    const a = readAnim(f)
    console.log(`\n${f}: кадров ${a.frames}, длительность ${a.times.at(-1)} с`)
    console.log('  дорожки:', a.tracks.map((t) => t.kind).join(', '))
    const tr = toTracks(a)
    for (const [k, v] of Object.entries(tr)) {
      console.log(`  ${k}: ${v.length} точек  ${v.slice(0, 4).map(([t, x]) => `${t}s=${x}`).join('  ')}`)
    }
  }
}
