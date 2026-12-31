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

// Рисунки больше уровня: за его краем на высоком телефоне и широком мониторе
// должен быть каньон, а не пустота.
export const FRAME = { x: -700, y: -900, w: 3000, h: 2600 }
const ART = 'dry-river/'
const art = (id, src, x, y, w, h, more = {}, parent) => make('picture', id, { src: ART + src, x, y, w, h, ...more }, parent ? { parent } : {})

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
const root = (id, x, y, links, more, parent) => make('system-ball', id, { x, y, links, color: '#e6c48a', linkColor: '#9a6a3c', ...more }, parent ? { parent } : {})
const pipe = (points, power = 1.2) => make('pipe', 'pipe', { points, power, color: '#c9783a', inner: '#2a1420' })
const words = (id, x, y, text, more) => make('label', id, { x, y, text, size: 32, color: '#fff3d6', outline: '#2a1020', ...more })

// Семя: в постройке зеленеет и пускает листья. Связи — его стебли.
const part = (name, src, more = {}) => ({
  name, src: ART + src, aspect: 0.8, poses: [], dx: 0, dy: 0, scale: 1.45, layer: 0, rotate: false, pick: 0,
  pupil: '', pupilInset: 0, pupilSize: 0, speedRef: 0, stretchAlong: 1, stretchAcross: 1, dxMin: 0, dxMax: 0, dyMin: 0, dyMax: 0, ...more,
})
const GROWN = ['built', 'pull']
const LOOSE = ['stand', 'fall', 'walk', 'climb', 'drag', 'asleep', 'stuck', 'pipe']
const SKIN = {
  color: '#e0663a', linkColor: '#8fb04a', linkWidth: 0.7,
  parts: [part('seed', 'seed.png', { poses: LOOSE }), part('bloom', 'bloom.png', { poses: GROWN })],
}

// Шары стоят рядами у места появления.
const crowd = (n, x, y, { cols = 5, prefix = 'b', ...more } = {}) => Array.from({ length: n }, (_, i) =>
  // Идущий легче стоящего: толпа на мосту не должна ломать то, что держит.
  make('game-ball', `${prefix}${i + 1}`, { ...SKIN, mass: 0.4, dragMass: 1, x: x + (i % cols) * 42 + (Math.floor(i / cols) % 2) * 18, y: y - Math.floor(i / cols) * 34, ...more }))

// Пушинка: в постройке раздувается и тянет её вверх. В трубу не идёт — иначе
// уровень набирался бы самими пушинками.
const SEED = {
  r: 12, builtR: 26, builtMass: -5, anchorable: false, minLinks: 1, maxLinks: 1,
  climber: false, suckable: false, color: '#f3e6c4', linkColor: '#fff6df', linkWidth: 0.35,
  parts: [part('fluff', 'fluff.png', { aspect: 1, scale: 1.7 })],
}

const level = (id, name, goal, entities, more = {}) => ({
  id, name, width: 1600, height: 900, gravity: { x: 0, y: 1800 }, goal, hot: [], ...more,
  entities: [
    art('back', `${id}-back.jpg`, FRAME.x, FRAME.y, FRAME.w, FRAME.h, { depth: -70 }),
    ...entities,
    art('front', `${id}-front.webp`, FRAME.x, FRAME.y, FRAME.w, FRAME.h, { depth: -15 }),
    make('sparks', 'pollen', { x: 800, y: 520, w: 1700, h: 800, srcs: [`${ART}mote.png`], count: 22, size: 13, lifeMin: 4, lifeMax: 8, speedMin: 6, speedMax: 26, dir: -70, spread: 70, scaleMin: 0.4, scaleMax: 1.2, opacity: 0.8, depth: 30 }),
    make('sparks', 'petals', { x: 800, y: -80, w: 2000, h: 60, srcs: [`${ART}petal.png`], count: 7, size: 15, lifeMin: 9, lifeMax: 14, speedMin: 50, speedMax: 90, dir: 75, spread: 22, spinMin: -0.3, spinMax: 0.3, rotMin: -180, rotMax: 180, opacity: 0.9, depth: -40 }),
  ],
})

// Колючки: коснувшийся гибнет.
const thorns = (id, points) => make('terrain', id, { points, deadly: true, walkable: false, fill: '#3a1626', edge: '#d1495b' })

