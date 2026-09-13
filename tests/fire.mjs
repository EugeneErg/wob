// Огонь.
//
// Жар — свойство точки из общего списка, как всасывание. Очаг ставит его и не
// знает, что загорится; горящий шар не знает, от чего загорелся. Ровно поэтому
// огонь работает между сущностями, ничего не зная про их виды.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, equal, near } from './assert.mjs'

const B = getEntity('game-ball').defaults()
const F = getEntity('fire').defaults()
const T = getEntity('terrain').defaults()

const floor = { id: 'g', type: 'terrain', data: { ...T, points: [[0, 780], [1600, 780], [1600, 900], [0, 900]] } }
const world = (ents) => new World({ width: 1600, height: 900, gravity: { x: 0, y: 0 }, entities: [floor, ...ents] })
const ball = (id, x, extra = {}) => ({ id, type: 'game-ball', data: { ...B, x, y: 400, static: true, ...extra } })
const fire = (x, extra = {}) => ({ id: 'f', type: 'fire', data: { ...F, x, y: 400, r: 40, ...extra } })
const alive = (w) => w.instances.filter((i) => i.type === 'game-ball').map((i) => i.id)
const run = (w, secs) => { for (let i = 0; i < secs * 60; i++) w.step(1 / 60) }

// --- 1. что не горит, то не горит ---------------------------------------------
console.log('=== негорючее ===')

let w = world([fire(300), ball('b', 340, { burnTime: 0 })])
run(w, 5)
equal('шар без срока горения не загорается', alive(w).join(), 'b')

// --- 2. загорается и догорает --------------------------------------------------
console.log('\n=== горит и догорает ===')

w = world([fire(300), ball('b', 340, { burnTime: 2 })])
run(w, 1)
const inst = w.instances.find((i) => i.id === 'b')
check('через секунду ещё горит', inst && inst.rt.burning > 0, `горит ${inst?.rt.burning?.toFixed(2)} с`)
check('и это видно', w.scene().some((s) => s.k === 'circle' && s.fill === B.fireColor))
run(w, 1.5)
equal('досрочив срок, исчезает', alive(w).join(), '')

// Далеко от очага не загорается: костёр не жжёт через пустоту.
w = world([fire(300), ball('b', 900, { burnTime: 1 })])
run(w, 4)
equal('вдали от огня цел', alive(w).join(), 'b')

// --- 3. идёт по связям, но не мгновенно ----------------------------------------
// Поджигай горящий шар соседей с первого тика — огонь пробежал бы всю постройку
// за четыре кадра, и отрезать горящую часть стало бы невозможно.
console.log('\n=== по цепочке ===')

const chain = () => world([
  fire(300),
  ball('b0', 340, { burnTime: 1, links: ['b1'] }),
  ball('b1', 430, { burnTime: 1, links: ['b0', 'b2'] }),
  ball('b2', 520, { burnTime: 1, links: ['b1', 'b3'] }),
  ball('b3', 610, { burnTime: 1, links: ['b2'] }),
])

// Засекаем, когда исчезает каждый: важны порядок и ровный шаг, а не заранее
// угаданные секунды.
w = chain()
const died = {}
for (let i = 0; i < 60 * 6; i++) {
  w.step(1 / 60)
  for (const id of ['b0', 'b1', 'b2', 'b3']) {
    if (!(id in died) && !alive(w).includes(id)) died[id] = +(i / 60).toFixed(2)
  }
}
const times = ['b0', 'b1', 'b2', 'b3'].map((id) => died[id])
check('сгорели все четверо', times.every(Number.isFinite), JSON.stringify(died))
check('и по очереди, слева направо',
  times.every((t, i) => !i || t > times[i - 1]), times.join(' → '))

// Шаг между ними — половина срока горения: столько пламени надо, чтобы
// разгореться и перекинуться дальше.
const steps = times.slice(1).map((t, i) => t - times[i])
check('шаг ровный и равен половине срока',
  steps.every((d) => Math.abs(d - 0.5) < 0.1), `шаги: ${steps.map((d) => d.toFixed(2)).join(', ')}`)

// --- 4. отрезанное не горит -----------------------------------------------------
// В этом вся игра: горящую часть можно отсечь.
console.log('\n=== отрезали ===')

w = chain()
w.step(1 / 60)
// Рвём связь между вторым и третьим, пока огонь до неё не дошёл.
const cut = w.physics.links.find((l) => {
  const xs = [l.a.x, l.b.x].sort((a, b) => a - b)
  return Math.round(xs[0]) === 430 && Math.round(xs[1]) === 520
})
check('связь для разрыва найдена', !!cut)
w.physics.removeLink(cut)
run(w, 5)
equal('за разрывом шары уцелели', alive(w).sort().join(), 'b2,b3')

