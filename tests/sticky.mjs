// Два правила про то, когда шар оказывается в конструкции.
//
// Предел скорости: брошенный на лету мимо постройки пролетает, а не прилипает к
// первой же связи. Смысл у него появился вместе с рукой-пружиной — пока рука
// была телепортом, отпущенный шар всегда стоял.
//
// Самоцепляние: запущенный Pilot пристаёт к тому, во что попал, сам, без того
// чтобы игрок отпустил его именно там.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, equal } from './assert.mjs'

const def = getEntity('game-ball')
const B = { ...def.defaults(), minLinks: 1, maxLinks: 2, range: 300, climber: false, jump: 0, speed: 0, walkForce: 0 }
const world = (extra, free = {}) => new World({
  width: 1600, height: 900, gravity: { x: 0, y: 0 },
  entities: [
    { id: 'a', type: 'game-ball', data: { ...B, x: 800, y: 300, static: true, links: ['c'] } },
    { id: 'c', type: 'game-ball', data: { ...B, x: 800, y: 420, links: ['a'] } },
    { id: 'f', type: 'game-ball', data: { ...B, x: 300, y: 420, ...extra, ...free } },
  ],
})
const inst = (w) => w.instances.find((i) => i.id === 'f')

console.log('=== предел скорости ===')

// Игрок ведёт шар рукой к конструкции и отпускает, не останавливая руки.
// Курсор в миг отпускания стоит в одном и том же месте, а вот с какой скоростью
// шар туда пришёл — разное: в этом вся разница между случаями.
function releaseNear(speed, limit) {
  const w = world({ attachSpeed: limit })
  const b = inst(w)
  w.step(1 / 60)
  b.def.pointer.down(b.rt, b.ctx, { x: b.rt.p.x, y: b.rt.p.y }, b.data)

  const step = speed / 60
  for (let x = 300; x < 700; x += step) {
    b.def.pointer.move(b.rt, b.ctx, { x: Math.min(700, x + step), y: 420 }, b.data)
    w.step(1 / 60)
  }

  b.def.pointer.up(b.rt, b.ctx, { x: 700, y: 420 }, b.data)
  return { links: b.rt.p.links.length, v: Math.hypot(b.rt.p.vx, b.rt.p.vy) }
}

const fast = releaseNear(2400, 1000)
const slow = releaseNear(300, 1000)
check('быстрый пролетает мимо', fast.links === 0, `скорость ${fast.v.toFixed(0)} px/с, связей ${fast.links}`)
check('медленный цепляется', slow.links > 0, `скорость ${slow.v.toFixed(0)} px/с, связей ${slow.links}`)
equal('без предела цепляется и быстрый', releaseNear(2400, 0).links > 0, true)

console.log('\n=== цепляется сам ===')

{
  // Запущенный шар летит к конструкции и пристаёт, хотя его никто там не отпускал.
  const w = world({ autoAttach: true })
  const b = inst(w)
  w.step(1 / 60)
  b.ctx.setVelocity(b.rt.p, 900, 0)
  for (let i = 0; i < 90; i++) w.step(1 / 60)
  check('долетел и пристал', b.rt.p.links.length > 0, `связей ${b.rt.p.links.length}, состояние ${b.rt.state}`)
}

{
  const w = world({})
  const b = inst(w)
  w.step(1 / 60)
  b.ctx.setVelocity(b.rt.p, 900, 0)
  for (let i = 0; i < 90; i++) w.step(1 / 60)
  equal('а обычный пролетает насквозь', b.rt.p.links.length, 0)
}

{
  // Предел скорости держит и самоцепляние: слишком быстрый пролетает и тут.
  const w = world({ autoAttach: true, attachSpeed: 400 })
  const b = inst(w)
  w.step(1 / 60)
  b.ctx.setVelocity(b.rt.p, 1500, 0)
  for (let i = 0; i < 60; i++) w.step(1 / 60)
  equal('слишком быстрый не пристаёт даже сам', b.rt.p.links.length, 0)
}
