// Картинка: декорация, слой, поворот, растр в разметке.
//
// Проверяется не «красиво ли», а четыре вещи, каждая из которых уже ломалась
// в других сущностях: фигура доходит до разметки, слой соблюдается, повёрнутый
// прямоугольник ловит курсор там же, где нарисован, и картинка едет за
// родителем.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { shapesForLevel } from '../src/core/scene.js'
import { renderToString } from '@vue/server-renderer'
import { createSSRApp, h } from 'vue'
import SvgScene from '../src/components/SvgScene.js'
import { check, near, equal } from './assert.mjs'

const def = getEntity('picture')
const PNG = 'https://example.test/bg.png'

const pic = (extra = {}) => ({
  id: extra.id || 'p1', type: 'picture',
  data: { ...def.defaults(), ...extra },
})
const ground = {
  id: 'g', type: 'terrain',
  data: { points: [[0, 780], [1600, 780], [1600, 900], [0, 900]], smoothness: 0.35, fill: '#2a3326', edge: '#66804f' },
}

console.log('=== сущность объявлена ===')
equal('тип есть в реестре', def?.type, 'picture')
check('тел не заводит', !def.spawn, 'spawn не объявлен')

// --- 1. фигуры --------------------------------------------------------------
console.log('\n=== фигуры ===')

let s = def.shapes(pic({ src: PNG, x: 100, y: 50, w: 300, h: 200 }).data, null, null)
equal('одна фигура', s.length, 1)
equal('это растр', s[0].k, 'image')
equal('ссылка на месте', s[0].src, PNG)
check('рамка соблюдена', s[0].x === 100 && s[0].y === 50 && s[0].w === 300 && s[0].h === 200)

// Подкраска — множитель яркости; в разметку она уходит фильтром, и что фильтр
// на SVG действительно красит, проверяет tools/browser-picture.mjs. Здесь —
// только что значение доходит до фигуры и что единица ничего не добавляет.
equal('яркость доходит до фигуры', def.shapes(pic({ src: PNG, tint: 0.5 }).data, null, null)[0].tint, 0.5)
equal('по умолчанию — единица', def.shapes(pic({ src: PNG }).data, null, null)[0].tint, 1)

s = def.shapes(pic({ src: '' }).data, null, null)
equal('без файла рисуется заглушка', s[0].k, 'rect')
check('заглушка пунктирная', !!s[0].dash, `dash = ${s[0].dash}`)

// --- 2. слой ----------------------------------------------------------------
// Задник обязан оказаться ЗА рельефом, а трава — ПЕРЕД ним. Это главное
// свойство декорации, поэтому проверяем не поле, а итоговый порядок.
console.log('\n=== глубина ===')

const order = (depth) => {
  const list = shapesForLevel({
    width: 1600, height: 900, gravity: { x: 0, y: 1800 },
    entities: [ground, pic({ src: PNG, depth })],
  })
  return list.findIndex((f) => f.k === 'image')
}
const terrainCount = shapesForLevel({
  width: 1600, height: 900, gravity: { x: 0, y: 1800 }, entities: [ground],
}).length

check('задник уходит за рельеф', order(-60) === 0, `растр на позиции ${order(-60)}`)
check('передний план встаёт после рельефа', order(60) >= terrainCount,
  `растр на позиции ${order(60)}, рельеф занимает ${terrainCount}`)

// --- 3. повёрнутый прямоугольник -------------------------------------------
// Курсор должен ловиться там, где картинка нарисована, а не там, где лежал бы
// неповёрнутый прямоугольник.
console.log('\n=== поворот ===')

const rot = pic({ src: PNG, x: 0, y: 0, w: 200, h: 100, rot: 90 }).data
const b = def.editor.bounds(rot)
near('поворот на 90° меняет габарит местами: ширина', b.w, 100, 1e-9)
near('высота', b.h, 200, 1e-9)
near('середина не поехала по x', b.x + b.w / 2, 100, 1e-9)
near('и по y', b.y + b.h / 2, 50, 1e-9)

