// Свойства поверхности: по ней ходят или нет, на ней гибнут или нет.
//
// До этого все поверхности были одинаковы, и мир отвечал про них «да/нет» —
// solidAt. Как только у поверхности появились свойства, такого ответа стало не
// хватать ровно в том, ради чего спрашивают, поэтому рядом появился surfaceAt.
// Здесь проверяется и новое поведение, и то, что старое от него не поехало.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, equal, near } from './assert.mjs'

const B = getEntity('game-ball').defaults()
const T = getEntity('terrain').defaults()

const strip = (id, x1, x2, extra = {}) => ({
  id, type: 'terrain',
  data: { ...T, points: [[x1, 700], [x2, 700], [x2, 760], [x1, 760]], ...extra },
})
const world = (ents) => new World({ width: 1600, height: 900, gravity: { x: 0, y: 1800 }, entities: ents })

// --- 1. поверхность отвечает о себе ------------------------------------------
console.log('=== мир рассказывает о поверхности ===')

let w = world([strip('a', 0, 600), strip('b', 600, 1200, { walkable: false, deadly: true })])
const ctx = w.instances[0].ctx
const left = ctx.surfaceAt(300, 720)
const right = ctx.surfaceAt(900, 720)

check('обычная поверхность проходима и безопасна', left.walkable === true && left.deadly === false)
check('помеченная — нет', right.walkable === false && right.deadly === true)
equal('за пределами твёрдого — ничего', ctx.surfaceAt(300, 100), null)
check('solidAt отвечает по-прежнему', ctx.solidAt(300, 720) === true && ctx.solidAt(300, 100) === false)

// --- 2. уровень без опасностей за них не платит -------------------------------
// Смертельность щупает каждый шар каждый кадр. На уровне без шипов это должно
// стоить одну проверку числа, а не обход всей геометрии.
console.log('\n=== цена проверки ===')

equal('опасных поверхностей посчитано', w.physics.deadly, 1)
const safe = world([strip('a', 0, 1200)])
equal('на уровне без них — ноль', safe.physics.deadly, 0)
equal('и проверка сразу отвечает «нет»', safe.instances[0].ctx.deadlyAt(300, 720), false)

// --- 3. по непроходимому не ходят --------------------------------------------
// Шар идёт к цели за непроходимым участком. Дойти он не должен: для него это
// обрыв, а не дорога.
console.log('\n=== непроходимая поверхность ===')

// Цель стоит сразу за границей: проверяем барьер, а не выносливость шара.
function walkTo(barrier) {
  const w = world([
    strip('a', 0, 600),
    strip('b', 600, 1300, barrier ? { walkable: false } : {}),
    { id: 'anchor', type: 'game-ball', data: { ...B, x: 700, y: 660, static: true } },
    { id: 'hang', type: 'game-ball', data: { ...B, x: 700, y: 600, links: ['anchor'] } },
    { id: 'walker', type: 'game-ball', data: { ...B, x: 450, y: 660 } },
  ])
  let far = 450
  for (let i = 0; i < 60 * 20; i++) {
    w.step(1 / 60)
    const p = w.instances.find((x) => x.id === 'walker')
    if (!p) return { reached: true, far }
    far = Math.max(far, p.rt.p.x)
  }
  const p = w.instances.find((x) => x.id === 'walker')
  return { reached: p.rt.state === 'built' || p.rt.state === 'climb' || p.rt.state === 'walk', far }
}

const open = walkTo(false)
const blocked = walkTo(true)
check('по проходимой шар доходит до конструкции', open.reached || open.far > 620,
  `дальше всего x = ${open.far.toFixed(0)}, дошёл: ${open.reached}`)
check('через непроходимую — не проходит', !blocked.reached && blocked.far < 620,
  `дальше всего x = ${blocked.far.toFixed(0)} (граница 600), дошёл: ${blocked.reached}`)

// --- 4. на смертельной гибнут -------------------------------------------------
console.log('\n=== смертельная поверхность ===')