// --- 5. огонь по воздуху отключается ---------------------------------------------
console.log('\n=== огонь только по связям ===')

w = world([
  fire(300),
  ball('b0', 340, { burnTime: 1, links: ['b1'], fireLinks: false }),
  ball('b1', 430, { burnTime: 1, links: ['b0'], fireLinks: false }),
])
run(w, 5)
equal('без хода по связям сгорает только тот, кто у огня', alive(w).join(), 'b1')

// --- 6. взрыв -------------------------------------------------------------------
console.log('\n=== взрыв ===')

const away = (blast) => {
  const v = world([
    fire(300),
    ball('bomb', 340, { burnTime: 0.5, ...blast }),
    { id: 'near', type: 'game-ball', data: { ...B, x: 440, y: 400, burnTime: 0 } },
  ])
  run(v, 2)
  const p = v.instances.find((i) => i.id === 'near')
  return p ? p.rt.p.x : null
}
const quiet = away({ blastRadius: 0, blastForce: 0 })
const boom = away({ blastRadius: 300, blastForce: 900 })
check('взрыв отбрасывает соседа', boom > quiet + 40,
  `без взрыва x = ${quiet?.toFixed(0)}, со взрывом ${boom?.toFixed(0)}`)

// --- 7. очаг ---------------------------------------------------------------------
console.log('\n=== очаг ===')

const def = getEntity('fire')
w = world([fire(300, { signal: 'sw' }), ball('b', 340, { burnTime: 1 })])
run(w, 4)
equal('очаг, ждущий сигнала, не жжёт', alive(w).join(), 'b')

w = world([fire(300, { signal: 'sw', invert: true }), ball('b', 340, { burnTime: 1 })])
run(w, 4)
equal('с обратным условием жжёт', alive(w).join(), '')

const off = def.shapes({ ...F, x: 0, y: 0 }, { p: { heat: 0 } }, null)
const on = def.shapes({ ...F, x: 0, y: 0 }, { p: { heat: 1 } }, null)
check('потухший очаг выглядит иначе', off.length < on.length, `${off.length} против ${on.length}`)
equal('невидимый ничего не рисует', def.shapes({ ...F, show: false }, { p: { heat: 1 } }, null).length, 0)

const keys = def.editor.props().map((f) => f.key)
for (const k of ['r', 'signal', 'invert']) check(`${k} есть в инспекторе`, keys.includes(k))

// --- 8. жар — обычное свойство точки ----------------------------------------------
console.log('\n=== жар в общем списке ===')

w = world([fire(300)])
w.step(1 / 60)
const hot = w.physics.points.filter((p) => p.heat > 0)
equal('очаг ставит жар в точке', hot.length, 1)
near('и радиус точки равен объявленному', hot[0].radius, 40, 1e-9)

// --- 9. пламя бежит по связи ------------------------------------------------
// В чужом наборе у горючей связи есть скорость горения и задержка, с которой
// она занимается. Разница с порогом «половина срока» видна в игре: бегущее
// пламя можно обогнать и отрезать горящую часть, а порог такого выбора не даёт.
console.log('\n=== пламя бежит по связи ===')

const runner = (extra) => world([
  fire(300),
  ball('b0', 340, { burnTime: 6, links: ['b1'], ...extra }),
  ball('b1', 640, { burnTime: 6, links: ['b0'], ...extra }),
])

// Связь длиной 300 px при скорости 100 px/с — три секунды хода.
w = runner({ fireSpeed: 100 })
let lit = null
for (let i = 0; i < 60 * 5 && lit === null; i++) {
  w.step(1 / 60)
  const far = w.instances.find((x) => x.id === 'b1')
  if (far?.rt?.burning) lit = +(i / 60).toFixed(2)
}
check('дальний занимается, когда пламя дошло', lit !== null && Math.abs(lit - 3) < 0.2, `занялся на ${lit} с`)

// Та же связь, но с задержкой в секунду: пламя выходит на секунду позже.
w = runner({ fireSpeed: 100, fireDelay: 1 })
let late = null
for (let i = 0; i < 60 * 6 && late === null; i++) {
  w.step(1 / 60)
  const far = w.instances.find((x) => x.id === 'b1')
  if (far?.rt?.burning) late = +(i / 60).toFixed(2)
}
check('задержка отодвигает ровно на себя', late !== null && Math.abs(late - 4) < 0.2, `занялся на ${late} с`)

// Обогнать и отрезать: рвём связь, пока пламя на полпути.
w = runner({ fireSpeed: 100 })
run(w, 1.5)
w.physics.removeLink(w.physics.links[0])
run(w, 6)
equal('отрезанный до подхода пламени уцелел', alive(w).join(), 'b1')
