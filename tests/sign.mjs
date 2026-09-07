// Таблички: длинный текст, который раскрывается по подходу.
//
// В покое её не видно вовсе — на месте стоит картинка указателя, обычная и
// отдельная. Это и есть весь смысл: текст у таблички длинный, в среднем пять
// строк по шестьдесят знаков, и висеть всегда он не может.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, equal } from './assert.mjs'

const def = getEntity('sign')
const S = def.defaults()
const TEXT = 'Первая строка\nВторая, подлиннее\nТретья'

const world = (data = {}) => new World({
  width: 1600, height: 900, gravity: { x: 0, y: 1800 },
  entities: [{ id: 's', type: 'sign', data: { ...S, x: 800, y: 600, text: TEXT, ...data } }],
})

// --- 1. в покое её нет ---------------------------------------------------------
console.log('=== закрыта ===')

let w = world()
w.step(1 / 60)
equal('без указателя не рисуется ничего', w.scene().length, 0)

w.pointerHover({ x: 1400, y: 600 })
w.step(1 / 60)
equal('указатель далеко — по-прежнему ничего', w.scene().length, 0)

// --- 2. раскрывается -----------------------------------------------------------
console.log('\n=== раскрыта ===')

w.pointerHover({ x: 820, y: 610 })
w.step(1 / 60)
const open = w.scene()
equal('щит и три строки', open.length, 4)
equal('строки разложены', open.slice(1).map((s) => s.text).join('|'), TEXT.split('\n').join('|'))
check('щит под текстом, а не наоборот', open[0].k === 'rect' && open.slice(1).every((s) => s.k === 'text'))
check('щит шире самой длинной строки', open[0].w > 'Вторая, подлиннее'.length * 10,
  `ширина ${Math.round(open[0].w)}`)

// Отходим — закрывается. Не «остаётся показанной», иначе экран зарастёт.
w.pointerHover({ x: 1400, y: 600 })
w.step(1 / 60)
equal('отошли — закрылась', w.scene().length, 0)

// --- 3. расстояние раскрытия ---------------------------------------------------
console.log('\n=== расстояние ===')

const opensAt = (r, dist) => {
  const v = world({ r })
  v.pointerHover({ x: 800 + dist, y: 600 })
  v.step(1 / 60)
  return v.scene().length > 0
}
check('внутри круга раскрывается', opensAt(90, 80))
check('снаружи — нет', !opensAt(90, 100))
check('больший круг ловит дальше', opensAt(300, 250))

// --- 4. щит не уезжает за край уровня ------------------------------------------
// Текст, наполовину ушедший за край, читается хуже, чем сдвинутый.
console.log('\n=== края ===')

const edge = world({ x: 40, y: 60 })
edge.pointerHover({ x: 45, y: 65 })
edge.step(1 / 60)
const panel = edge.scene()[0]
check('щит не вылез слева', panel.x >= 0, `x = ${Math.round(panel.x)}`)
check('и сверху', panel.y >= 0, `y = ${Math.round(panel.y)}`)

// --- 5. в редакторе видно всё --------------------------------------------------
// Автор правит текст вслепую, если показывать его только по наведению, которого
// в редакторе нет.
console.log('\n=== редактор ===')

const inEditor = def.shapes({ ...S, x: 800, y: 600, text: TEXT }, null, null)
check('текст показан без всякого наведения', inEditor.some((s) => s.k === 'text'))
check('и видна область раскрытия', inEditor.some((s) => s.k === 'circle' && s.dash),
  `фигур ${inEditor.length}`)

const keys = def.editor.props().map((f) => f.key)
for (const k of ['text', 'r', 'size']) check(`${k} есть в инспекторе`, keys.includes(k))
check('ловится за область раскрытия', def.editor.hit({ ...S, x: 800, y: 600 }, { x: 850, y: 600 }))
check('и не ловится вне её', !def.editor.hit({ ...S, x: 800, y: 600 }, { x: 1200, y: 600 }))

// --- 6. ни во что не вмешивается ------------------------------------------------
console.log('\n=== ничего не трогает ===')

w = world()
for (let i = 0; i < 120; i++) w.step(1 / 60)
equal('тел не заводит', w.physics.points.length, 0)
