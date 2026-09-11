// Частицы.
//
// Главное здесь не то, как они выглядят, а то, чего они НЕ делают: не заводят
// тел, не трогают поток случайности мира и не хранят состояния. Украшение,
// которое влияет на игру, — уже не украшение.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, equal, near } from './assert.mjs'

const def = getEntity('sparks')
const S = def.defaults()
const T = getEntity('terrain').defaults()

const level = (data, extra = []) => ({
  width: 1600, height: 900, gravity: { x: 0, y: 1800 },
  entities: [{ id: 'fx', type: 'sparks', data: { ...S, ...data } }, ...extra],
})
const at = (data, secs, extra = []) => {
  const w = new World(level(data, extra))
  for (let i = 0; i < Math.round(secs * 60); i++) w.step(1 / 60)
  return w
}
const jet = {
  x: 800, y: 700, srcs: ['a.png'], size: 32, count: 4,
  lifeMin: 2, lifeMax: 2, dir: -90, spread: 0,
  speedMin: 100, speedMax: 100, ax: 0, ay: 0,
  scaleMin: 1, scaleMax: 1, fade: true,
}

// --- 1. ничего не занимает в мире ---------------------------------------------
console.log('=== ни во что не вмешиваются ===')

const w = at(jet, 1)
equal('тел не заводят', w.physics.points.length, 0)
equal('связей тоже', w.physics.links.length, 0)
equal('частиц нарисовано столько, сколько заказано', w.scene().length, 4)

// Поток случайности мира не сдвигается: возьми частицы числа оттуда, всё, что
// берёт их после, поехало бы, и картинка начала бы влиять на игру.
const rngAfter = (withFx) => {
  const ents = withFx ? [{ id: 'fx', type: 'sparks', data: { ...S, ...jet } }] : []
  const world = new World({
    width: 1600, height: 900, gravity: { x: 0, y: 1800 },
    entities: [...ents, { id: 'g', type: 'terrain', data: { ...T, points: [[0, 780], [1600, 780], [1600, 900], [0, 900]] } }],
  })
  for (let i = 0; i < 60; i++) { world.step(1 / 60); world.scene() }
  return world.rng.next()
}
equal('поток случайности мира не тронут', rngAfter(true), rngAfter(false))

// --- 2. состояния нет ---------------------------------------------------------
// Положение считается из времени, а не накапливается. Отсюда: тот же момент —
// та же картинка, сколько бы шагов до него ни сделали.
console.log('\n=== считаются из времени ===')

const shot = (secs) => at(jet, secs).scene().map((s) => `${Math.round(s.x)},${Math.round(s.y)},${s.opacity.toFixed(2)}`).join(' ')
equal('один и тот же момент даёт одно и то же', shot(1), shot(1))
check('а разные — разное', shot(0.5) !== shot(1))

// Перемотка вперёд стоит столько же, сколько шаг: истории досчитывать нечего.
const far = at(jet, 30).scene().length
equal('через полминуты частиц столько же', far, 4)

// --- 3. струя ------------------------------------------------------------------
console.log('\n=== струя ===')

const now = at(jet, 0).scene().map((s) => Math.round(s.y + s.h / 2))
check('рождения разнесены по кругу жизни, а не разом',
  new Set(now).size === now.length, `высоты: ${now.join(', ')}`)
check('и разнесены ровно', Math.abs((now[0] - now[1]) - (now[1] - now[2])) < 1,
  now.join(', '))

const up = at({ ...jet, count: 1, lifeMin: 4, lifeMax: 4 }, 1).scene()[0]
const down = at({ ...jet, count: 1, lifeMin: 4, lifeMax: 4, dir: 90 }, 1).scene()[0]
check('вверх летит вверх, вниз — вниз', up.y < 700 && down.y > 700,
  `вверх y=${Math.round(up.y)}, вниз y=${Math.round(down.y)}`)

const heavy = at({ ...jet, count: 1, lifeMin: 4, lifeMax: 4, ay: 900 }, 1).scene()[0]
check('ускорение тянет', heavy.y > up.y, `без него ${Math.round(up.y)}, с ним ${Math.round(heavy.y)}`)

// --- 4. жизнь ------------------------------------------------------------------
console.log('\n=== жизнь ===')

