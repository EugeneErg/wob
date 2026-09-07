// Дорожка: двигает и поворачивает привязанное к ней по временной таблице.
//
// Третий способ задать движение рядом с мотором и рельсами, и работает он тем
// же способом: держит свои точки, двигает их, а дети едут следом через родство.
// Ничего нового для этого не понадобилось.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, equal, near } from './assert.mjs'

const def = getEntity('track')
const K = def.defaults()
const O = getEntity('object').defaults()
const P = getEntity('picture').defaults()
const T = getEntity('terrain').defaults()

const floor = { id: 'g', type: 'terrain', data: { ...T, points: [[0, 780], [1600, 780], [1600, 900], [0, 900]] } }
const slide = {
  ...K, x: 600, y: 300, dur: 4, loop: true,
  keys: [{ t: 0, dx: 0, dy: 0, rot: 0 }, { t: 2, dx: 300, dy: 0, rot: 0 }, { t: 4, dx: 0, dy: 0, rot: 0 }],
}
const spin = {
  ...K, x: 600, y: 300, dur: 2, loop: true,
  keys: [{ t: 0, dx: 0, dy: 0, rot: 0 }, { t: 1, dx: 0, dy: 0, rot: 180 }, { t: 2, dx: 0, dy: 0, rot: 360 }],
}

const world = (track, kids = []) => new World({
  width: 1600, height: 900, gravity: { x: 0, y: 1800 },
  entities: [floor, { id: 'tr', type: 'track', data: track }, ...kids],
})
const plate = (extra = {}) => ({
  id: 'plate', parent: 'tr', type: 'object',
  data: { ...O, points: [[560, 300], [700, 300], [700, 330], [560, 330]], static: false, mass: 4, ...extra },
})
const pic = { id: 'pic', parent: 'tr', type: 'picture', data: { ...P, src: 'x.png', x: 600, y: 240, w: 80, h: 30 } }
const run = (w, secs) => { for (let i = 0; i < secs * 60; i++) w.step(1 / 60) }
const centre = (w) => {
  const v = w.instances.find((i) => i.id === 'plate').rt.verts
  return [v.reduce((s, p) => s + p.x, 0) / v.length, v.reduce((s, p) => s + p.y, 0) / v.length]
}

// --- 1. везёт и тело, и рисунок ------------------------------------------------
console.log('=== везёт привязанное ===')

let w = world(slide, [plate(), pic])
const x0 = centre(w)[0]
const img0 = w.scene().find((s) => s.k === 'image').x
run(w, 2)
const x1 = centre(w)[0]
const img1 = w.scene().find((s) => s.k === 'image').x
near('тело уехало ровно на столько, сколько сказано', x1 - x0, 300, 3)
near('рисунок — на столько же', img1 - img0, 300, 3)
run(w, 2)
near('и вернулось', centre(w)[0], x0, 3)

// --- 2. везомое не падает, но толкает ------------------------------------------
// Собственная физика везомого больше не двигает — иначе оно сползало бы с
// траектории. Но из мира оно не выпадает: во что упирается, то и толкает.
console.log('\n=== везомое не падает ===')

w = world({ ...K, x: 600, y: 300, dur: 10, loop: false, keys: [{ t: 0, dx: 0, dy: 0, rot: 0 }] }, [plate()])
const y0 = centre(w)[1]
run(w, 3)
near('стоит там, где поставили, а не падает', centre(w)[1], y0, 1)

// Свободное тело на платформе не проваливается сквозь неё.
w = world({ ...K, x: 600, y: 300, dur: 10, loop: false, keys: [{ t: 0, dx: 0, dy: 0, rot: 0 }] }, [
  plate(),
  { id: 'box', type: 'object', data: { ...O, points: [[600, 200], [660, 200], [660, 250], [600, 250]], static: false, mass: 2 } },
])
run(w, 2)
const box = w.instances.find((i) => i.id === 'box').rt.verts
check('лежащее сверху не проваливается', Math.max(...box.map((p) => p.y)) < 320,
  `нижняя точка на y = ${Math.max(...box.map((p) => p.y)).toFixed(0)}, платформа на 300`)

// --- 3. поворот ----------------------------------------------------------------
// Поворот выводится по двум точкам: по одной получился бы только сдвиг.
console.log('\n=== поворот ===')

w = world(spin, [plate()])
const before = w.instances.find((i) => i.id === 'plate').rt.verts.map((p) => ({ x: p.x, y: p.y }))
run(w, 0.5)
const after = w.instances.find((i) => i.id === 'plate').rt.verts
const ang = (v, i) => Math.atan2(v[i].y - v[0].y, v[i].x - v[0].x)
const turned = (ang(after, 1) - ang(before, 1)) * 180 / Math.PI
near('за четверть круга тело повернулось на 90°', Math.abs(turned), 90, 6)

// --- 4. выключатель -------------------------------------------------------------
console.log('\n=== сигнал ===')

w = world({ ...slide, signal: 'go' }, [plate()])
const still = centre(w)[0]
run(w, 2)
near('без сигнала дорожка стоит', centre(w)[0], still, 1)

w = world({ ...slide, signal: 'go', invert: true }, [plate()])
run(w, 2)
check('с обратным условием идёт', Math.abs(centre(w)[0] - still) > 100)

// --- 5. складывается с родителем ------------------------------------------------
// Дорожка на дорожке: смещения складываются, потому что кадры накапливаются.
console.log('\n=== дорожка на дорожке ===')

w = new World({
  width: 1600, height: 900, gravity: { x: 0, y: 1800 },
  entities: [
    floor,
    { id: 'outer', type: 'track', data: { ...K, x: 400, y: 300, dur: 10, loop: false, keys: [{ t: 0, dx: 0, dy: 0, rot: 0 }, { t: 2, dx: 200, dy: 0, rot: 0 }] } },
    { id: 'tr', parent: 'outer', type: 'track', data: { ...K, x: 600, y: 300, dur: 10, loop: false, keys: [{ t: 0, dx: 0, dy: 0, rot: 0 }, { t: 2, dx: 100, dy: 0, rot: 0 }] } },
    plate(),
  ],
})
const start = centre(w)[0]
run(w, 2)
near('уехало на сумму обеих', centre(w)[0] - start, 300, 6)

// --- 6. редактор -----------------------------------------------------------------
console.log('\n=== редактор ===')

const keys = def.editor.props().map((f) => f.key)
for (const k of ['keys', 'dur', 'loop', 'signal']) check(`${k} есть в инспекторе`, keys.includes(k))
equal('кадры правятся списком', def.editor.props().find((f) => f.key === 'keys').type, 'list')

const drawn = def.shapes(slide, null, null)
check('путь нарисован', drawn.some((s) => s.k === 'poly' && !s.closed), `фигур ${drawn.length}`)
check('и отмечены кадры', drawn.filter((s) => s.k === 'circle').length >= 3)
equal('невидимая дорожка ничего не рисует', def.shapes({ ...slide, show: false }, null, null).length, 0)