function drop(deadly) {
  const w = world([strip('a', 0, 1200, { deadly }), { id: 'b', type: 'game-ball', data: { ...B, x: 300, y: 300 } }])
  let lost = 0
  w.on('ball:lost', () => lost++)
  for (let i = 0; i < 180; i++) w.step(1 / 60)
  return { alive: w.instances.some((i) => i.id === 'b'), lost }
}
const onSpikes = drop(true)
const onGround = drop(false)
check('упавший на шипы шар гибнет', !onSpikes.alive && onSpikes.lost === 1,
  `жив: ${onSpikes.alive}, событий: ${onSpikes.lost}`)
check('на обычной земле — нет', onGround.alive && onGround.lost === 0)

// Ободом, а не серединой: шар задевает шип краем раньше, чем центром.
const w2 = world([
  strip('a', 0, 1200),
  { id: 'spike', type: 'terrain', data: { ...T, points: [[500, 640], [560, 640], [560, 700], [500, 700]], deadly: true } },
  { id: 'b', type: 'game-ball', data: { ...B, x: 487, y: 670 } },   // касается краем, середина снаружи
])
w2.step(1 / 60)
check('касание ободом уже смертельно', !w2.instances.some((i) => i.id === 'b'))

// --- 4b. отцепляющая поверхность ---------------------------------------------
// Так сделаны границы комнаты: упавшее на пол перестаёт быть частью постройки,
// иначе обломки висели бы на ней и после падения.
console.log('\n=== отцепляющая поверхность ===')

function fall(detaching) {
  const g = { id: 'g', type: 'terrain', data: { ...T, points: [[0, 600], [1600, 600], [1600, 900], [0, 900]], detaching } }
  const b = (id, x) => ({ id, type: 'game-ball', data: { ...B, x, y: 300, links: id === 'a' ? ['b'] : ['a'] } })
  const w = new World({ width: 1600, height: 900, gravity: { x: 0, y: 1800 }, entities: [g, b('a', 700), b('b', 790)] })
  w.step(1 / 60)
  const built = w.physics.links.length
  for (let i = 0; i < 300; i++) w.step(1 / 60)
  return { built, left: w.physics.links.length }
}
const intact = fall(false)
const knocks = fall(true)
equal('на обычном полу постройка цела', `${intact.built}/${intact.left}`, '1/1')
equal('на отцепляющем — распалась', `${knocks.built}/${knocks.left}`, '1/0')

// --- 4c. знак «стоп» ----------------------------------------------------------
// Не обрыв и не стена: шар доходит и поворачивает обратно.
console.log('\n=== знак «стоп» ===')

function stroll(stopsign) {
  const w = new World({
    width: 1600, height: 900, gravity: { x: 0, y: 1800 },
    entities: [
      strip('a', 0, 600),
      strip('b', 600, 1300, { stopsign }),
      { id: 'anchor', type: 'game-ball', data: { ...B, x: 700, y: 660, static: true } },
      { id: 'hang', type: 'game-ball', data: { ...B, x: 700, y: 600, links: ['anchor'] } },
      { id: 'walker', type: 'game-ball', data: { ...B, x: 450, y: 660 } },
    ],
  })
  let far = 450
  for (let i = 0; i < 60 * 20; i++) {
    w.step(1 / 60)
    const p = w.instances.find((x) => x.id === 'walker')
    if (!p) return Infinity
    far = Math.max(far, p.rt.p.x)
  }
  return far
}
check('без знака шар доходит до конструкции', stroll(false) > 620 || stroll(false) === Infinity)
check('со знаком поворачивает у границы', stroll(true) < 640,
  `дальше всего x = ${stroll(true).toFixed(0)} (граница 600)`)

// --- 5. старое содержимое не поехало -----------------------------------------
console.log('\n=== содержимое без новых полей ===')

const bare = { id: 't', type: 'terrain', data: { points: T.points ? [...T.points] : [], smoothness: 0.35, fill: '#2a3326', edge: '#66804f' } }
bare.data.points = [[0, 700], [1200, 700], [1200, 760], [0, 760]]
const runs = (ent) => {
  const w = world([ent, { id: 'b', type: 'game-ball', data: { ...B, x: 300, y: 300 } }])
  for (let i = 0; i < 120; i++) w.step(1 / 60)
  const p = w.instances.find((i) => i.id === 'b').rt.p
  return [+p.x.toFixed(6), +p.y.toFixed(6)]
}
const a = runs(bare), b = runs(strip('t', 0, 1200))
check('рельеф без walkable/deadly ведёт себя как с умолчаниями',
  a[0] === b[0] && a[1] === b[1], `без полей (${a}), с полями (${b})`)