const fresh = at({ ...jet, count: 1 }, 0).scene()[0]
const old = at({ ...jet, count: 1 }, 1.9).scene()[0]
near('свежая непрозрачна', fresh.opacity, 1, 0.01)
check('под конец угасает', old.opacity < 0.1, `${old.opacity.toFixed(2)}`)
near('без угасания держится', at({ ...jet, count: 1, fade: false }, 1.9).scene()[0].opacity, 1, 0.01)

const shrink = at({ ...jet, count: 1, finalScale: 0 }, 1.9).scene()[0]
check('конечный размер сжимает', shrink.w < 32 * 0.2, `${shrink.w.toFixed(1)} против 32`)

// --- 5. ничего не рисуется без картинки ------------------------------------------
console.log('\n=== пустое ===')

equal('без картинок частиц нет', at({ ...jet, srcs: [] }, 1).scene().length, 0)
equal('и при нуле штук тоже', at({ ...jet, count: 0 }, 1).scene().length, 0)

// --- 6. редактор ------------------------------------------------------------------
console.log('\n=== редактор ===')

const keys = def.editor.props().map((f) => f.key)
for (const k of ['count', 'lifeMin', 'dir', 'spread', 'speedMin', 'fade', 'depth']) {
  check(`${k} есть в инспекторе`, keys.includes(k))
}
// Область рождения бывает точкой, поэтому у рамки есть наименьший размер:
// иначе излучатель нечем было бы взять.
const b = def.editor.bounds({ ...S, x: 100, y: 100, w: 0, h: 0 })
check('точечный излучатель всё равно можно поймать', b.w >= 40 && b.h >= 40, `${b.w}x${b.h}`)
check('и он ловит курсор', def.editor.hit({ ...S, x: 100, y: 100, w: 0, h: 0 }, { x: 100, y: 100 }))

// --- 7. поворот по движению и складывающее наложение --------------------------
//
// Оба признака приехали из чужого формата и оба ничего не пересчитывают: один
// разворачивает картинку туда, куда частица летит, второй меняет способ
// наложения цвета.
console.log('\n=== по движению и свечение ===')

// Струя вправо без ускорения: угол движения ровно ноль, значит и поворот ноль.
const right = { ...jet, dir: 0, spread: 0, rotMin: 0, rotMax: 0, spinMin: 0, spinMax: 0 }
const plain = at(right, 1).scene().filter((s) => s.k === 'image')
const turned = at({ ...right, directed: true }, 1).scene().filter((s) => s.k === 'image')
check('без признака поворот остаётся как задан', plain.every((s) => s.rot === 0))
check('с признаком картинка смотрит по движению', turned.every((s) => Math.abs(s.rot) < 1e-6),
  `углы: ${turned.map((s) => s.rot.toFixed(2)).join(', ')}`)

// Та же струя вниз: движение под 90°, туда же и картинка.
const straightDown = at({ ...right, dir: 90, directed: true }, 1).scene().filter((s) => s.k === 'image')
check('струя вниз разворачивает картинку на 90°', straightDown.every((s) => Math.abs(s.rot - 90) < 1e-6),
  `углы: ${straightDown.map((s) => s.rot.toFixed(2)).join(', ')}`)

// Тяготение частиц не касается, но собственное ускорение — да: летящая вбок и
// падающая частица со временем смотрит всё круче вниз.
const arc = at({ ...right, ay: 400, directed: true, lifeMin: 2, lifeMax: 2 }, 1)
  .scene().filter((s) => s.k === 'image').map((s) => s.rot)
check('под ускорением угол растёт вместе с падением', Math.max(...arc) > Math.min(...arc) + 5,
  `от ${Math.min(...arc).toFixed(1)}° до ${Math.max(...arc).toFixed(1)}°`)

// Поворот при рождении остаётся поправкой, а не пропадает.
const tilted = at({ ...right, directed: true, rotMin: 30, rotMax: 30 }, 1)
  .scene().filter((s) => s.k === 'image')
check('заданный поворот прибавляется к углу движения', tilted.every((s) => Math.abs(s.rot - 30) < 1e-6))

// Наложение — свойство фигуры, а не отрисовки: сущность обязана его назвать,
// иначе рисовать нечем.
check('обычные частицы наложения не просят', plain.every((s) => s.blend === undefined))
check('складывающие просят сложение', at({ ...right, additive: true }, 1)
  .scene().filter((s) => s.k === 'image').every((s) => s.blend === 'plus-lighter'))

for (const k of ['directed', 'additive']) check(`${k} есть в инспекторе`, keys.includes(k))