export const levels = [
  // 1. Высоко. Проход к трубе между двумя колючими ветками: башню надо не только
  //    вырастить, но и удержать прямой.
  level('dr-sprout', 'Росток', 5, [
    ground('floor', [[0, 780], [1600, 780], [1600, 900], [0, 900]]), ...walls(),
    thorns('branch-left', [[0, 420], [300, 440], [600, 500], [670, 520], [600, 535], [300, 500], [0, 500]]),
    thorns('branch-right', [[1600, 380], [1300, 420], [1080, 495], [1020, 520], [1090, 530], [1300, 480], [1600, 470]]),
    root('r1', 755, 763, ['r2']), root('r2', 845, 763, ['r1', 'r3']), root('r3', 935, 763, ['r2']),
    pipe([[845, 400], [845, 150], [1600, 150]]),
    ...crowd(16, 200, 755),
    words('hint', 420, 640, 'Поставь семя над корнями.\nОно схватится само.'),
  ]),

  // 2. Лишних семян нет: сколько пришло, столько и нужно. Поднимает только пух —
  //    и протащить его надо в щель, где он лопается.
  level('dr-fluff', 'Пух', 5, [
    ground('floor', [[0, 780], [1600, 780], [1600, 900], [0, 900]]), ...walls(),
    thorns('gate-left', [[0, 380], [250, 400], [440, 450], [480, 470], [440, 490], [250, 480], [0, 470]]),
    thorns('gate-right', [[1600, 360], [1200, 400], [930, 450], [885, 470], [930, 490], [1200, 480], [1600, 460]]),
    make('object', 'slab', { points: box(560, 744, 240, 36), mass: 4, fill: '#5c4a38', edge: '#a88a62' }),
    root('r1', 600, 727, ['r2', 'r3'], {}, 'slab'), root('r2', 760, 727, ['r1', 'r3'], {}, 'slab'),
    root('r3', 680, 640, ['r1', 'r2'], {}, 'slab'),
    art('slab-art', 'slab.png', 557, 741, 246, 42, { depth: 19 }, 'slab'),
    pipe([[680, 240], [680, 90], [1600, 90]]),
    ...crowd(5, 200, 755),
    ...crowd(8, 1000, 755, { cols: 8, prefix: 'f', ...SEED }),
    words('hint', 1190, 610, 'Пух легче воздуха,\nно боится колючек.'),
  ]),

  // 3. Мост. На том берегу труба в глубине пещеры: семена дойдут до неё сами, а
  //    рукой их туда не перенести.
  level('dr-gully', 'Промоина', 7, [
    ground('left', [[0, 600], [620, 600], [645, 900], [0, 900]]),
    ground('right', [[890, 600], [1600, 600], [1600, 900], [865, 900]]), ...walls(),
    ground('cave', [[1000, 0], [1600, 0], [1600, 480], [1030, 480], [985, 420]]),
    thorns('bed', [[640, 860], [660, 815], [690, 855], [720, 805], [750, 850], [785, 810], [815, 855], [845, 815], [868, 860], [868, 900], [640, 900]]),
    root('r1', 510, 583, ['r2']), root('r2', 600, 583, ['r1']),
    root('r3', 915, 583, ['r4']), root('r4', 1030, 575, ['r3', 'r5']), root('r5', 1150, 565, ['r4', 'r6']), root('r6', 1270, 560, ['r5', 'r7']), root('r7', 1380, 550, ['r6']),
    pipe([[1455, 540], [1550, 540], [1700, 540]]),
    ...crowd(18, 110, 575),
  ]),

  // 4. Под песком яма с колючками, а над ямой в песке доска. Выкопаешь из-под
  //    неё песок — ляжет мостиком. Прокопаешь мимо — семенам не пройти.
  level('dr-slide', 'Завал', 6, [
    ground('floor', [[0, 780], [700, 780], [704, 886], [808, 886], [812, 780], [1600, 780], [1600, 900], [0, 900]]), ...walls(),
    thorns('pit', [[704, 886], [704, 850], [718, 838], [730, 850], [744, 836], [756, 850], [770, 836], [782, 850], [796, 838], [808, 850], [808, 886]]),
    // Доска лежит в полости: утопленная в самом песке, она сплющивается.
    make('sand', 'sand', { fill: '#e6ab58', edge: '#ffe0a0', polys: [[[[520, 780], [580, 330], [760, 230], [920, 310], [990, 780], [520, 780]], [[618, 588], [894, 588], [894, 622], [618, 622], [618, 588]]]], dig: 26 }),
    make('object', 'plank', { points: [[624, 610], [648, 594], [864, 594], [888, 610], [864, 614], [648, 614]], mass: 70, smoothness: 0.05, fill: '#7a5434', edge: '#c99a62' }),
    art('plank-art', 'plank.png', 621, 591, 270, 26, { depth: 19 }, 'plank'),
    root('r1', 1110, 763, ['r2']), root('r2', 1200, 763, ['r1']),
    pipe([[1155, 440], [1155, 160], [1600, 160]]),
    ...crowd(14, 200, 755),
    words('hint', 300, 400, 'Песок можно копать.\nВ нём что-то спрятано.'),
  ]),

  // 5. Тот же мост, но над ним крутится колючее колесо: строить надо низко.
  level('dr-mill', 'Мельница', 6, [
    ground('left', [[0, 560], [560, 560], [590, 900], [0, 900]]),
    ground('right', [[850, 560], [1600, 560], [1600, 900], [820, 900]]), ...walls(),
    make('motor', 'axle', { x: 705, y: 270, speed: 0.07 }),
    ...[0, 1].map((k) => make('object', `blade${k + 1}`, {
      points: k ? box(693, 80, 24, 380) : box(515, 258, 380, 24), mass: 8, deadly: true, walkable: false, touchesBodies: false, fill: '#4a2030', edge: '#d1495b',
    }, { parent: 'axle' })),
    art('sail', 'sail.png', 505, 70, 400, 400, { depth: 19 }, 'axle'),
    root('r1', 440, 543, ['r2']), root('r2', 535, 543, ['r1']),
    root('r3', 875, 543, ['r4']), root('r4', 970, 543, ['r3']),
    pipe([[1050, 400], [1050, 200], [1600, 200]]),
    ...crowd(22, 80, 535),
  ]),

  // 6. Всё наоборот: копают не проход, а плотину, и поднимает вода.
  level('dr-water', 'Вода', 5, [
    ground('basin', [[0, 420], [560, 420], [560, 800], [960, 800], [960, 470], [1600, 470], [1600, 900], [0, 900]]), ...walls(),
    make('sand', 'dam', { fill: '#e6ab58', edge: '#ffe0a0', points: [[470, 420], [480, 130], [560, 130], [560, 420]], dig: 26 }),
    make('liquid', 'river', { points: box(56, 170, 412, 248), grain: 14 }),
    // Шаров ровно столько, сколько нужно: лишний достал бы до трубы и без воды.
    // Коряга круглая, и корни у неё во все стороны: водопад крутит всё, что
    // плавает, а так ей всё равно, какой стороной кверху всплыть.
    make('object', 'snag', { points: ring(760, 690, 68, 10), mass: 34, fill: '#6b5236', edge: '#b8935e' }),
    ...ring(760, 690, 106, 6).map(([x, y], i) => root(`r${i + 1}`, x, y, [`r${(i + 5) % 6 + 1}`, `r${(i + 1) % 6 + 1}`], { r: 14 }, 'snag')),
    art('snag-art', 'log.png', 682, 612, 156, 156, { depth: 19 }, 'snag'),
    pipe([[760, 412], [760, 90], [1600, 90]]),
    ...crowd(5, 1100, 445, { dropMax: 420 }),
    words('hint', 1240, 640, 'Река за плотиной.'),
  ]),
]

const at = [[12, 72], [27, 48], [42, 68], [57, 42], [72, 62], [88, 36]]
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
  // Список картинок для заливки: имя → файл рядом с историей.
  const files = [...new Set(JSON.stringify(bundle).match(/dry-river\/[\w.-]+/g))].sort()
  writeFileSync(new URL('../../src/levels/dry-river.media.json', import.meta.url), JSON.stringify(Object.fromEntries(files.map((n) => [n, n])), null, 1) + '\n')
  console.log(`уровней ${levels.length}, картинок ${files.length}`)
}
