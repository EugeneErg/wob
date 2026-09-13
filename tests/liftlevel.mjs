import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { level } from './level.mjs'
const lvl = level('lvl-lift')
const w = new World(structuredClone(lvl))
let got = 0
w.on('goal:progress', (e) => (got += e.delta))
const run = (n) => { for (let i = 0; i < n; i++) w.step(1 / 60) }
const balls = () => w.instances.filter((x) => x.type === 'game-ball')
const slab = () => w.instances.find((x) => x.type === 'object').rt.verts
const top = () => Math.min(...slab().map((p) => p.y))

run(180)
console.log('старт: верх плиты', top().toFixed(0), '| ползут по конструкции', balls().filter((b) => b.rt.state === 'walk').length)

// игрок цепляет летающие шары к конструкции на плите
let used = 0
// Целимся по живой конструкции, а не по вписанным числам: рука тянет шар к
// курсору, и пока она его ведёт, конструкция успевает сместиться. Вписанные
// точки были подогнаны под прежнюю руку-телепорт и промахивались бы мимо.
for (const b of balls().filter((q) => q.data.builtMass < 0)) {
  if (used >= 4) break
  const p = b.rt.p
  // Цепляем к САМОМУ ВЕРХУ постройки, по сторонам от него: так поступил бы и
  // игрок, которому надо её поднять. Прежде бралась четвёрка верхних точек по
  // очереди, и исход зависел от того, какие именно точки нашлись, — то есть
  // проверка мерила выбор места, а не подъём.
  const spots = b.ctx.query((q) => q.attachable).sort((x, y) => x.y - y.y)
  const spot = spots[0]
  const drop = { x: spot.x + (used % 2 ? 45 : -45), y: spot.y - 34 }
  w.pointerDown({ x: p.x, y: p.y })
  for (let k = 0; k < 12; k++) { w.pointerMove(drop); w.step(1 / 60) }
  w.pointerUp(drop)
  run(40)
  if (b.rt.state === 'built') used++
}
console.log('прицеплено летающих:', used)
run(60 * 8)
console.log('верх плиты', top().toFixed(0), '| труба зацепилась:', !!w.instances.find((x) => x.type === 'pipe').rt.link)
run(60 * 10)
console.log('всосано в трубу:', got, 'из цели', lvl.goal)