// --- 6. редактор --------------------------------------------------------------
console.log('\n=== редактор ===')

for (const type of ['terrain', 'object']) {
  const keys = getEntity(type).editor.props().map((f) => f.key)
  check(`${type}: обе ручки в инспекторе`, keys.includes('walkable') && keys.includes('deadly'))
}
const plain = getEntity('terrain').shapes({ ...T, points: [[0, 0], [10, 0], [10, 10]] }, null, null)
const hazard = getEntity('terrain').shapes({ ...T, points: [[0, 0], [10, 0], [10, 10]], deadly: true }, null, null)
check('опасный контур выглядит иначе', hazard.length === plain.length + 1 && hazard.at(-1).dash,
  `обычный ${plain.length} фигур, опасный ${hazard.length}`)

// --- узел постройки цепляется --------------------------------------------------
// Круглое тело катится — это верно для камня и бочки, но не для узла постройки:
// он держится за землю. Без этого нога тихо уезжает по пологому склону, и
// постройка съезжает целиком: в `RedCarpet` мост так уходил в овраг и
// проваливался за край мира.
console.log('\n=== узел постройки цепляется за землю ===')
{
  const T = getEntity('terrain').defaults()
  const B = { ...getEntity('game-ball').defaults(), climber: false, jump: 0, speed: 0, walkForce: 0 }
  const slide = (built) => {
    const w = new World({
      width: 1200, height: 800, gravity: { x: 0, y: 1800 },
      entities: [
        { id: 'g', type: 'terrain', data: { ...T, points: [[0, 500], [1200, 700], [1200, 800], [0, 600]] } },
        { id: 'a', type: 'game-ball', data: { ...B, x: 500, y: 480, ...(built ? { links: ['b'] } : {}) } },
        { id: 'b', type: 'game-ball', data: { ...B, x: 610, y: 480, ...(built ? { links: ['a'] } : {}) } },
      ],
    })
    const one = w.instances.find((i) => i.id === 'a')
    const x0 = one.rt.p.x
    for (let i = 0; i < 300; i++) w.step(1 / 60)
    return +(one.rt.p.x - x0).toFixed(0)
  }

  const loose = slide(false)
  const node = slide(true)
  // Уклон пологий, поэтому и разница в десятках пикселей, а не в сотнях: важно
  // не то, что узел совсем не дрогнул, а что он держится там, где одинокий уже
  // уехал втрое дальше.
  check('одинокий шар по склону катится', Math.abs(loose) > 30, `уехал на ${loose} px`)
  check('а узел постройки держится', Math.abs(node) < Math.abs(loose) / 2.5, `сдвинулся на ${node} против ${loose} px`)
}

// --- гость на чужой постройке -------------------------------------------------
// У шара два веса: свой и башенный. Идущий по связям держится за них руками, а
// не давит сверху, и для постройки он такой же жилец, как её собственный узел.
// Без этого четверо гостей весят вдесятеро больше того, по чему идут.
console.log('\n=== вес гостя ===')
{
  const B = getEntity('game-ball').defaults()
  const weigh = (data) => {
    const w = new World({
      width: 800, height: 600, gravity: { x: 0, y: 0 },
      entities: [{ id: 'b', type: 'game-ball', data: { ...B, x: 400, y: 300, ...data } }],
    })
    w.step(1 / 60)
    const one = w.instances[0]
    one.rt.state = 'walk'
    w.step(1 / 60)
    return one.rt.p.mass
  }

  // Обычная тянучка: в гостях весит как узел, вдесятеро меньше своего.
  // Вес хранится дробью одинарной точности, поэтому сверяем с допуском.
  near('обычный гость весит как узел', weigh({ mass: 1, builtMass: 0.1 }), 0.1, 1e-6)
  // Летающий: у него башенный вес БОЛЬШЕ своего — он тянет тем сильнее, чем
  // прочнее сидит. В гостях он не должен становиться тяжелее, чем был.
  near('летающий гость не тяжелеет', weigh({ mass: 1, builtMass: -5 }), 1, 1e-6)
}
