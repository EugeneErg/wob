// Свойства шара: связь как описание, лазание отдельно от ходьбы, сила ходьбы.
//
// Главное, что здесь проверяется, — не «работает ли новое», а «не поехало ли
// старое». Значения по умолчанию подобраны так, чтобы совпадать с прежними
// зашитыми числами: содержимое, сделанное до этой правки, обязано считаться
// ровно как раньше, иначе пришлось бы двигать RULES_VERSION и обнулять рекорды.

import '../src/entities/index.js'
import { Physics } from '../src/core/solver.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, equal, near } from './assert.mjs'

const def = getEntity('game-ball')

// --- 1. верёвка против пружины ----------------------------------------------
// Разница ровно одна: провисшая верёвка не делает ничего. Растянутая ведёт
// себя как пружина, сжатая — как будто её нет.
console.log('=== верёвка и пружина ===')

function pull(rope, start, ticks) {
  const ph = new Physics({ gravity: { x: 0, y: 0 } })
  const a = ph.addPoint({ x: 0, y: 0, radius: 5, mass: 1, collision: { world: false, points: false } })
  const b = ph.addPoint({ x: start, y: 0, radius: 5, mass: 1, collision: { world: false, points: false } })
  ph.addLink(a, b, { rest: 100, spring: 1600, damping: 0.25, rope })
  for (let i = 0; i < ticks; i++) ph.step(1 / 60)
  return Math.hypot(b.x - a.x, b.y - a.y)
}

check('сжатая пружина распирает концы обратно', pull(false, 40, 120) > 90,
  `разошлись до ${pull(false, 40, 120).toFixed(1)} (покой 100)`)
check('провисшая верёвка не распирает', Math.abs(pull(true, 40, 120) - 40) < 0.5,
  `остались на ${pull(true, 40, 120).toFixed(1)} (были 40)`)

// Пока верёвка натянута, она неотличима от пружины — разница только в знаке C.
const rs = pull(true, 220, 2), ss = pull(false, 220, 2)
check('растянутая верёвка тянет ровно как пружина', Math.abs(rs - ss) < 1e-9 && rs < 219,
  `верёвка ${rs.toFixed(2)}, пружина ${ss.toFixed(2)} (были 220, покой 100)`)

// А как только провиснет — перестаёт что-либо делать, и концы едут по инерции
// дальше. Пружина в этот момент их поймает и вернёт к покою.
const ropeLate = pull(true, 220, 120), springLate = pull(false, 220, 120)
check('провиснув, верёвка отпускает концы, а пружина возвращает к покою',
  ropeLate < 90 && Math.abs(springLate - 100) < 5,
  `верёвка ${ropeLate.toFixed(1)}, пружина ${springLate.toFixed(1)} (покой 100)`)

// --- 2. жёсткость связи -----------------------------------------------------
// Провисание — прямое следствие жёсткости, и его видно числом.
console.log('\n=== жёсткость ===')

function sag(spring) {
  const ph = new Physics({ gravity: { x: 0, y: 1800 } })
  const pts = []
  for (let i = 0; i <= 6; i++) {
    pts.push(ph.addPoint({
      x: i * 60, y: 0, radius: 8, mass: 1,
      pinned: i === 0 || i === 6,
      collision: { world: false, points: false },
    }))
  }
  for (let i = 0; i < 6; i++) ph.addLink(pts[i], pts[i + 1], { spring, damping: 0.25 })
  for (let i = 0; i < 240; i++) ph.step(1 / 60)
  return Math.max(...pts.map((p) => p.y))
}

const soft = sag(400), stiff = sag(6000)
check('мягкая связь провисает сильнее жёсткой', soft > stiff + 1,
  `мягкая ${soft.toFixed(2)} px, жёсткая ${stiff.toFixed(2)} px`)

// --- 3. связь рвётся по своему пределу --------------------------------------
console.log('\n=== предел разрыва ===')

function hang(breakForce) {
  const ph = new Physics({ gravity: { x: 0, y: 1800 } })
  const top = ph.addPoint({ x: 0, y: 0, radius: 8, mass: 1, pinned: true, collision: { world: false, points: false } })
  const low = ph.addPoint({ x: 0, y: 60, radius: 8, mass: 400, collision: { world: false, points: false } })
  ph.addLink(top, low, { spring: 1600, damping: 0.25, breakForce })
  for (let i = 0; i < 180; i++) ph.step(1 / 60)
  return ph.links.length
}
equal('со слабым пределом связь рвётся', hang(500), 0)
equal('с высоким — держит', hang(1e9), 1)