check('точка внутри повёрнутой картинки попадает', def.editor.hit(rot, { x: 100, y: 140 }))
check('точка вне её — нет', !def.editor.hit(rot, { x: 190, y: 50 }))

// --- 4. тянем за угол -------------------------------------------------------
// Противоположный угол обязан остаться на месте. Наивная правка x/w сдвигает
// середину, а середина — ось поворота, поэтому у повёрнутой картинки
// прямоугольник уезжал бы из-под руки.
console.log('\n=== растягивание ===')

for (const angle of [0, 30, 90]) {
  const d = pic({ src: PNG, x: 0, y: 0, w: 200, h: 100, rot: angle }).data
  const before = def.editor.handles(d)
  def.editor.moveHandles(d, [0], 20, 10)      // тянем левый верхний
  const after = def.editor.handles(d)
  const moved = Math.hypot(after[2].x - before[2].x, after[2].y - before[2].y)
  check(`поворот ${angle}°: противоположный угол стоит на месте`, moved < 1e-9,
    `сместился на ${moved.toFixed(9)} px`)
}

const small = pic({ src: PNG, w: 200, h: 100 }).data
def.editor.moveHandles(small, [0], 1000, 1000)
check('в ничто не ужимается', small.w >= 8 && small.h >= 8, `${small.w}×${small.h}`)

// --- 5. едет за родителем ---------------------------------------------------
// Ради этого shapes() и считает всё через ctx.place: картинка на объекте
// должна ехать и крутиться вместе с ним.
console.log('\n=== родство ===')

const w = new World({
  width: 1600, height: 900, gravity: { x: 0, y: 1800 },
  entities: [
    ground,
    { id: 'slab', type: 'object', data: { points: [[500, 300], [800, 300], [800, 360], [500, 360]], mass: 4, smoothness: 0.4, restitution: 0.1, static: false, fill: '#5c5346', edge: '#8d7f68' } },
    { id: 'deco', parent: 'slab', type: 'picture', data: { ...def.defaults(), src: PNG, x: 520, y: 310, w: 120, h: 40 } },
  ],
})
const imageOf = () => w.scene().find((f) => f.k === 'image')
const start = imageOf()
for (let i = 0; i < 60 * 3; i++) w.step(1 / 60)
const end = imageOf()
const fell = end.y - start.y
check('картинка упала вместе с плитой', fell > 300, `сместилась на ${fell.toFixed(1)} px вниз`)
check('размер не поехал', end.w === start.w && end.h === start.h, `${end.w}×${end.h}`)

// --- 6. доходит до разметки -------------------------------------------------
// jsdom и голые фигуры уже пропускали поломки отрисовки. Здесь фигура проходит
// через настоящий отрисовщик и превращается в разметку.
console.log('\n=== разметка ===')

const html = await renderToString(createSSRApp({
  render: () => h('svg', null, [h(SvgScene, {
    shapes: [
      { k: 'image', src: PNG, x: 10, y: 20, w: 100, h: 50, rot: 45, opacity: 0.5 },
      { k: 'image', src: '', x: 0, y: 0, w: 10, h: 10 },
    ],
  })]),
}))

check('растр отрисовался', html.includes('<image'), '')
check('ссылка попала в href', html.includes(`href="${PNG}"`))
check('поворот стал матрицей вокруг середины', html.includes('rotate(45 60 45)'),
  html.match(/transform="[^"]*"/)?.[0] || 'transform не найден')
check('прозрачность передана', html.includes('opacity="0.5"'))
equal('пустая ссылка не рисует ничего', (html.match(/<image/g) || []).length, 1)

const flipped = await renderToString(createSSRApp({
  render: () => h('svg', null, [h(SvgScene, {
    shapes: [{ k: 'image', src: PNG, x: 0, y: 0, w: 100, h: 100, flipX: true }],
  })]),
}))
check('отражение стало матрицей', flipped.includes('scale(-1 1)'),
  flipped.match(/transform="[^"]*"/)?.[0] || 'transform не найден')
