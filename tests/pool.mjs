// Водоём: стоячая вода, в которой плавают.
//
// Главное, что он обязан делать и чего не делает ровная тяга вверх, — держать
// тело НА поверхности. Выталкивание должно расти с погружением, иначе всплывшее
// не останавливается, а вылетает наружу.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, near, equal } from './assert.mjs'

const def = getEntity('pool')
const B = getEntity('game-ball').defaults()
const T = getEntity('terrain').defaults()
const P = def.defaults()

const floorAt = { id: 'g', type: 'terrain', data: { ...T, points: [[0, 880], [1600, 880], [1600, 900], [0, 900]] } }
// Водоём с поверхностью на y = 350 и дном на 850.
const pool = (extra = {}) => ({ id: 'p', type: 'pool', data: { ...P, x: 800, y: 600, w: 1200, h: 500, ...extra } })
const SURFACE = 350

function settle({ water = pool(), ball = {}, x = 800, secs = 20 } = {}) {
  const w = new World({
    width: 1600, height: 900, gravity: { x: 0, y: 1800 },
    entities: [floorAt, water, { id: 'b', type: 'game-ball', data: { ...B, x, y: 120, ...ball } }],
  })
  const tail = []
  for (let i = 0; i < 60 * secs; i++) {
    w.step(1 / 60)
    // Последние три секунды усредняем. Очень плавучее тело подолгу качается —
    // над водой сопротивления нет, гасить нечему, — и мгновенный отсчёт у него
    // говорит лишь о том, в какой точке качания мы посмотрели.
    if (i >= 60 * (secs - 3)) tail.push(w.instances.find((x) => x.id === 'b').rt.p.y)
  }
  const p = w.instances.find((i) => i.id === 'b').rt.p
  const mean = tail.reduce((a, v) => a + v, 0) / tail.length
  return { y: +p.y.toFixed(1), mean: +mean.toFixed(1), vy: +p.vy.toFixed(1), world: w }
}

// --- 1. равновесие -----------------------------------------------------------
console.log('=== тело находит свой уровень ===')

const half = settle({ water: pool({ density: 2 }) })
near('при плотности 2 шар замирает ровно наполовину в воде', half.y, SURFACE, 1)
near('и именно замирает, а не качается', half.vy, 0, 0.5)

const neutral = settle({ water: pool({ density: 1 }) })
check('при единице висит целиком под водой', neutral.y > SURFACE + 13 && neutral.y < 860,
  `y = ${neutral.y} (поверхность ${SURFACE}, дно 850)`)

const sunk = settle({ water: pool({ density: 0.5 }) })
check('при половине тонет до дна', sunk.y > 800, `y = ${sunk.y}`)

const high = settle({ water: pool({ density: 4 }) })
check('чем плотнее вода, тем выше плавает', high.mean < half.mean - 5,
  `в среднем: плотность 4 → ${high.mean}, плотность 2 → ${half.mean}`)

// --- 2. границы --------------------------------------------------------------
console.log('\n=== вода кончается там, где нарисована ===')

const beside = settle({ x: 1500 })
check('рядом с водоёмом шар просто падает', beside.y > 860, `y = ${beside.y}`)

// --- 3. вес --------------------------------------------------------------------
// Выталкивание считается по вытесненному объёму, значит тяжёлое при том же
// размере тонет, а лёгкое всплывает.
console.log('\n=== вес и размер ===')

const heavy = settle({ water: pool({ density: 2 }), ball: { mass: 6 } })
check('тяжёлый шар того же размера тонет', heavy.y > half.y + 50,
  `лёгкий ${half.y}, тяжёлый ${heavy.y}`)

const big = settle({ water: pool({ density: 2 }), ball: { r: 26, builtR: 26, sleepR: 26, mass: 1 } })
check('крупный при том же весе всплывает выше', big.y < half.y,
  `обычный ${half.y}, крупный ${big.y}`)

// --- 4. цена не зависит от площади --------------------------------------------
// Ради этого водоём и появился рядом с жидкостью: он не заводит ни одной
// частицы, поэтому море стоит столько же, сколько лужа.
console.log('\n=== цена ===')

const countPoints = (w) => new World({
  width: 3000, height: 2000, gravity: { x: 0, y: 1800 },
  entities: [{ id: 'p', type: 'pool', data: { ...P, x: 1400, y: 1000, w, h: w / 2 } }],
}).physics.points.length

equal('лужа не заводит частиц', countPoints(200), 0)
equal('и море тоже', countPoints(2800), 0)

// --- 5. едет за родителем -----------------------------------------------------
console.log('\n=== родство ===')

const w = new World({
  width: 1600, height: 900, gravity: { x: 0, y: 1800 },
  entities: [
    floorAt,
    { id: 'boat', type: 'object', data: { ...getEntity('object').defaults(), points: [[600, 300], [900, 300], [900, 340], [600, 340]], static: false, mass: 4 } },
    { id: 'p', parent: 'boat', type: 'pool', data: { ...P, x: 750, y: 400, w: 300, h: 100 } },
  ],
})
const surfaceY = () => w.scene().find((s) => s.k === 'poly' && !s.closed).pts[0][1]
const y0 = surfaceY()
for (let i = 0; i < 120; i++) w.step(1 / 60)
check('водоём падает вместе с телом, к которому привязан', surfaceY() > y0 + 300,
  `сместился на ${(surfaceY() - y0).toFixed(0)} px`)

// --- 6. вид ---------------------------------------------------------------------
console.log('\n=== вид ===')

const shapes = def.shapes({ ...P, x: 800, y: 600, w: 1200, h: 500 }, null, null)
equal('толща и поверхность — две фигуры', shapes.length, 2)
check('толща залита и замкнута', shapes[0].closed && shapes[0].fill)
check('поверхность — незамкнутая линия', !shapes[1].closed && shapes[1].stroke)
check('поверхность лежит поверх толщи', shapes[1].layer > shapes[0].layer)

const still = def.shapes({ ...P, x: 800, y: 600, w: 1200, h: 500, waves: false }, null, null)
check('без ряби поверхность ровная',
  new Set(still[1].pts.map((p) => p[1])).size === 1,
  `разных высот: ${new Set(still[1].pts.map((p) => p[1])).size}`)

// --- 7. редактор ------------------------------------------------------------------
console.log('\n=== редактор ===')

const keys = def.editor.props().map((f) => f.key)
for (const k of ['density', 'drag', 'waves']) check(`${k} есть в инспекторе`, keys.includes(k))
check('ловит курсор внутри', def.editor.hit(pool().data, { x: 800, y: 600 }))
check('и не ловит снаружи', !def.editor.hit(pool().data, { x: 1500, y: 600 }))

const d = { ...pool().data }
const before = def.editor.handles(d)
def.editor.moveHandles(d, [0], 40, 30)
const after = def.editor.handles(d)
check('противоположный угол стоит на месте',
  Math.hypot(after[2].x - before[2].x, after[2].y - before[2].y) < 1e-9)