// --- 3b. длина покоя связи ----------------------------------------------------
// Ноль означает «сколько получилось»: связь запоминает расстояние, на котором
// шары оказались при сцепке. Заданная длина стягивает их к ней — и конструкция
// сама подбирается в сетку, вместо того чтобы остаться такой, какой её накидали.
console.log('\n=== длина покоя ===')

// Меряем путь ИГРОКА: он берёт свободный шар и роняет его у опоры. Заранее
// объявленные связи сюда не годятся — у них правило своё, и проверяет его
// prelinks.mjs.
function dropAt(rest, at) {
  const opts = { ...def.defaults(), linkRest: rest, minLinks: 1, maxLinks: 1, range: 400 }
  const w = new World({
    width: 1600, height: 900, gravity: { x: 0, y: 0 },
    entities: [
      { id: 'anchor', type: 'game-ball', data: { ...opts, x: 400, y: 400, static: true } },
      { id: 'free', type: 'game-ball', data: { ...opts, x: 900, y: 700 } },
    ],
  })
  w.step(1 / 60)
  const b = w.instances.find((i) => i.id === 'free')
  b.def.pointer.down(b.rt, b.ctx, { x: b.rt.p.x, y: b.rt.p.y }, b.data)
  for (let k = 0; k < 12; k++) { b.def.pointer.move(b.rt, b.ctx, at, b.data); w.step(1 / 60) }
  b.def.pointer.up(b.rt, b.ctx, at, b.data)
  for (let i = 0; i < 240; i++) w.step(1 / 60)
  const p = w.instances.filter((i) => i.type === 'game-ball').map((i) => i.rt.p)
  return { gap: +Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y).toFixed(1), links: w.physics.links.length }
}

const loose = dropAt(0, { x: 620, y: 400 })
const snug = dropAt(90, { x: 620, y: 400 })
equal('связь построена в обоих случаях', `${loose.links}/${snug.links}`, '1/1')
near('без длины покоя связь держит то расстояние, на котором её сцепили', loose.gap, 220, 12)
near('с длиной покоя шар подтягивается к ней', snug.gap, 90, 12)

// --- 3c. будильщик ------------------------------------------------------------
console.log('\n=== пробуждение спящих ===')

function nap(wakeDist, apart) {
  const T2 = getEntity('terrain').defaults()
  const w = new World({
    width: 1600, height: 900, gravity: { x: 0, y: 1800 },
    entities: [
      { id: 'g', type: 'terrain', data: { ...T2, points: [[0, 600], [1600, 600], [1600, 900], [0, 900]] } },
      { id: 'sleeper', type: 'game-ball', data: { ...def.defaults(), x: 700, y: 560, asleep: true } },
      { id: 'waker', type: 'game-ball', data: { ...def.defaults(), x: 700 + apart, y: 560, wakeDist } },
    ],
  })
  for (let i = 0; i < 30; i++) w.step(1 / 60)
  const s2 = w.instances.find((i) => i.id === 'sleeper')
  return { asleep: s2.rt.asleep, hits: s2.rt.p.collision.points }
}
equal('без радиуса пробуждения спящий спит', nap(0, 60).asleep, true)
equal('в радиусе — просыпается', nap(120, 60).asleep, false)
equal('за радиусом — спит', nap(120, 400).asleep, true)

// Пробуждение делает две вещи: снимает сон и перестаёт сталкивать шар со своими.
// Разбудив соседа снаружи, вторую половину легко потерять — поэтому будильщик
// не будит, а зовёт, и просыпается спящий у себя, в единственном месте, где это
// вообще происходит.
equal('проснувшийся перестаёт сталкиваться со своими', nap(120, 60).hits, false)
equal('а спящий — сталкивается', nap(120, 400).hits, true)

// Радиус — это волна по спящей грозди, а не переносная побудка. Шар в руке не
// будит никого: иначе спящих можно было бы поднимать, просто поднеся к ним
// любой шар, а в исходнике радиуса нет ни у одного из тех, кого носят руками.
{
  const T2 = getEntity('terrain').defaults()
  const w = new World({
    width: 1600, height: 900, gravity: { x: 0, y: 1800 },
    entities: [
      { id: 'g', type: 'terrain', data: { ...T2, points: [[0, 600], [1600, 600], [1600, 900], [0, 900]] } },
      { id: 'sleeper', type: 'game-ball', data: { ...def.defaults(), x: 700, y: 560, asleep: true } },
      { id: 'hand', type: 'game-ball', data: { ...def.defaults(), x: 1200, y: 560, wakeDist: 200 } },
    ],
  })
  w.step(1 / 60)
  const held = w.instances.find((i) => i.id === 'hand')
  held.def.pointer.down(held.rt, held.ctx, { x: held.rt.p.x, y: held.rt.p.y }, held.data)
  for (let k = 0; k < 40; k++) {
    held.def.pointer.move(held.rt, held.ctx, { x: 730, y: 560 }, held.data)
    w.step(1 / 60)
  }
  const sleeper = w.instances.find((i) => i.id === 'sleeper')
  check('поднесённый в руке шар спящего не будит', sleeper.rt.asleep,
    `состояние несомого: ${held.rt.state}`)
}

