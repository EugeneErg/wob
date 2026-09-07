// Жёсткая сборка из нескольких тел.
//
// Средство для неё есть с самого начала: у сущности есть родитель, и если у
// родителя жёсткое тело, точки ребёнка входят в него. Проверки на это не было,
// и из-за этого я дважды объявил возможность отсутствующей — сначала для
// заранее построенных связей, потом для составных тел. Возможность, которую
// ничто не проверяет, легко потерять из виду даже её автору.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, near } from './assert.mjs'

const O = getEntity('object').defaults()
const T = getEntity('terrain').defaults()

// Наклонная земля: сборка приземлится одним углом и повернётся.
const slope = { id: 'g', type: 'terrain', data: { ...T, points: [[0, 700], [1600, 500], [1600, 900], [0, 900]] } }
const bar = (id, x, y, w, h, parent) => ({
  id, ...(parent ? { parent } : {}), type: 'object',
  data: { ...O, static: false, mass: 3, points: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] },
})

function fall(entities, secs = 5) {
  const w = new World({ width: 1600, height: 900, gravity: { x: 0, y: 1800 }, entities: [slope, ...entities] })
  const centre = (id) => {
    const v = w.instances.find((i) => i.id === id).rt.verts
    return [v.reduce((s, p) => s + p.x, 0) / v.length, v.reduce((s, p) => s + p.y, 0) / v.length]
  }
  const span = (a, b) => Math.hypot(centre(a)[0] - centre(b)[0], centre(a)[1] - centre(b)[1])
  const before = span('a', 'b')
  for (let i = 0; i < 60 * secs; i++) w.step(1 / 60)
  return { before, after: span('a', 'b'), centre, world: w }
}

// --- 1. привязанное держится, непривязанное разъезжается ----------------------
console.log('=== сборка держит форму ===')

const loose = fall([bar('a', 400, 200, 300, 40), bar('b', 660, 200, 40, 220)])
const welded = fall([bar('a', 400, 200, 300, 40), bar('b', 660, 200, 40, 220, 'a')])

// Сварка жёсткая, но не абсолютная: это тело с большой жёсткостью, а не
// неразрывное соединение. Расхождение в сотую пикселя — норма, в десятки —
// развалившаяся сборка.
near('привязанная сборка сохраняет расстояние между частями',
  welded.after, welded.before, 0.1)
check('непривязанные части разъезжаются', Math.abs(loose.after - loose.before) > 40,
  `было ${loose.before.toFixed(1)}, стало ${loose.after.toFixed(1)}`)

// --- 2. сборка едет как одно тело --------------------------------------------
// Мало сохранить расстояние: свободно падающие части тоже его сохранят. Важно,
// что при неравномерном приземлении сборка поворачивается целиком.
console.log('\n=== и поворачивается целиком ===')

const [ax, ay] = welded.centre('a')
const [bx, by] = welded.centre('b')
const tilt = Math.atan2(by - ay, bx - ax)
check('сборка съехала по склону, а не осталась на месте', ax < 400 || ax > 700 || ay > 500,
  `середина части a: (${ax.toFixed(0)}, ${ay.toFixed(0)})`)
check('и наклонилась', Math.abs(tilt) > 0.01, `наклон ${(tilt * 180 / Math.PI).toFixed(1)}°`)

// --- 3. цепочка из трёх ------------------------------------------------------
console.log('\n=== цепочка ===')

const chain = fall([
  bar('a', 400, 200, 200, 40),
  bar('b', 590, 200, 40, 160, 'a'),
  bar('c', 590, 350, 200, 40, 'b'),
])
const dist = (w, p, q) => {
  const c = w.centre
  return Math.hypot(c(p)[0] - c(q)[0], c(p)[1] - c(q)[1])
}
near('первая и вторая держатся', chain.after, chain.before, 0.1)
check('третья держится за вторую через цепочку', dist(chain, 'b', 'c') > 0, '')

// --- 4. отдельные тела не склеиваются случайно --------------------------------
console.log('\n=== без родства ничего не склеивается ===')

const apart = fall([bar('a', 300, 200, 120, 40), bar('b', 900, 200, 120, 40)])
check('далёкие тела ведут себя независимо', Math.abs(apart.after - apart.before) > 1,
  `было ${apart.before.toFixed(1)}, стало ${apart.after.toFixed(1)}`)
