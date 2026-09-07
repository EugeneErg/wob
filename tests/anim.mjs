// Покадровая анимация картинки.
//
// Дорожки складываются с полями, а не заменяют их: автор поставил картинку и
// задал ей размер, а анимация лишь качает её вокруг этого. Иначе одну и ту же
// анимацию нельзя было бы повесить на два разных куста.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { equal, near } from './assert.mjs'

const def = getEntity('picture')
const P = def.defaults()
const PNG = 'https://example.test/x.png'

const at = (anim, t, base = {}) => {
  const w = new World({
    width: 1600, height: 900, gravity: { x: 0, y: 0 },
    entities: [{ id: 'p', type: 'picture', data: { ...P, src: PNG, x: 100, y: 200, w: 200, h: 100, ...base, anim } }],
  })
  for (let i = 0; i < Math.round(t * 60); i++) w.step(1 / 60)
  return w.scene()[0]
}

// --- 1. вращение и зацикливание ----------------------------------------------
console.log('=== вращение ===')

const spin = { dur: 1, loop: true, rot: [[0, 0], [0.5, 180], [1, 360]] }
near('в начале не повёрнута', at(spin, 0).rot, 0, 1e-6)
near('через четверть — на 90°', at(spin, 0.25).rot, 90, 1)
near('через полкруга — на 180°', at(spin, 0.5).rot, 180, 1)
near('за виток возвращается', at(spin, 1).rot, 0, 1)
near('и идёт на второй', at(spin, 1.25).rot, 90, 1)

const back = { dur: 1, loop: true, rot: [[0, 360], [0.5, 180], [1, 0]] }
near('обратная крутится в другую сторону', at(back, 0.25).rot, 270, 1)

// --- 2. складывается с полем, а не заменяет его -------------------------------
console.log('\n=== складывается с полем ===')

near('свой поворот картинки сохраняется', at(spin, 0.25, { rot: 30 }).rot, 120, 1)
const still = at(null, 0.25, { rot: 30 })
near('без анимации остаётся только свой', still.rot, 30, 1e-6)

// --- 3. масштаб тянет от середины --------------------------------------------
// Иначе картинка уползала бы вправо-вниз, и качающийся лист уходил бы с ветки.
console.log('\n=== масштаб ===')

const grow = { dur: 2, loop: false, sx: [[0, 1], [2, 2]], sy: [[0, 1], [2, 2]] }
const small = at(grow, 0)
const big = at(grow, 2)
near('размер вырос вдвое по ширине', big.w, small.w * 2, 1)
near('и по высоте', big.h, small.h * 2, 1)
near('середина осталась на месте по x', big.x + big.w / 2, small.x + small.w / 2, 1)
near('и по y', big.y + big.h / 2, small.y + small.h / 2, 1)

// --- 4. смещение и прозрачность ----------------------------------------------
console.log('\n=== смещение и прозрачность ===')

const slide = { dur: 1, loop: false, dx: [[0, 0], [1, 50]], dy: [[0, 0], [1, -20]] }
near('уехала вправо', at(slide, 1).x, at(slide, 0).x + 50, 1)
near('и вверх', at(slide, 1).y, at(slide, 0).y - 20, 1)

const fade = { dur: 1, loop: false, alpha: [[0, 1], [1, 0]] }
near('растворяется', at(fade, 1).opacity, 0, 0.01)
near('и на полпути наполовину', at(fade, 0.5).opacity, 0.5, 0.05)
near('своя непрозрачность умножается', at(fade, 0.5, { opacity: 0.4 }).opacity, 0.2, 0.02)

// --- 5. края дорожки ----------------------------------------------------------
// Вне списка держим крайние значения: анимация, начинающаяся не с нуля, не
// должна прыгать в первом кадре.
console.log('\n=== края ===')

const late = { dur: 4, loop: false, rot: [[1, 0], [3, 90]] }
near('до первой точки держится её значение', at(late, 0).rot, 0, 1e-6)
near('после последней — её', at(late, 3.9).rot, 90, 1e-6)

// --- 6. ничего лишнего --------------------------------------------------------
console.log('\n=== без анимации ===')

const plain = at(null, 1)
equal('картинка без анимации рисуется как раньше', `${plain.x},${plain.y},${plain.w}x${plain.h}`, '100,200,200x100')
equal('пустая анимация ничего не ломает', at({ dur: 0, loop: true }, 1).rot, 0)

// Заглушка редактора: там времени нет, и картинка обязана рисоваться в своём
// исходном положении, а не в случайной точке анимации.
const inEditor = def.shapes({ ...P, src: PNG, x: 100, y: 200, w: 200, h: 100, anim: spin }, null, null)
near('в редакторе показан первый кадр', inEditor[0].rot, 0, 1e-6)
