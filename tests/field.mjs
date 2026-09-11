// Прямоугольное поле сил.
//
// Проверяется прежде всего граница: поле, действующее за своими краями, — это
// не поле, а вторая гравитация, и отличить одно от другого по картинке нельзя.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, equal } from './assert.mjs'

const def = getEntity('field')
const B = getEntity('game-ball').defaults()
const T = getEntity('terrain').defaults()
const F = def.defaults()

const ground = { id: 'g', type: 'terrain', data: { ...T, points: [[0, 780], [1600, 780], [1600, 900], [0, 900]] } }

// Роняем шар с высоты и смотрим, где он через секунду.
function drop({ field = null, x = 400, ball = {}, ticks = 60, extra = [] } = {}) {
  const w = new World({
    width: 1600, height: 900, gravity: { x: 0, y: 1800 },
    entities: [ground, ...(field ? [{ id: 'f', type: 'field', data: field }] : []), ...extra,
      { id: 'b', type: 'game-ball', data: { ...B, x, y: 120, ...ball } }],
  })
  for (let i = 0; i < ticks; i++) w.step(1 / 60)
  const p = w.instances.find((i) => i.id === 'b')
  return { y: p ? +p.rt.p.y.toFixed(1) : null, world: w }
}

const box = { ...F, x: 400, y: 420, w: 400, h: 700 }
const free = drop({}).y

// --- 1. граница --------------------------------------------------------------
console.log('=== поле кончается там, где нарисовано ===')

const inside = drop({ field: { ...box, ay: -2400 } }).y
const outside = drop({ field: { ...box, ay: -2400 }, x: 900 }).y
check('внутри области шар держится', inside < free - 100, `y = ${inside} против ${free} в пустоте`)
check('снаружи — падает как обычно', outside === free, `y = ${outside}, в пустоте ${free}`)

// --- 2. тяга -----------------------------------------------------------------
console.log('\n=== тяга ===')

const weak = drop({ field: { ...box, ay: -600 } }).y
const strong = drop({ field: { ...box, ay: -2400 } }).y
check('чем сильнее тяга, тем выше держит', strong < weak && weak < free,
  `без поля ${free}, слабое ${weak}, сильное ${strong}`)

const side = drop({ field: { ...box, ax: 1200, ay: 0 }, ticks: 40 })
const plain = drop({ ticks: 40 })
check('боковая тяга сносит вбок',
  side.world.instances.find((i) => i.id === 'b').rt.p.x
  > plain.world.instances.find((i) => i.id === 'b').rt.p.x + 20)

// --- 3. сопротивление --------------------------------------------------------
console.log('\n=== сопротивление ===')

const drag5 = drop({ field: { ...box, ay: 0, damping: 5 } }).y
const drag20 = drop({ field: { ...box, ay: 0, damping: 20 } }).y
check('вязкая область тормозит падение', drag5 < free && drag20 < drag5,
  `без поля ${free}, сопротивление 5 → ${drag5}, 20 → ${drag20}`)

// --- 4. тяга или сила --------------------------------------------------------
// Ускорение не разбирает веса, сила — разбирает. Оба поведения нужны, поэтому
// одно не должно молча подменять другое.
console.log('\n=== вес ===')

const accelLight = drop({ field: { ...box, ay: -2400 }, ball: { mass: 1 } }).y
const accelHeavy = drop({ field: { ...box, ay: -2400 }, ball: { mass: 8 } }).y
equal('тяга не разбирает веса: лёгкий и тяжёлый одинаково', accelLight, accelHeavy)

const forceLight = drop({ field: { ...box, ay: -2400, byMass: true }, ball: { mass: 1 } }).y
const forceHeavy = drop({ field: { ...box, ay: -2400, byMass: true }, ball: { mass: 8 } }).y
check('сила разбирает: тяжёлый проседает ниже', forceHeavy > forceLight + 50,
  `лёгкий ${forceLight}, тяжёлый ${forceHeavy}`)

// --- 5. выключатель ----------------------------------------------------------
console.log('\n=== сигнал ===')

const lift = { ...box, ay: -2400, signal: 'sw' }
equal('без сигнала поле молчит', drop({ field: lift }).y, free)
check('с обратным условием — работает', drop({ field: { ...lift, invert: true } }).y < free - 100)

// --- 6. едет за родителем ----------------------------------------------------
console.log('\n=== родство ===')

