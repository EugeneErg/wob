// История «Сухая река», первая глава: собирает src/levels/dry-river.json.
//
//   node tools/stories/dry-river.mjs
//
// Уровни описаны здесь, а не правятся в JSON: данные сущности обязаны быть
// полными, и тридцать полей у каждого из сотни шаров руками не ведут.

import { writeFileSync } from 'node:fs'
import '../../src/entities/index.js'
import { getEntity } from '../../src/core/registry.js'

const make = (type, id, data, more = {}) => ({ id, type, ...more, data: { ...structuredClone(getEntity(type).defaults()), ...data } })
const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]

const ring = (cx, cy, r, n) => Array.from({ length: n }, (_, i) => {
  const a = -Math.PI / 2 + i * 2 * Math.PI / n
  return [Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r)]
})

const ROCK = { fill: '#2f2a24', edge: '#8a7350' }
const WALL = { fill: '#26221e', edge: '#4c4234', smoothness: 0.9 }
const ground = (id, points, more) => make('terrain', id, { points, ...ROCK, ...more })
const walls = (w = 1600, h = 900) => [
  make('terrain', 'wall-left', { points: box(0, 0, 50, h), ...WALL }),
  make('terrain', 'wall-right', { points: box(w - 50, 0, 50, h), ...WALL }),
]
const root = (id, x, y, links, more, parent) => make('system-ball', id, { x, y, links, ...more }, parent ? { parent } : {})
const pipe = (points, power = 1.2) => make('pipe', 'pipe', { points, power })
const words = (id, x, y, text, more) => make('label', id, { x, y, text, size: 30, ...more })

// Шары стоят рядами у места появления.
const crowd = (n, x, y, { cols = 5, prefix = 'b', ...more } = {}) => Array.from({ length: n }, (_, i) =>
  // Идущий легче стоящего: толпа на мосту не должна ломать то, что держит.
  make('game-ball', `${prefix}${i + 1}`, { mass: 0.4, dragMass: 1, x: x + (i % cols) * 42 + (Math.floor(i / cols) % 2) * 18, y: y - Math.floor(i / cols) * 34, ...more }))

// Пушинка: в постройке раздувается и тянет её вверх. В трубу не идёт — иначе
// уровень набирался бы самими пушинками.
const SEED = {
  r: 12, builtR: 26, builtMass: -5, anchorable: false, minLinks: 1, maxLinks: 1,
  climber: false, suckable: false, color: '#f3e6c4', linkColor: '#fff6df',
}

const level = (id, name, goal, entities, more = {}) => ({
  id, name, width: 1600, height: 900, gravity: { x: 0, y: 1800 }, goal, hot: [], entities, ...more,
})

