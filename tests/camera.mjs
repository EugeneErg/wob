// Камера как сущность: начальный вид и пролёты.
//
// Ключевое слово — ПРЕДЛОЖЕНИЕ. Камерой распоряжается зритель, и отнимать у
// него мышь посреди игры нельзя, поэтому камера говорит, куда стоило бы
// смотреть, и замолкает, долетев. Молчание — обычное состояние, а не пропажа.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, equal, near } from './assert.mjs'

const def = getEntity('camera')
const C = def.defaults()

const world = (cam, extra = []) => new World({
  width: 1600, height: 4000, gravity: { x: 0, y: 1800 },
  entities: [{ id: 'cam', type: 'camera', data: { ...C, ...cam } }, ...extra],
})
const run = (w, secs, every = 15) => {
  const out = []
  for (let s = 0; s < (secs * 60) / every; s++) {
    for (let i = 0; i < every; i++) w.step(1 / 60)
    out.push(w.view ? { ...w.view } : null)
  }
  return out
}

// --- 1. без пролёта ----------------------------------------------------------
console.log('=== просто вид ===')

let w = world({ x: 800, y: 3600, w: 800, h: 450 })
w.step(1 / 60)
equal('камера сразу называет вид по x', w.view.x, 800)
equal('и по y', w.view.y, 3600)
equal('и его размер', `${w.view.w}x${w.view.h}`, '800x450')

for (let i = 0; i < 60; i++) w.step(1 / 60)
equal('дальше молчит — вид принадлежит зрителю', w.view, null)

// --- 2. пролёт ---------------------------------------------------------------
console.log('\n=== пролёт ===')

w = world({
  x: 800, y: 3600, w: 800, h: 450,
  shots: [{ x: 800, y: 400, w: 800, pause: 0.5, travel: 2 }],
})
const flight = run(w, 4)
near('сначала стоит в первой точке', flight[0].y, 400, 1)
check('потом идёт вниз, не прыгая', flight.slice(1, 8).every((v, i, a) => !i || !v || v.y >= a[i - 1].y),
  flight.slice(0, 8).map((v) => (v ? Math.round(v.y) : '—')).join(' '))
const arrived = flight.find((v) => v && Math.abs(v.y - 3600) < 1)
check('долетает до конечного вида', !!arrived)
check('и после этого замолкает', flight.at(-1) === null,
  `в конце: ${flight.at(-1) ? 'всё ещё предлагает' : 'молчит'}`)

// Стояние на месте — это стояние, а не медленное ползание.
const still = flight.slice(0, 2).filter(Boolean)
check('пауза действительно держит вид', still.every((v) => Math.abs(v.y - 400) < 1),
  still.map((v) => Math.round(v.y)).join(' '))

// --- 3. соотношение сторон не ломается ---------------------------------------
// У точки пролёта задана только ширина: высота считается из неё. Иначе автор
// держал бы пропорцию в голове на каждом кадре, а ошибись он — картинка поедет.
console.log('\n=== пропорция ===')

w = world({
  x: 800, y: 2000, w: 800, h: 450,
  shots: [{ x: 800, y: 400, w: 1600, pause: 0, travel: 2 }],
})
const zoomed = run(w, 2).filter(Boolean)
check('во время наплыва пропорция та же, что у конечного вида',
  zoomed.every((v) => Math.abs(v.w / v.h - 800 / 450) < 1e-6),
  zoomed.map((v) => (v.w / v.h).toFixed(3)).join(' '))
check('а ширина при этом меняется', Math.abs(zoomed[0].w - zoomed.at(-1).w) > 100,
  `${Math.round(zoomed[0].w)} → ${Math.round(zoomed.at(-1).w)}`)

// --- 4. пролёт по событию ----------------------------------------------------
console.log('\n=== по сигналу ===')

const H = getEntity('hole').defaults()
const B = getEntity('game-ball').defaults()
w = world(
  { x: 800, y: 3600, w: 800, h: 450, signal: 'door', shots: [{ x: 800, y: 400, w: 800, pause: 0, travel: 1 }] },
  [
    { id: 'h', type: 'hole', data: { ...H, x: 300, y: 300, signal: 'door', counts: false } },
    { id: 'b', type: 'game-ball', data: { ...B, x: 300, y: 260 } },
  ],
)
w.step(1 / 60)
equal('пока сигнала нет, камера молчит', w.view, null)
let fired = null
for (let i = 0; i < 60 * 4 && !fired; i++) { w.step(1 / 60); if (w.view) fired = { ...w.view } }
check('шар сел в лунку — камера показала место', !!fired,
  fired ? `вид на y = ${Math.round(fired.y)}` : 'не сработала')

// --- 5. редактор -------------------------------------------------------------
console.log('\n=== редактор ===')

const keys = def.editor.props().map((f) => f.key)
for (const k of ['w', 'h', 'shots', 'signal']) check(`${k} есть в инспекторе`, keys.includes(k))
check('пролёт правится списком', def.editor.props().find((f) => f.key === 'shots')?.type === 'list')

// Камера накрывает пол-уровня, поэтому ловится за рамку, а не за всю площадь:
// иначе она перехватывала бы щелчки по всему, что под ней.
const d = { ...C, x: 800, y: 450, w: 800, h: 450 }
check('рамка ловит курсор', def.editor.hit(d, { x: 800 - 400, y: 450 }))
check('а середина — нет', !def.editor.hit(d, { x: 800, y: 450 }))
check('и снаружи тоже нет', !def.editor.hit(d, { x: 1500, y: 450 }))

const shapes = def.shapes({ ...d, shots: [{ x: 100, y: 100, w: 400, pause: 0, travel: 1 }] }, null, null)
check('путь пролёта нарисован', shapes.some((s) => s.k === 'line'),
  `фигур ${shapes.length}`)
check('невидимая камера ничего не рисует', def.shapes({ ...d, show: false }, null, null).length === 0)
