// Подписи в уровне.
//
// Ни во что не вмешиваются: тел не заводят, ни с чем не сталкиваются, на прогон
// не влияют. Уровень без них пройдётся так же — но пройдётся вслепую.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, equal, near } from './assert.mjs'

const def = getEntity('label')
const D = def.defaults()

// --- 1. строки ---------------------------------------------------------------
// В SVG перевод строки не работает: <text> рисует всё в одну линию, сколько бы
// их внутри ни было. Поэтому каждая строка — своя фигура.
console.log('=== многострочность ===')

const one = def.shapes({ ...D, x: 100, y: 200, text: 'Раз' }, null, null)
const three = def.shapes({ ...D, x: 100, y: 200, text: 'Раз\nДва\nТри', size: 20 }, null, null)

equal('одна строка — одна фигура', one.length, 1)
equal('три строки — три фигуры', three.length, 3)
equal('текст разложен по строкам', three.map((s) => s.text).join('|'), 'Раз|Два|Три')

// Точка привязки — середина подписи, а не её верх: иначе многострочная табличка
// уезжает вниз от того места, куда её поставили.
near('середина блока осталась на месте', (three[0].y + three[2].y) / 2, 200, 1e-9)
check('строки идут сверху вниз', three[0].y < three[1].y && three[1].y < three[2].y,
  three.map((s) => s.y).join(', '))

// --- 2. читаемость -----------------------------------------------------------
// Подпись почти всегда лежит поверх картинки, и без обводки она читается через
// раз — где фон светлый, там пропадает.
console.log('\n=== обводка ===')

check('по умолчанию есть обводка', !!one[0].stroke, `stroke = ${one[0].stroke}`)
check('её толщина растёт с размером',
  def.shapes({ ...D, size: 100 }, null, null)[0].sw > def.shapes({ ...D, size: 10 }, null, null)[0].sw)
check('её можно убрать', !def.shapes({ ...D, outline: '' }, null, null)[0].stroke)

// --- 3. выравнивание и поворот -----------------------------------------------
console.log('\n=== размещение ===')

equal('выравнивание доходит до фигуры', def.shapes({ ...D, align: 'start' }, null, null)[0].anchor, 'start')
equal('поворот тоже', def.shapes({ ...D, rot: 30 }, null, null)[0].rot, 30)

const b = def.editor.bounds({ ...D, x: 0, y: 0, text: 'Раз\nДва', size: 20, align: 'middle' })
check('рамка охватывает обе строки', b.h >= 40, `высота ${b.h}`)
check('и центрирована по точке', Math.abs(b.x + b.w / 2) < 1e-9, `x = ${b.x}, w = ${b.w}`)
check('слева от точки рамка уходит вправо',
  def.editor.bounds({ ...D, x: 0, y: 0, text: 'Раз', align: 'start' }).x === 0)

// --- 4. в мире ---------------------------------------------------------------
console.log('\n=== в мире ===')

const T = getEntity('terrain').defaults()
const w = new World({
  width: 1600, height: 900, gravity: { x: 0, y: 1800 },
  entities: [
    { id: 'g', type: 'terrain', data: { ...T, points: [[0, 780], [1600, 780], [1600, 900], [0, 900]] } },
    { id: 'l', type: 'label', data: { ...D, x: 400, y: 300, text: 'Сюда' } },
  ],
})
const before = w.physics.points.length
for (let i = 0; i < 120; i++) w.step(1 / 60)
equal('подпись не заводит тел', before, 0)
check('и рисуется', w.scene().some((s) => s.k === 'text' && s.text === 'Сюда'))

// Едет за родителем — как картинка: подпись на движущейся платформе должна
// ехать вместе с ней.
const w2 = new World({
  width: 1600, height: 900, gravity: { x: 0, y: 1800 },
  entities: [
    { id: 'g', type: 'terrain', data: { ...T, points: [[0, 780], [1600, 780], [1600, 900], [0, 900]] } },
    { id: 'slab', type: 'object', data: { ...getEntity('object').defaults(), points: [[500, 300], [800, 300], [800, 340], [500, 340]], static: false, mass: 4 } },
    { id: 'l', parent: 'slab', type: 'label', data: { ...D, x: 650, y: 320, text: 'Груз' } },
  ],
})
const textY = () => w2.scene().find((s) => s.k === 'text').y
const y0 = textY()
for (let i = 0; i < 180; i++) w2.step(1 / 60)
check('подпись падает вместе с плитой', textY() > y0 + 300, `сместилась на ${(textY() - y0).toFixed(0)} px`)

// --- 5. редактор -------------------------------------------------------------
console.log('\n=== редактор ===')

const keys = def.editor.props().map((f) => f.key)
for (const k of ['text', 'size', 'align', 'rot', 'depth']) check(`${k} есть в инспекторе`, keys.includes(k))
check('выравнивание выбирается списком',
  def.editor.props().find((f) => f.key === 'align')?.type === 'select')
check('подпись ловит курсор на себе', def.editor.hit({ ...D, x: 0, y: 0, text: 'Раз' }, { x: 0, y: 0 }))
check('и не ловит вдалеке', !def.editor.hit({ ...D, x: 0, y: 0, text: 'Раз' }, { x: 900, y: 900 }))
