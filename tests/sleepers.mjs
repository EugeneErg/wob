// Спящие шары и слишком быстрые.
//
// Спящего держит то, что ему назначено: весь, только вбок или ничего. В чужом
// наборе спящие держатся весь — без этого спящие балуны уплывают к потолку. А
// «только вбок» нужно уже нашим уровням: спящий не катится и не съезжает, но
// падает и тонет, когда из-под него выкапывают песок.
//
// Просыпаясь, шар подпрыгивает: прыжок и есть первое, чем он себя показывает.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, equal, near } from './assert.mjs'

const T = getEntity('terrain').defaults()
const B = { ...getEntity('game-ball').defaults(), minLinks: 1, maxLinks: 2, range: 300 }
const world = (ents) => new World({
  width: 1600, height: 1000, gravity: { x: 0, y: 1800 },
  entities: [{ id: 'g', type: 'terrain', data: { ...T, points: [[0, 900], [1600, 900], [1600, 1000], [0, 1000]] } }, ...ents],
})
const run = (w, sec) => { for (let i = 0; i < sec * 60; i++) w.step(1 / 60) }
const at = (w, id) => w.instances.find((i) => i.id === id)?.rt

console.log('=== спящий висит ===')

{
  const w = world([{ id: 's', type: 'game-ball', data: { ...B, x: 700, y: 300, asleep: true, sleepHold: 'place' } }])
  run(w, 2)
  near('спящий висит там, где его поставили', at(w, 's').p.y, 300, 1)
}
{
  // Умолчание — прежнее поведение: спящий падает. Иначе включённый признак
  // менял бы уже сделанное: спящий шар переставал бы подниматься в восходящем
  // потоке, и две старые проверки это сразу показали.
  const w = world([{ id: 's', type: 'game-ball', data: { ...B, x: 700, y: 300, asleep: true } }])
  run(w, 2)
  check('а без признака падает, как падал всегда', at(w, 's').p.y > 800, `y = ${at(w, 's').p.y.toFixed(0)}`)
}

console.log('\n=== держится только вбок ===')

{
  // Наклонный пол: спящий на нём не съезжает, но остаётся тяжёлым.
  const slope = { ...T, points: [[0, 700], [1600, 900], [1600, 1000], [0, 800]] }
  const roll = (hold) => {
    const w = new World({
      width: 1600, height: 1000, gravity: { x: 0, y: 1800 },
      entities: [
        { id: 'g', type: 'terrain', data: slope },
        { id: 's', type: 'game-ball', data: { ...B, x: 400, y: 700, asleep: true, sleepHold: hold } },
      ],
    })
    run(w, 2)
    return at(w, 's').p
  }

  const free = roll('none')
  const held = roll('sideways')
  check('без удержания спящий съезжает по склону', Math.abs(free.x - 400) > 40, `сдвинулся на ${(free.x - 400).toFixed(0)} px`)
  // Не ноль, а несколько пикселей: упав на склон, шар расталкивается с ним, и
  // это расталкивание — не качение. Против ста тридцати шести разница видна.
  check('с боковым удержанием почти не сдвинулся', Math.abs(held.x - 400) < 10, `сдвинулся на ${(held.x - 400).toFixed(1)} px`)
  check('но вниз опустился — тяжесть при нём', held.y > 730, `с 700 до ${held.y.toFixed(0)}`)
}

console.log('\n=== просыпается ===')

// Якорь со связью подъезжает к спящему: тот просыпается от касания.
function wakeNear(extra) {
  const w = world([
    { id: 'a', type: 'game-ball', data: { ...B, x: 700, y: 300, static: true, links: ['b'] } },
    { id: 'b', type: 'game-ball', data: { ...B, x: 700, y: 360, links: ['a'] } },
    { id: 's', type: 'game-ball', data: { ...B, x: 700, y: 390, asleep: true, ...extra } },
  ])
  // Меряем самый быстрый взлёт за полсекунды: подпрыгнув, шар тут же цепляется
  // к подошедшей конструкции, и к концу отрезка скорости уже не останется.
  let up = 0
  for (let i = 0; i < 30; i++) { w.step(1 / 60); up = Math.min(up, at(w, 's').p.vy) }
  return { woke: !at(w, 's').asleep, up }
}

equal('касание конструкции будит', wakeNear({}).woke, true)
check('без прыжка просто повисает', Math.abs(wakeNear({}).up) < 200, `скорость ${wakeNear({}).up.toFixed(0)}`)
check('с прыжком отталкивается вверх', wakeNear({ wakeJump: true }).up < -400,
  `скорость ${wakeNear({ wakeJump: true }).up.toFixed(0)}`)

