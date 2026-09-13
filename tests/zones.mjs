// Поверхность, которая действует, но не толкает; поверхность, сквозь которую
// проходят тела; поверхность, сквозь которую строят.
//
// Все три пришли из чужого набора, и каждую там не заметить нельзя: у девяти
// уровней датчики — «зона гибели», «зона отцепления», «область конца уровня», —
// у семи механизм заходит в неподвижную геометрию (голова на шее, рука в
// гнезде), а у тридцати пяти из сорока семи строить сквозь стены можно.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check } from './assert.mjs'

const B = getEntity('game-ball').defaults()
const T = getEntity('terrain').defaults()
const O = getEntity('object').defaults()

const box = (id, x1, y1, x2, y2, extra = {}) => ({
  id, type: 'terrain',
  data: { ...T, points: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]], ...extra },
})
const world = (ents) => new World({ width: 1600, height: 900, gravity: { x: 0, y: 1800 }, entities: ents })
const run = (w, sec) => { for (let i = 0; i < sec * 60; i++) w.step(1 / 60) }
const ballOf = (w, id) => w.instances.find((i) => i.id === id)

// --- 1. нетвёрдая зона ---------------------------------------------------------
console.log('=== нетвёрдая зона ===')

{
  const w = world([
    box('floor', 0, 800, 1600, 900),
    box('zone', 200, 500, 600, 560, { solid: false }),
    { id: 'b', type: 'game-ball', data: { ...B, x: 400, y: 300 } },
  ])
  run(w, 2)
  const y = ballOf(w, 'b').rt.p.y
  check('шар пролетает зону насквозь и ложится на пол', y > 770, `y = ${y.toFixed(1)}`)
  const ctx = w.instances[0].ctx
  check('опорой зона не считается', ctx.solidAt(400, 530) === false)
}

{
  const w = world([
    box('floor', 0, 800, 1600, 900),
    box('zone', 200, 500, 600, 560, { solid: false, deadly: true }),
    { id: 'b', type: 'game-ball', data: { ...B, x: 400, y: 300 } },
  ])
  run(w, 2)
  check('но губить не перестаёт', !w.instances.some((i) => i.id === 'b'))
}

{
  const w = world([
    box('floor', 0, 800, 1600, 900),
    box('wall', 300, 600, 340, 800, { solid: false }),
  ])
  const ctx = w.instances[0].ctx
  check('запрет строить сквозь — отдельная настройка, нетвёрдость его не снимает', ctx.isBlocked({ x: 200, y: 700 }, { x: 450, y: 700 }) === true)
  const w2 = world([
    box('floor', 0, 800, 1600, 900),
    box('wall', 300, 600, 340, 800, { blocksLinks: false }),
  ])
  check('сквозь стену с выключенным запретом строят', w2.instances[0].ctx.isBlocked({ x: 200, y: 700 }, { x: 450, y: 700 }) === false)
}

// --- 2. поверхность, сквозь которую проходят тела ------------------------------
console.log('\n=== сквозь неё проходят тела ===')

function dropBodyOn(touches) {
  const w = world([
    box('floor', 0, 800, 1600, 900),
    box('shelf', 0, 500, 1600, 540, { touchesBodies: touches }),
    { id: 'o', type: 'object', data: { ...O, points: [[380, 300], [420, 300], [420, 340], [380, 340]], mass: 4 } },
    { id: 'b', type: 'game-ball', data: { ...B, x: 700, y: 300 } },
  ])
  run(w, 2)
  const o = ballOf(w, 'o').rt.verts
  const oy = Math.max(...o.map((v) => v.y))
  const by = ballOf(w, 'b').rt.p.y
  return { oy, by }
}

const on = dropBodyOn(true)
const off = dropBodyOn(false)
check('обычная полка держит тело', on.oy < 505, `низ тела ${on.oy.toFixed(1)}`)
check('полка для тел пропускает тело до пола', off.oy > 790, `низ тела ${off.oy.toFixed(1)}`)
check('а шар на ней стоит как стоял', Math.abs(off.by - on.by) < 1 && off.by < 500, `шар ${off.by.toFixed(1)} против ${on.by.toFixed(1)}`)

{
  const w = world([
    box('floor', 0, 800, 1600, 900),
    { id: 'o', type: 'object', data: { ...O, points: [[380, 300], [420, 300], [420, 340], [380, 340]], mass: 4, solid: false } },
    { id: 'b', type: 'game-ball', data: { ...B, x: 400, y: 200 } },
  ])
  run(w, 2)
  const oy = Math.max(...ballOf(w, 'o').rt.verts.map((v) => v.y))
  const by = ballOf(w, 'b').rt.p.y
  check('нетвёрдое тело проваливается сквозь пол', oy > 900, `низ тела ${oy.toFixed(1)}`)
  check('и шар сквозь него падает на пол', by > 770, `шар ${by.toFixed(1)}`)
}