// А волна по грозди идёт: разбудили одного — встали соседи, и дальше по цепочке.
{
  const T2 = getEntity('terrain').defaults()
  const near2 = (id, x) => ({ id, type: 'game-ball', data: { ...def.defaults(), x, y: 560, asleep: true, wakeDist: 80 } })
  const w = new World({
    width: 1600, height: 900, gravity: { x: 0, y: 1800 },
    entities: [
      { id: 'g', type: 'terrain', data: { ...T2, points: [[0, 600], [1600, 600], [1600, 900], [0, 900]] } },
      near2('s1', 700), near2('s2', 770), near2('s3', 840),
    ],
  })
  w.step(1 / 60)
  const at = (id) => w.instances.find((i) => i.id === id)
  check('гроздь спит', ['s1', 's2', 's3'].every((id) => at(id).rt.asleep))
  at('s1').rt.called = true
  for (let i = 0; i < 20; i++) w.step(1 / 60)
  check('разбудили крайнего — встала вся гроздь',
    ['s1', 's2', 's3'].every((id) => !at(id).rt.asleep))
}

// --- 4. значения по умолчанию совпадают с прежними зашитыми ------------------
// Уровень, сделанный до правки, не знает новых полей. Он обязан вести себя так
// же, как уровень с полями, выставленными по умолчанию.
console.log('\n=== старое содержимое не поехало ===')

const d = def.defaults()
equal('жёсткость по умолчанию', d.linkSpring, 1600)
equal('гашение по умолчанию', d.linkDamping, 0.25)
equal('предел разрыва по умолчанию', d.linkBreak, 26000)
equal('связь по умолчанию — пружина', d.linkRope, false)
equal('и без заданной длины покоя', d.linkRest, 0)
equal('сила ходьбы по умолчанию', d.walkForce, 1400)
equal('скорость лазания равна скорости ходьбы', d.climbSpeed, d.speed)

const ground = { id: 'g', type: 'terrain', data: { points: [[0, 780], [1600, 780], [1600, 900], [0, 900]], smoothness: 0.35, fill: '#2a3326', edge: '#66804f' } }
const ball = (extra) => ({ id: 'b', type: 'game-ball', data: { ...def.defaults(), x: 400, y: 300, ...extra } })

// у старого шара новых полей нет вовсе
const old = ball({})
for (const k of ['climbSpeed', 'walkForce', 'linkSpring', 'linkDamping', 'linkBreak', 'linkRope']) {
  delete old.data[k]
}
const run = (ent) => {
  const w = new World({ width: 1600, height: 900, gravity: { x: 0, y: 1800 }, entities: [ground, { ...ent }] })
  for (let i = 0; i < 180; i++) w.step(1 / 60)
  const p = w.instances.find((i) => i.type === 'game-ball').rt.p
  return [+p.x.toFixed(6), +p.y.toFixed(6)]
}
const a = run(old), b = run(ball({}))
check('шар без новых полей идёт след в след с шаром со значениями по умолчанию',
  a[0] === b[0] && a[1] === b[1], `без полей (${a}), с полями (${b})`)

// --- 5. поля доходят до редактора -------------------------------------------
console.log('\n=== редактор ===')

const keys = def.editor.props().map((f) => f.key)
for (const k of ['climbSpeed', 'walkForce', 'linkRope', 'linkSpring', 'linkDamping', 'linkBreak']) {
  check(`${k} есть в инспекторе`, keys.includes(k))
}
// Список полей нового шара когда-то был выписан в создании второй раз и разошёлся
// с defaults(). Проверяем, что он снова один.
const made = Object.keys(def.editor.create.finish({ ready: true, x: 1, y: 2 })).sort()
const want = Object.keys(def.defaults()).sort()
check('созданный в редакторе шар получает ровно тот же набор полей',
  made.join() === want.join(),
  made.join() === want.join() ? `${want.length} полей` : `лишние/недостающие: ${
    want.filter((k) => !made.includes(k)).concat(made.filter((k) => !want.includes(k))).join(', ')}`)
