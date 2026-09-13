// Блоки: стопка, замирание и захват за точку.
//
// В чужом наборе глыбы и окна — такие же шары, только прямоугольные и не
// цепляющиеся в конструкцию (`strands="0"`). Играются они руками, и держится
// эта игра на трёх признаках: `stacking` — они лежат друг на друге,
// `autodisable` — остановившийся держится намертво, `hingedrag` — берут за то
// место, куда щёлкнули, и вокруг него же он качается.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, near } from './assert.mjs'

const T = getEntity('terrain').defaults()
const BLOCK = {
  ...getEntity('game-ball').defaults(),
  minLinks: 0, maxLinks: 0, climber: false, jump: 0, speed: 0, walkForce: 0,
  // Как глыба из набора: видимый размер — (halfW + r) × 2, то есть 100 × 100.
  halfW: 25, halfH: 25, r: 25, mass: 20,
}
const world = (ents) => new World({
  width: 1600, height: 900, gravity: { x: 0, y: 1800 },
  entities: [{ id: 'g', type: 'terrain', data: { ...T, points: [[0, 800], [1600, 800], [1600, 900], [0, 900]] } }, ...ents],
})
const run = (w, sec) => { for (let i = 0; i < sec * 60; i++) w.step(1 / 60) }
const at = (w, id) => w.instances.find((i) => i.id === id)?.rt?.p

console.log('=== стопка ===')

function pileOf(stacks) {
  const w = world([0, 1, 2].map((i) => ({
    id: `b${i}`, type: 'game-ball',
    data: { ...BLOCK, x: 700, y: 690 - i * 104, stacks },
  })))
  run(w, 3)
  return [0, 1, 2].map((i) => +at(w, `b${i}`).y.toFixed(0))
}

const merged = pileOf(false)
const piled = pileOf(true)
check('обычные проваливаются друг в друга и лежат в одном месте',
  Math.max(...merged) - Math.min(...merged) < 10, merged.join(', '))
check('складывающиеся стоят стопкой', piled[0] - piled[1] > 90 && piled[1] - piled[2] > 90, piled.join(', '))

console.log('\n=== замирание ===')

// Выдёргиваем нижний из стопки. Замирающие верхние остаются висеть, обычные
// осыпаются — в этом вся картинка.
function pullBottom(freeze) {
  const w = world([0, 1, 2].map((i) => ({
    id: `b${i}`, type: 'game-ball',
    data: { ...BLOCK, x: 700, y: 690 - i * 104, stacks: true, freezeWhenStill: freeze },
  })))
  run(w, 3)
  const top = at(w, 'b2').y
  const b = w.instances.find((i) => i.id === 'b0')
  b.def.pointer.down(b.rt, b.ctx, { x: b.rt.p.x, y: b.rt.p.y }, b.data)
  // Рука не переставляет блок мгновенно, а тянет: даём ей дотянуть.
  b.def.pointer.move(b.rt, b.ctx, { x: 200, y: 400 }, b.data)
  run(w, 0.5)
  b.def.pointer.up(b.rt, b.ctx, { x: 200, y: 400 }, b.data)
  run(w, 1)
  return +(at(w, 'b2').y - top).toFixed(1)
}

check('без замирания верхний оседает', pullBottom(false) > 20, `просел на ${pullBottom(false)} px`)
check('с замиранием остаётся висеть', Math.abs(pullBottom(true)) < 2, `сдвинулся на ${pullBottom(true)} px`)

{
  const w = world([{ id: 'b', type: 'game-ball', data: { ...BLOCK, x: 700, y: 700, freezeWhenStill: true } }])
  run(w, 2)
  const b = w.instances.find((i) => i.id === 'b')
  check('замёрзший закреплён', b.rt.p.pinned === true && b.rt.frozen === true)
  b.def.pointer.down(b.rt, b.ctx, { x: b.rt.p.x, y: b.rt.p.y }, b.data)
  check('и оживает, стоит взять его в руку', b.rt.frozen === false)
}

console.log('\n=== захват за точку ===')

