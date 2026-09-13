// Что игроку можно сделать с шаром рукой.
//
// В чужом наборе это три признака и одно расстояние, и каждый меняет игру:
// обычный шар из постройки не вынуть вовсе (`detachable="false"` у 33 видов из
// 49), механизмы не берутся в руку (`draggable="false"`), а вынимаемый выходит
// не сразу — его надо оттянуть на `maxlen` из `detachstrand`. Без этого любую
// постройку там можно было разобрать и переставить, и головоломки теряли смысл.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, equal, near } from './assert.mjs'
import { EVENTS } from '../src/core/globals.js'

const D = { ...getEntity('game-ball').defaults(), minLinks: 1, maxLinks: 2 }
const world = (ents, g = 0) => new World({ width: 1600, height: 900, gravity: { x: 0, y: g }, entities: ents })
const step = (w, n) => { for (let i = 0; i < n; i++) w.step(1 / 60) }
const inst = (w, id) => w.instances.find((i) => i.id === id)

// Постройка: якорь и прицепленный к нему шар.
function pair(extra = {}) {
  const w = world([
    { id: 'anchor', type: 'game-ball', data: { ...D, x: 400, y: 400, static: true, links: ['b'] } },
    { id: 'b', type: 'game-ball', data: { ...D, x: 520, y: 400, links: ['anchor'], ...extra } },
  ])
  step(w, 2)
  return w
}

// Игрок жмёт на шар, тянет к `to` и отпускает.
function pull(w, id, to) {
  const b = inst(w, id)
  const at = { x: b.rt.p.x, y: b.rt.p.y }
  if (!b.def.pointer.hit(b.rt, b.ctx, at, b.data)) return false
  b.def.pointer.down(b.rt, b.ctx, at, b.data)
  for (let k = 1; k <= 10; k++) {
    const pt = { x: at.x + (to.x - at.x) * k / 10, y: at.y + (to.y - at.y) * k / 10 }
    b.def.pointer.move(b.rt, b.ctx, pt, b.data)
    w.step(1 / 60)
  }
  b.def.pointer.up(b.rt, b.ctx, to, b.data)
  step(w, 2)
  return true
}

console.log('=== вынуть из постройки ===')

{
  const w = pair()
  equal('обычный вынимаемый выходит сразу', pull(w, 'b', { x: 900, y: 700 }) && w.physics.links.length, 0)
}
{
  const w = pair({ detachable: false })
  equal('невынимаемый в руку не берётся', pull(w, 'b', { x: 900, y: 700 }), false)
  equal('и связь цела', w.physics.links.length, 1)
}
{
  const w = pair({ detachDist: 60 })
  const moves = []
  w.on(EVENTS.move, (e) => moves.push(e))
  pull(w, 'b', { x: 540, y: 400 })
  equal('не дотянул — остался в постройке', w.physics.links.length, 1)
  equal('и хода это не стоило', moves.length, 0)
  check('связи снова видны', w.physics.links.every((l) => l.visible))
  equal('состояние — снова в постройке', inst(w, 'b').rt.state, 'built')
  pull(w, 'b', { x: 900, y: 700 })
  equal('дотянул — вышел', w.physics.links.length, 0)
  equal('и это ход', moves.length, 1)
}

console.log('\n=== взять в руку ===')

{
  const w = world([{ id: 'b', type: 'game-ball', data: { ...D, x: 400, y: 400, draggable: false } }])
  step(w, 1)
  const b = inst(w, 'b')
  equal('не берущийся в руку не берётся', b.def.pointer.hit(b.rt, b.ctx, { x: 400, y: 400 }, b.data), false)
}

console.log('\n=== лазание ===')

function climbWith(climber) {
  const T = getEntity('terrain').defaults()
  const w = world([
    { id: 'g', type: 'terrain', data: { ...T, points: [[0, 780], [1600, 780], [1600, 900], [0, 900]] } },
    { id: 'a1', type: 'game-ball', data: { ...D, x: 700, y: 763, static: true, links: ['top'] } },
    { id: 'a2', type: 'game-ball', data: { ...D, x: 820, y: 763, static: true, links: ['top'] } },
    { id: 'top', type: 'game-ball', data: { ...D, x: 760, y: 660, links: ['a1', 'a2'] } },
    { id: 'w', type: 'game-ball', data: { ...D, x: 640, y: 763, climber } },
  ], 1800)
  let climbed = false
  for (let i = 0; i < 60 * 8; i++) {
    w.step(1 / 60)
    const st = inst(w, 'w').rt.state
    if (st === 'climb' || st === 'walk') climbed = true
  }
  return climbed
}
equal('лазающий залезает на постройку', climbWith(true), true)
equal('нелазающий — нет', climbWith(false), false)

console.log('\n=== поворот ===')

{
  const w = world([{ id: 'b', type: 'game-ball', data: { ...D, x: 400, y: 400, static: true, angle: 90, halfW: 40, halfH: 5 } }])
  near('поворот доезжает до тела в радианах', inst(w, 'b').rt.p.angle, Math.PI / 2, 1e-6)
}

console.log('\n=== шар, которому строить нечем ===')

{
  const w = world([
    { id: 'anchor', type: 'game-ball', data: { ...D, x: 400, y: 400, static: true } },
    { id: 'b', type: 'game-ball', data: { ...D, x: 900, y: 700, minLinks: 0, maxLinks: 0 } },
  ])
  step(w, 1)
  pull(w, 'b', { x: 480, y: 400 })
  equal('уроненный у опоры в постройку не встаёт', w.physics.links.length, 0)
  equal('и остаётся свободным', inst(w, 'b').rt.state, 'free')
}
{
  const w = world([
    { id: 'anchor', type: 'game-ball', data: { ...D, x: 400, y: 400, static: true } },
    { id: 'b', type: 'game-ball', data: { ...D, x: 900, y: 700, minLinks: 1, maxLinks: 1 } },
  ])
  step(w, 1)
  pull(w, 'b', { x: 480, y: 400 })
  equal('а однозвенный встаёт на одну связь', w.physics.links.length, 1)
}
