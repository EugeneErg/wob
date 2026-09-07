// Оси: тело, висящее на точке, и шарнир между двумя телами.
//
// Ось — не «две точки рядом», а ОДНА точка, принадлежащая обоим телам. Это не
// придирка к словам: первая версия соединяла две оси связью нулевой длины, и у
// такой связи нет направления — расстояние ноль, нормаль вырождена. Сустав
// вместо свободного поворота отдавал 21° и вёл себя как каша. Общая точка даёт
// и свободный поворот, и нулевое расхождение, потому что расходиться нечему.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, near } from './assert.mjs'

const O = getEntity('object').defaults()
const T = getEntity('terrain').defaults()

const floor = { id: 'g', type: 'terrain', data: { ...T, points: [[0, 860], [1600, 860], [1600, 900], [0, 900]] } }
const bar = (id, x, y, w, h, pivots = []) => ({
  id, type: 'object',
  data: { ...O, static: false, mass: 3, pivots, points: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] },
})
const build = (ents) => new World({ width: 1600, height: 900, gravity: { x: 0, y: 1800 }, entities: [floor, ...ents] })

// Направление от оси к самой дальней точке тела: угол его «стрелки».
function limb(w, id, ai = 0) {
  const inst = w.instances.find((i) => i.id === id)
  const a = inst.rt.axes[ai]
  const far = inst.rt.verts.reduce(
    (m, p) => (Math.hypot(p.x - a.x, p.y - a.y) > Math.hypot(m.x - a.x, m.y - a.y) ? p : m),
    inst.rt.verts[0],
  )
  return Math.atan2(far.y - a.y, far.x - a.x)
}

// --- 1. одинокая ось держит тело --------------------------------------------
console.log('=== маятник ===')

let w = build([bar('p', 400, 300, 300, 40, [[420, 320]])])
const axis = () => w.instances.find((i) => i.id === 'p').rt.axes[0]
const swing = []
for (let s = 0; s < 16; s++) {
  for (let i = 0; i < 12; i++) w.step(1 / 60)
  swing.push(limb(w, 'p') * 180 / Math.PI)
}
near('ось не сдвинулась по x', axis().x, 420, 1e-6)
near('и по y', axis().y, 320, 1e-6)
check('тело качается вокруг неё', Math.max(...swing) - Math.min(...swing) > 120,
  `размах ${(Math.max(...swing) - Math.min(...swing)).toFixed(0)}°`)
check('и не улетает вниз', axis().y === 320)

const len = () => {
  const v = w.instances.find((i) => i.id === 'p').rt.verts
  return Math.hypot(v[1].x - v[0].x, v[1].y - v[0].y)
}
near('балка не растянулась', len(), 300, 1)

// --- 2. без оси тело просто падает -------------------------------------------
console.log('\n=== без оси ===')

w = build([bar('p', 400, 300, 300, 40)])
for (let i = 0; i < 180; i++) w.step(1 / 60)
const low = w.instances.find((i) => i.id === 'p').rt.verts.reduce((m, p) => Math.max(m, p.y), 0)
check('свободное тело падает на землю', low > 800, `нижняя точка на y = ${low.toFixed(0)}`)

// --- 3. общая ось — это одна точка на двоих ----------------------------------
console.log('\n=== шарнир ===')

w = build([
  bar('a', 380, 180, 260, 40, [[400, 200], [630, 200]]),
  bar('b', 610, -40, 40, 220, [[630, 200]]),
])
const a = w.instances.find((i) => i.id === 'a')
const b = w.instances.find((i) => i.id === 'b')
check('оба тела держат физически одну и ту же точку', a.rt.axes[1] === b.rt.axes[0],
  'не связь между двумя точками, а общая точка')
check('одинокая ось закреплена', a.rt.axes[0].pinned)
check('общая — отпущена', !a.rt.axes[1].pinned)

// Разворачиваем угол: без этого переход через круг читается как скачок на 360°.
let prev = null, rel = []
for (let s = 0; s < 10; s++) {
  for (let i = 0; i < 15; i++) w.step(1 / 60)
  let d = (limb(w, 'b') - limb(w, 'a')) * 180 / Math.PI
  if (prev !== null) { while (d - prev > 180) d -= 360; while (d - prev < -180) d += 360 }
  prev = d
  rel.push(d)
}
const span = Math.max(...rel) - Math.min(...rel)
check('сустав поворачивается свободно, а не вязнет', span > 90, `размах ${span.toFixed(0)}°`)

// --- 4. далёкие оси не считаются общими --------------------------------------
console.log('\n=== чужие оси не слипаются ===')

w = build([
  bar('a', 380, 180, 260, 40, [[400, 200]]),
  bar('b', 900, 180, 260, 40, [[920, 200]]),
])
const p1 = w.instances.find((i) => i.id === 'a').rt.axes[0]
const p2 = w.instances.find((i) => i.id === 'b').rt.axes[0]
check('у каждого тела своя ось', p1 !== p2)
check('и обе закреплены', p1.pinned && p2.pinned)

// --- 5. редактор ---------------------------------------------------------------
console.log('\n=== редактор ===')

const props = getEntity('object').editor.props()
const pivots = props.find((f) => f.key === 'pivots')
check('оси правятся списком в инспекторе', pivots?.type === 'list')
const shapes = getEntity('object').shapes({ ...O, points: [[0, 0], [100, 0], [100, 50]], pivots: [[50, 25]] }, null)
check('ось нарисована', shapes.some((s) => s.k === 'circle' && s.x === 50 && s.y === 25))
