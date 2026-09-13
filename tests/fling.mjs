// Запуск из руки: Bit и Pilot.
//
// Такой шар не носят, а целятся им: он стоит на месте, от него к курсору тянется
// стрелка, и отпущенный он улетает туда, куда она смотрит. Длина стрелки и есть
// сила, а дальше предела она не растёт. Скорость делится на массу, поэтому
// лёгкий улетает дальше тяжёлого при тех же настройках — так сказано в описании
// чужого формата.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, equal, near } from './assert.mjs'

const T = getEntity('terrain').defaults()
const SHOT = {
  ...getEntity('game-ball').defaults(),
  minLinks: 0, maxLinks: 0, jump: 0, speed: 0, walkForce: 0, climber: false,
  flingRange: 200, flingPush: 950, mass: 1,
}
const world = (extra) => new World({
  width: 2400, height: 1200, gravity: { x: 0, y: 1800 },
  entities: [
    { id: 'g', type: 'terrain', data: { ...T, points: [[0, 1000], [2400, 1000], [2400, 1100], [0, 1100]] } },
    { id: 'b', type: 'game-ball', data: { ...SHOT, x: 300, y: 960, ...extra } },
  ],
})
const shoot = (w, to) => {
  const b = w.instances.find((i) => i.id === 'b')
  w.step(1 / 60)
  b.def.pointer.down(b.rt, b.ctx, { x: b.rt.p.x, y: b.rt.p.y }, b.data)
  b.def.pointer.move(b.rt, b.ctx, to, b.data)
  const aiming = b.rt.state
  b.def.pointer.up(b.rt, b.ctx, to, b.data)
  const v = Math.hypot(b.rt.p.vx, b.rt.p.vy)
  let far = 0
  for (let i = 0; i < 300; i++) { w.step(1 / 60); far = Math.max(far, b.rt.p.x - 300) }
  return { aiming, v: +v.toFixed(0), far: +far.toFixed(0) }
}

console.log('=== целятся, а не носят ===')

const up45 = { x: 300 + 141, y: 960 - 141 }
const full = shoot(world({}), up45)
equal('пока целятся, шар не в руке, а на прицеле', full.aiming, 'aim')
near('полная оттяжка даёт объявленный толчок', full.v, 950, 20)
check('и уносит за пятьсот пикселей', full.far > 500, `улетел на ${full.far} px`)

console.log('\n=== сила — это длина стрелки ===')

const half = shoot(world({}), { x: 300 + 71, y: 960 - 71 })
near('половина оттяжки — половина скорости', half.v, 475, 20)
check('и заметно ближе', half.far < full.far / 2 + 40, `${half.far} против ${full.far} px`)

const over = shoot(world({}), { x: 300 + 600, y: 960 - 600 })
near('дальше предела тянуть бесполезно', over.v, full.v, 5)

console.log('\n=== лёгкий летит дальше ===')

const heavy = shoot(world({ mass: 2 }), up45)
near('вдвое тяжелее — вдвое медленнее', heavy.v, full.v / 2, 20)

console.log('\n=== обычный шар по-прежнему носят ===')

{
  const w = world({ flingRange: 0, flingPush: 0 })
  const b = w.instances.find((i) => i.id === 'b')
  w.step(1 / 60)
  b.def.pointer.down(b.rt, b.ctx, { x: b.rt.p.x, y: b.rt.p.y }, b.data)
  equal('без настроек запуска шар берут в руку', b.rt.state, 'drag')
  // Рука тянет шар к курсору, а не переставляет его: даём ей дотянуть.
  b.def.pointer.move(b.rt, b.ctx, { x: 700, y: 500 }, b.data)
  for (let i = 0; i < 60; i++) w.step(1 / 60)
  b.def.pointer.up(b.rt, b.ctx, { x: 700, y: 500 }, b.data)
  near('и он приходит туда, куда его довели', b.rt.p.x, 700, 10)
}