export const levels = [
  // 1. Шар цепляется к двум соседям — и всё. Проиграть здесь нечем.
  level('dr-sprout', 'Росток', 4, [
    ground('floor', [[0, 780], [1600, 780], [1600, 900], [0, 900]]), ...walls(),
    root('r1', 800, 763, ['r2']), root('r2', 890, 763, ['r1']),
    pipe([[845, 510], [845, 200], [1600, 200]]),
    ...crowd(11, 250, 755),
    words('hint', 430, 330, 'Поставь шар над корнями.\nОн схватится сам.'),
  ]),

  // 2. То же, но вбок: постройка провисает, и опираться можно на дальний берег.
  level('dr-gully', 'Промоина', 5, [
    ground('left', [[0, 600], [620, 600], [645, 900], [0, 900]]),
    ground('right', [[890, 600], [1600, 600], [1600, 900], [865, 900]]), ...walls(),
    root('r1', 510, 583, ['r2']), root('r2', 600, 583, ['r1']),
    root('r3', 915, 583, ['r4']), root('r4', 1005, 583, ['r3']),
    pipe([[1040, 400], [1040, 180], [1600, 180]]),
    ...crowd(16, 110, 575),
    words('hint', 620, 250, 'Мост держится за оба берега.'),
  ]),

  // 3. Лишних шаров нет: сколько пришло, столько и нужно. Поднять может только пух.
  level('dr-fluff', 'Пух', 5, [
    ground('floor', [[0, 780], [1600, 780], [1600, 900], [0, 900]]), ...walls(),
    make('object', 'slab', { points: box(560, 744, 240, 36), mass: 4, fill: '#5c4a38', edge: '#a88a62' }),
    root('r1', 600, 727, ['r2', 'r3'], {}, 'slab'), root('r2', 760, 727, ['r1', 'r3'], {}, 'slab'),
    root('r3', 680, 640, ['r1', 'r2'], {}, 'slab'),
    pipe([[680, 330], [680, 130], [1600, 130]]),
    ...crowd(5, 200, 755),
    ...crowd(8, 1000, 755, { cols: 8, prefix: 'f', ...SEED }),
    words('hint', 1150, 480, 'Пух легче воздуха.'),
  ]),

  // 4. Песок копают мышью. Копать с умом: тоннель понизу, а не дыра сверху.
  level('dr-slide', 'Завал', 6, [
    ground('floor', [[0, 780], [1600, 780], [1600, 900], [0, 900]]), ...walls(),
    make('sand', 'sand', { points: [[560, 780], [600, 250], [820, 200], [900, 780]], dig: 24 }),
    root('r1', 1060, 763, ['r2']), root('r2', 1150, 763, ['r1']),
    pipe([[1105, 510], [1105, 200], [1600, 200]]),
    ...crowd(12, 200, 755),
    words('hint', 300, 330, 'Песок можно копать:\nзажми и веди.'),
  ]),

  // 5. Всё сразу и наоборот: копают не проход, а плотину, и поднимает вода.
  level('dr-water', 'Вода', 5, [
    ground('basin', [[0, 420], [560, 420], [560, 800], [960, 800], [960, 470], [1600, 470], [1600, 900], [0, 900]]), ...walls(),
    make('sand', 'dam', { points: [[470, 420], [480, 130], [560, 130], [560, 420]], dig: 26 }),
    make('liquid', 'river', { points: box(56, 170, 412, 248), grain: 14 }),
    // Шаров ровно столько, сколько нужно: лишний достал бы до трубы и без воды.
    // Коряга круглая, и корни у неё во все стороны: водопад крутит всё, что
    // плавает, а так ей всё равно, какой стороной кверху всплыть.
    make('object', 'snag', { points: ring(760, 690, 68, 10), mass: 34, fill: '#6b5236', edge: '#b8935e' }),
    ...ring(760, 690, 106, 6).map(([x, y], i) => root(`r${i + 1}`, x, y, [`r${(i + 5) % 6 + 1}`, `r${(i + 1) % 6 + 1}`], { r: 14 }, 'snag')),
    pipe([[760, 412], [760, 90], [1600, 90]]),
    ...crowd(5, 1100, 445, { dropMax: 420 }),
    words('hint', 1240, 640, 'Река за плотиной.'),
  ]),
]

const at = [[14, 70], [32, 46], [50, 66], [68, 40], [86, 58]]
export const bundle = {
  format: 'goo-bundle', version: 1, kind: 'library',
  stories: [{
    id: 'story-dry-river', title: 'Сухая река', cover: 'linear-gradient(150deg,#8a6a3a,#2b211a 72%)',
    chapters: ['dr-bed'], hot: [], start: 'nd-dr-sprout',
  }],
  chapters: [{
    id: 'dr-bed', storyId: 'story-dry-river', title: 'Русло', image: 'linear-gradient(165deg,#5a4529,#1b1712)',
    nodes: levels.map((l, i) => ({
      id: `nd-${l.id}`, levelId: l.id, name: l.name, x: at[i][0], y: at[i][1], next: levels[i + 1] ? [`nd-${levels[i + 1].id}`] : [],
    })),
    hot: [], canvas: { x: 0, y: 0, w: 420, h: 300 }, map: '',
  }],
  levels, assets: [],
}

if (process.argv[1]?.endsWith('dry-river.mjs')) {
  writeFileSync(new URL('../../src/levels/dry-river.json', import.meta.url), JSON.stringify(bundle, null, 1) + '\n')
  console.log(`уровней ${levels.length}`)
}
