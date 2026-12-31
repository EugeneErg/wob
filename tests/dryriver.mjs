// «Сухая река» проходима — и проходима тем приёмом, ради которого уровень сделан.
//
// Каждый уровень проходит рука: тем же вводом, что и игрок, через Run. А без неё
// он обязан стоять непройденным.

import '../src/entities/index.js'
import { readFileSync } from 'node:fs'
import { Run, PLAY } from '../src/core/run.js'
import { EVENTS } from '../src/core/globals.js'
import { check } from './assert.mjs'

const { levels } = JSON.parse(readFileSync(new URL('../src/levels/dry-river.json', import.meta.url), 'utf8'))

export function open(id) {
  const level = levels.find((l) => l.id === id)
  const run = new Run(level, { mode: PLAY })
  const g = { level, run, got: 0, won: null }
  run.world.on(EVENTS.progress, (e) => { g.got += e?.delta ?? 1; if (g.got >= level.goal) g.won ??= run.time })
  g.wait = (s) => { for (let i = 0; i < s * 60; i++) run.frame(1 / 60) }
  g.find = (x) => run.world.instances.find((i) => i.id === x)
  g.balls = (p = 'b') => run.world.instances.filter((i) => i.type === 'game-ball' && i.id.startsWith(p))
  g.free = (p) => g.balls(p).filter((b) => b.rt.state !== 'built')
  g.stroke = (from, to, s = 0.5) => {
    run.down(from)
    for (let k = 1; k <= s * 60; k++) {
      run.move({ x: from.x + (to.x - from.x) * k / (s * 60), y: from.y + (to.y - from.y) * k / (s * 60) })
      run.frame(1 / 60)
    }
    for (let k = 0; k < 15; k++) run.frame(1 / 60)
    run.up(to)
    g.wait(0.4)
  }
  // Поставить свободный шар. Взял не тот или не схватилось — пробует ещё, как
  // и человек.
  g.put = (x, y, p = 'b') => {
    const built = () => g.balls(p).length - g.free(p).length
    const before = built()
    for (let t = 0; t < 5; t++) {
      // Стоящий спокойно лучше бегущего по мосту: его проще взять.
      const cost = (b) => Math.hypot(b.rt.p.x - x, b.rt.p.y - y) + (b.rt.state === 'free' ? 0 : 60)
      const b = g.free(p).sort((a, c) => cost(a) - cost(c))[0]
      if (!b) return false
      g.stroke({ x: b.rt.p.x, y: b.rt.p.y }, { x, y })
      // Под рукой мог оказаться сосед — важно, что шар встал, а не который.
      if (built() > before) return true
      g.wait(0.3)
    }
    return false
  }
  g.finish = (s = 60) => { for (let i = 0; i < s && g.won === null; i++) g.wait(1) }
  return g
}

const all = (g, spots) => spots.map(([x, y]) => g.put(x, y))

export const solve = {
  'dr-sprout': (g) => all(g, [[800, 690], [890, 690], [845, 620], [795, 550], [895, 550], [845, 490]]),
  'dr-fluff': (g) => Array.from({ length: 7 }, (_, i) => { const r = g.find('r3').rt.p; return g.put(r.x + (i % 2 ? 40 : -40), r.y - 60, 'f') }),
  'dr-gully': (g) => all(g, [[555, 505], [655, 510], [700, 590], [750, 505], [800, 590], [850, 505]]),
  'dr-slide': (g) => {
    for (const y of [640, 682, 720, 756]) g.stroke({ x: 905, y }, { x: 607, y }, 1.2)
    g.wait(2)
    for (const [a, b] of [[1010, 880], [620, 490]]) g.stroke({ x: a, y: 756 }, { x: b, y: 756 }, 1)
    return all(g, [[1155, 690], [1090, 640], [1155, 585], [1170, 520]])
  },
  'dr-mill': (g) => all(g, [[490, 470], [585, 500], [630, 570], [680, 500], [730, 570], [775, 500], [825, 480], [925, 470], [1000, 470]]),
  'dr-water': (g) => [390, 350, 310].map((y) => g.stroke({ x: 600, y }, { x: 440, y }, 0.6)),
}

if (process.argv[1]?.endsWith('dryriver.mjs')) for (const { id, name, goal } of levels) {
  console.log(`\n=== ${name} ===`)
  const idle = open(id)
  idle.wait(40)
  check('сам собой не проходится', idle.won === null, `${idle.got} из ${goal}`)

  const g = open(id)
  g.wait(2)
  const did = solve[id](g)
  g.finish()
  check('проходится', g.won !== null, `${g.got} из ${goal} за ${g.won?.toFixed(0)} с, ходов ${did.length}`)
  // Постройкой до трубы здесь тоже можно достать, но тогда шаров не хватит.
  if (id === 'dr-fluff' || id === 'dr-water') check('лишних шаров нет', open(id).balls().length === goal)
  if (process.env.SHOW) console.log(did, g.balls().map((b) => `${b.rt.state}@${b.rt.p.x | 0},${b.rt.p.y | 0}`).join(' '))
}
