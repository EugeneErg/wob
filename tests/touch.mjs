// Палец вместо мыши: попадание и приближение.

import '../src/entities/index.js'
import { Run, PLAY } from '../src/core/run.js'
import { closest, grasp, scaleOf, windowAt } from '../src/core/touch.js'
import { level } from './level.mjs'
import { check, equal, near } from './assert.mjs'

console.log('=== попадание ===')
const ball = (x, y, r = 25, importance = 0) => (p) => (Math.hypot(p.x - x, p.y - y) <= r ? importance : null)
const both = (...all) => (p) => all.map((f) => f(p)).reduce((a, b) => (b === null ? a : a === null || b > a ? b : a), null)
const sand = () => -10

const exact = { x: 100, y: 100 }
check('попал точно — точка не двигается', grasp(ball(100, 100), exact, 100) === exact)

const near1 = grasp(ball(100, 100), { x: 170, y: 100 }, 100)
check('промахнулся рядом — взял', near1 && Math.hypot(near1.x - 100, near1.y - 100) <= 25)
equal('промахнулся далеко — нет', grasp(ball(100, 100), { x: 400, y: 100 }, 100), null)

const pick = grasp(both(ball(100, 100), ball(260, 100)), { x: 165, y: 100 }, 100)
check('из двух берётся ближний', pick.x < 165)

const overSand = grasp(both(sand, ball(100, 100)), { x: 160, y: 100 }, 100)
check('шар важнее песка под пальцем', Math.hypot(overSand.x - 100, overSand.y - 100) <= 25)
const dig = { x: 600, y: 100 }
check('а без шара рядом копается где нажали', grasp(sand, dig, 100) === dig)

console.log('\n=== вопрос не оставляет следа ===')
{
  const lvl = level('lvl-tower')
  const [a, b] = [new Run(lvl, { mode: PLAY, seed: 3 }), new Run(lvl, { mode: PLAY, seed: 3 })]
  for (let i = 0; i < 240; i++) {
    a.frame(1 / 60); b.frame(1 / 60)
    for (let x = 0; x < 1600; x += 100) a.world.importanceAt({ x, y: 760 })
  }
  equal('мир, который расспрашивали, тот же', a._checksum(), b._checksum())

  const free = a.world.instances.find((i) => i.type === 'game-ball').rt.p
  const got = grasp((p) => a.world.importanceAt(p), { x: free.x, y: free.y - 60 }, 107)
  check('настоящий шар берётся с промахом в 60 единиц', got !== null && a.world.pointerDown(got))
}

console.log('\n=== приближение ===')
const base = { x: 0, y: 0, w: 1600, h: 900 }
const phone = { w: 390, h: 664 }
check('на телефоне есть куда приближать', closest(base, phone) > 4)
equal('на большом экране незачем', closest(base, { w: 2560, h: 1440 }), 1)
equal('без приближения окно прежнее', JSON.stringify(windowAt(base, phone, 1, { x: 9, y: 9 })), JSON.stringify(base))

const win = windowAt(base, phone, 3, { x: 700, y: 500 })
near('окно занимает весь экран', win.w / win.h, phone.w / phone.h, 1e-9)
near('и приближено втрое', scaleOf(win, phone) / scaleOf(base, phone), 3, 1e-9)
near('середина там, куда смотрят', win.x + win.w / 2, 700, 1e-9)