const w = new World({
  width: 1600, height: 900, gravity: { x: 0, y: 1800 },
  entities: [
    ground,
    { id: 'plate', type: 'object', data: { ...getEntity('object').defaults(), points: [[300, 300], [500, 300], [500, 340], [300, 340]], static: false, mass: 4 } },
    { id: 'f', parent: 'plate', type: 'field', data: { ...F, x: 400, y: 320, w: 200, h: 80, show: true } },
  ],
})
const rectOf = () => w.scene().find((s) => s.k === 'rect' && s.dash)
const y0 = rectOf().y
for (let i = 0; i < 120; i++) w.step(1 / 60)
const y1 = rectOf().y
check('область падает вместе с плитой', y1 > y0 + 300, `сместилась на ${(y1 - y0).toFixed(0)} px`)

// --- 7. редактор -------------------------------------------------------------
console.log('\n=== редактор ===')

const keys = def.editor.props().map((f) => f.key)
for (const k of ['ax', 'ay', 'byMass', 'damping', 'signal']) {
  check(`${k} есть в инспекторе`, keys.includes(k))
}
check('область ловит курсор внутри', def.editor.hit({ ...box }, { x: 400, y: 420 }))
check('и не ловит снаружи', !def.editor.hit({ ...box }, { x: 900, y: 420 }))

const d = { ...box }
const before = def.editor.handles(d)
def.editor.moveHandles(d, [0], 40, 30)
const after = def.editor.handles(d)
check('противоположный угол стоит на месте',
  Math.hypot(after[2].x - before[2].x, after[2].y - before[2].y) < 1e-9)

const small = { ...box }
def.editor.moveHandles(small, [0], 1e6, 1e6)
check('в ничто не ужимается', Math.abs(small.w) >= 12 && Math.abs(small.h) >= 12)

check('невидимое поле ничего не рисует', def.shapes({ ...box, show: false }, null, null).length === 0)
check('видимое рисует рамку и стрелки', def.shapes({ ...box, ay: -900 }, null, null).length > 2)

// --- выключенное поле -------------------------------------------------------------
//
// Выключено насовсем — не то же самое, что выключено сигналом. Сигнал щёлкают
// по ходу игры, а это «поля тут нет»: так в чужом наборе помечают поле,
// оставленное про запас.
console.log('\n=== выключенное поле ===')

const fell = (extra) => {
  const w = new World({
    width: 1600, height: 900, gravity: { x: 0, y: 1800 },
    entities: [
      { id: 'f', type: 'field', data: { ...getEntity('field').defaults(), x: 800, y: 400, w: 600, h: 600, ay: -3600, ...extra } },
      { id: 'b', type: 'game-ball', data: { ...getEntity('game-ball').defaults(), x: 800, y: 400 } },
    ],
  })
  for (let i = 0; i < 60; i++) w.step(1 / 60)
  return w.instances.find((i) => i.id === 'b')?.rt.p.y ?? Infinity
}

check('включённое поле поднимает шар', fell({}) < 400)
check('выключенное — не мешает падать', fell({ enabled: false }) > 400)
check('enabled есть в инспекторе',
  getEntity('field').editor.props().some((f) => f.key === 'enabled'))

// --- только на тела ---------------------------------------------------------------
//
// Поле может двигать твёрдые тела и не трогать шары. Отличаются они не типом
// сущности — мир типов не знает, — а тем, входит ли точка в твёрдое тело.
console.log('\n=== только на тела ===')

const bothIn = (extra) => {
  const w = new World({
    width: 1600, height: 900, gravity: { x: 0, y: 0 },
    entities: [
      { id: 'f', type: 'field', data: { ...getEntity('field').defaults(), x: 800, y: 400, w: 900, h: 700, ay: -1800, ...extra } },
      { id: 'b', type: 'game-ball', data: { ...getEntity('game-ball').defaults(), x: 700, y: 400 } },
      {
        id: 'o', type: 'object',
        data: { ...getEntity('object').defaults(), points: [[860, 380], [920, 380], [920, 420], [860, 420]], static: false },
      },
    ],
  })
  for (let i = 0; i < 60; i++) w.step(1 / 60)
  const ball = w.instances.find((i) => i.id === 'b').rt.p.y
  const box = w.instances.find((i) => i.id === 'o').rt.verts[0].y
  return { ball, box }
}

const all = bothIn({})
check('обычное поле поднимает и шар', all.ball < 400, `y ${all.ball.toFixed(0)}`)
check('и тело', all.box < 380, `y ${all.box.toFixed(0)}`)

const solidsOnly = bothIn({ geomOnly: true })
check('поле только для тел шар не трогает', Math.abs(solidsOnly.ball - 400) < 1, `y ${solidsOnly.ball.toFixed(0)}`)
check('а тело поднимает', solidsOnly.box < 380, `y ${solidsOnly.box.toFixed(0)}`)

check('geomOnly есть в инспекторе',
  getEntity('field').editor.props().some((f) => f.key === 'geomOnly'))