{
  const w = world([{ id: 'b', type: 'game-ball', data: { ...BLOCK, x: 700, y: 400, hingeDrag: true, halfW: 87, halfH: 12, r: 12 } }])
  run(w, 0.2)
  const b = w.instances.find((i) => i.id === 'b')
  // Берём за левый край бруса и несём вправо.
  b.def.pointer.down(b.rt, b.ctx, { x: 610, y: 400 }, b.data)
  b.def.pointer.move(b.rt, b.ctx, { x: 900, y: 400 }, b.data)
  run(w, 0.02)
  const held = at(w, 'b')
  const c = Math.cos(held.angle), sn = Math.sin(held.angle)
  const grab = {
    x: held.x + (b.rt.hinge.lx * c - b.rt.hinge.ly * sn),
    y: held.y + (b.rt.hinge.lx * sn + b.rt.hinge.ly * c),
  }
  near('схваченное место остаётся под курсором, x', grab.x, 900, 1)
  near('и y', grab.y, 400, 1)

  run(w, 1)
  check('а брус качается вокруг него', Math.abs(at(w, 'b').angle) > 0.2,
    `повернулся на ${(at(w, 'b').angle * 180 / Math.PI).toFixed(1)}°`)
}

{
  const w = world([{ id: 'b', type: 'game-ball', data: { ...BLOCK, x: 700, y: 400, halfW: 87, halfH: 12, r: 12 } }])
  run(w, 0.2)
  const b = w.instances.find((i) => i.id === 'b')
  b.def.pointer.down(b.rt, b.ctx, { x: 610, y: 400 }, b.data)
  b.def.pointer.move(b.rt, b.ctx, { x: 900, y: 400 }, b.data)
  run(w, 1)
  // Не ровно 900: тяжесть тянет вниз, и пружина держит блок с небольшим
  // провисанием — тем большим, чем он тяжелее. Это и есть вес в руке.
  near('без захвата за точку шар идёт к курсору серединой', at(w, 'b').x, 900, 15)
}

console.log('\n=== вес в руке ===')

// Рука тянет шар к курсору пружиной, а не переставляет его туда. Поэтому вес в
// руке что-то значит: тяжёлое отстаёт. В чужом наборе у глыбы он вшестеро
// меньше собственного — иначе её не поворочать.
{
  const lag = (dragMass) => {
    const w = world([{ id: 'b', type: 'game-ball', data: { ...BLOCK, x: 300, y: 400, mass: 20, dragMass } }])
    run(w, 0.2)
    const b = w.instances.find((i) => i.id === 'b')
    b.def.pointer.down(b.rt, b.ctx, { x: 300, y: 400 }, b.data)
    // Курсор уезжает вбок и останавливается; смотрим, насколько шар отстал.
    for (let i = 0; i < 12; i++) { b.def.pointer.move(b.rt, b.ctx, { x: 900, y: 400 }, b.data); w.step(1 / 60) }
    return +(900 - at(w, 'b').x).toFixed(0)
  }

  const heavy = lag(0)
  const light = lag(3.33)
  check('тяжёлый заметно отстаёт от курсора', heavy > 40, `отстал на ${heavy} px`)
  check('облегчённый в руке поспевает', light < heavy / 2, `отстал на ${light} px против ${heavy}`)
}

console.log('\n=== бросок ===')

// Отпущенный на ходу шар улетает: рука передала ему скорость. С телепортом он
// просто падал бы на месте, и приёма, который в исходнике работает, у нас бы не
// было вовсе.
{
  const w = world([{ id: 'b', type: 'game-ball', data: { ...BLOCK, x: 300, y: 300, mass: 2 } }])
  run(w, 0.2)
  const b = w.instances.find((i) => i.id === 'b')
  b.def.pointer.down(b.rt, b.ctx, { x: 300, y: 300 }, b.data)
  for (let i = 1; i <= 12; i++) { b.def.pointer.move(b.rt, b.ctx, { x: 300 + i * 40, y: 300 }, b.data); w.step(1 / 60) }
  b.def.pointer.up(b.rt, b.ctx, { x: 780, y: 300 }, b.data)
  const flung = Math.hypot(at(w, 'b').vx, at(w, 'b').vy)
  check('отпущенный на ходу летит дальше', flung > 400, `скорость ${flung.toFixed(0)} px/с`)
}
