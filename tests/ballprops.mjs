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
import { poseOf } from '../src/entities/game-ball/index.js'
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
//
// Сравнивать надо на одном тике, а не на двух. За два обе успевают проскочить
// длину покоя: жёсткость 1600 при податливой проекции подтягивает концы почти
// мгновенно, дальше верёвка провисает и перестаёт и держать, и гасить, а
// пружина продолжает и то и другое. Расходятся они правильно — но это уже
// разница провисшей верёвки и пружины, то есть не то, что здесь написано.
const rs = pull(true, 220, 1), ss = pull(false, 220, 1)
check('растянутая верёвка тянет ровно как пружина', Math.abs(rs - ss) < 1e-9 && rs < 219,
  `верёвка ${rs.toFixed(2)}, пружина ${ss.toFixed(2)} (были 220, покой 100)`)

// А как только провиснет — перестаёт что-либо делать, и концы едут по инерции
// дальше. Пружина в этот момент их поймает и вернёт к покою.
const ropeLate = pull(true, 220, 120), springLate = pull(false, 220, 120)
check('провиснув, верёвка отпускает концы, а пружина возвращает к покою',
  ropeLate < 90 && Math.abs(springLate - 100) < 5,
  `верёвка ${ropeLate.toFixed(1)}, пружина ${springLate.toFixed(1)} (покой 100)`)

// --- 1а. гашение — доля критического, а не доля скорости за шаг --------------
//
// Разница видна на перелёте. Растянутую связь отпускают и смотрят, насколько
// сильно она проскакивает длину покоя в обратную сторону: без гашения перелёт
// большой, у критического его почти нет, за критическим — нет вовсе.
//
// Число само по себе ничего не значит без этой шкалы. Прежнее «доля скорости за
// подшаг» ничего не говорило о том, что увидишь: 0.25 при подшаге 1/120 гасит
// колебание за тридцать миллисекунд, то есть насмерть, хотя по виду поля —
// четверть. И смысл менялся вместе с подшагом.
console.log('\n=== гашение ===')

function overshoot(damping) {
  const ph = new Physics({ gravity: { x: 0, y: 0 } })
  const a = ph.addPoint({ x: 0, y: 0, radius: 5, mass: 1, collision: { world: false, points: false } })
  const b = ph.addPoint({ x: 150, y: 0, radius: 5, mass: 1, collision: { world: false, points: false } })
  ph.addLink(a, b, { rest: 100, spring: 1600, damping })
  let min = Infinity
  for (let i = 0; i < 240; i++) { ph.step(1 / 240); if (i > 2) min = Math.min(min, Math.hypot(b.x - a.x, b.y - a.y)) }
  return 100 - min
}

const free = overshoot(0), quarter = overshoot(0.25), crit = overshoot(1), over = overshoot(1.9)
check('без гашения связь заметно проскакивает покой', free > 20, `перелёт ${free.toFixed(1)} px`)
check('чем больше доля, тем меньше перелёт', free > quarter && quarter > crit && crit > over,
  `0 → ${free.toFixed(1)}, 0.25 → ${quarter.toFixed(1)}, 1 → ${crit.toFixed(1)}, 1.9 → ${over.toFixed(1)} px`)
check('у критического перелёта почти нет', crit < free / 5, `${crit.toFixed(1)} px против ${free.toFixed(1)}`)
check('за критическим перелёта нет вовсе', over < 0.5, `${over.toFixed(2)} px`)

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
// Длина покоя новой связи прижимается к отрезку [linkMin, linkMax]. Короткая
// связь распирает шары до нижнего края, длинная стягивает к верхнему, а между
// ними держит ту длину, какая вышла. Так описано в чужом формате: `minlen` —
// «не короче», `shrinklen` — «к этой длине стягивается».
console.log('\n=== длина покоя ===')

// Меряем путь ИГРОКА: он берёт свободный шар и роняет его у опоры. Заранее
// объявленные связи сюда не годятся — у них правило своё, и проверяет его
// prelinks.mjs.
function dropAt(lo, hi, at) {
  const opts = { ...def.defaults(), linkMin: lo, linkMax: hi, minLinks: 1, maxLinks: 1, range: 400 }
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

const loose = dropAt(0, 0, { x: 620, y: 400 })
const snug = dropAt(90, 90, { x: 620, y: 400 })
const shrunk = dropAt(100, 140, { x: 620, y: 400 })
const inRange = dropAt(100, 260, { x: 620, y: 400 })
const pushed = dropAt(300, 0, { x: 620, y: 400 })
equal('связь построена во всех случаях', `${loose.links}/${snug.links}/${shrunk.links}/${inRange.links}/${pushed.links}`, '1/1/1/1/1')
near('без пределов связь держит то расстояние, на котором её сцепили', loose.gap, 220, 12)
near('с равными пределами шар подтягивается ровно к ним', snug.gap, 90, 12)
near('длинная связь стягивается к верхнему пределу', shrunk.gap, 140, 12)
near('между пределами длина остаётся той, какая вышла', inRange.gap, 220, 12)
near('короткая распирает до нижнего', pushed.gap, 300, 12)

// Жёсткость: у короткой — linkSpring, у построенной на всю дальность —
// linkSpringFar, между ними по прямой.
{
  const { linkShape } = await import('../src/entities/game-ball/index.js')
  const d0 = { ...def.defaults(), linkMin: 100, range: 200, linkSpring: 1600, linkSpringFar: 800 }
  equal('жёсткость короткой связи', linkShape(80, d0).spring, 1600)
  equal('на полпути — посередине', linkShape(150, d0).spring, 1200)
  equal('на всю дальность — дальняя', linkShape(200, d0).spring, 800)
  equal('без дальней жёсткость постоянна', linkShape(200, { ...d0, linkSpringFar: 0 }).spring, 1600)
}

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
// Гашение раньше было долей скорости за подшаг, теперь — долей критического, и
// число сменилось вместе со смыслом. 0.25 за подшаг при 1/120 — это затухание
// со скоростью 34.5 в секунду; у обычной связи (жёсткость 1600, массы по 1)
// собственная частота 40 рад/с, так что то же затухание даёт доля 0.86. Взято
// 0.9 — и потому, что это в пределах точности то же самое, и потому, что ровно
// столько стоит у большинства шаров в чужом наборе.
equal('гашение по умолчанию', d.linkDamping, 0.9)
equal('предел разрыва по умолчанию', d.linkBreak, 26000)
equal('связь по умолчанию — пружина', d.linkRope, false)
equal('и без пределов длины покоя', `${d.linkMin}/${d.linkMax}`, '0/0')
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

// --- липкость ------------------------------------------------------------------
//
// Шар держится за то, чего коснулся, и мера у этого одна с тяготением: липкость
// ниже него — сползает, выше — висит. Это не шершавость: та сопротивляется
// движению ВДОЛЬ поверхности и силы к ней не создаёт вовсе, поэтому прилипшего
// к потолку не удержала бы ни при какой величине.
console.log('\n=== липкость ===')

const ceiling = {
  id: 'c', type: 'terrain',
  data: { points: [[0, 0], [1600, 0], [1600, 200], [0, 200]], smoothness: 0.35, fill: '#2a3326', edge: '#66804f' },
}

// Шар вплотную под потолком: радиус по умолчанию, значит середина на 200 + r.
const hangUnder = (extra, ticks = 180) => {
  const d = def.defaults()
  const b = { id: 'b', type: 'game-ball', data: { ...d, x: 800, y: 200 + d.r, ...extra } }
  const w = new World({ width: 1600, height: 900, gravity: { x: 0, y: 1800 }, entities: [ceiling, b] })
  for (let i = 0; i < ticks; i++) w.step(1 / 60)
  // Не долетевший до низа шар мир убирает как потерянного, и это тоже ответ:
  // раз его нет — он упал.
  const inst = w.instances.find((i) => i.type === 'game-ball')
  return inst ? { y: inst.rt.p.y, pose: poseOf(inst.rt, b.data) } : { y: Infinity, pose: 'потерян' }
}

const noGlue = hangUnder({})
const tooWeak = hangUnder({ sticky: 900 })
const onCeiling = hangUnder({ sticky: 1800 })

check('без липкости шар падает с потолка', noGlue.y > 1000, `y = ${noGlue.y.toFixed(0)}`)
check('липкость слабее тяготения не держит', tooWeak.y > 1000, `y = ${tooWeak.y.toFixed(0)}`)
check('липкость вровень с тяготением держит', Math.abs(onCeiling.y - (def.defaults().r + 200)) < 1,
  `y = ${onCeiling.y.toFixed(1)}, потолок на 200`)
equal('и поза у прилипшего — «прилип»', onCeiling.pose, 'stuck')

// Три случая исходника: липнет всегда, только в конструкции, только вне её.
// Шар под потолком ни к чему не прицеплен, поэтому «только в конструкции» его
// держать не должно, а «только вне» — должно.
check('«только в конструкции» свободного не держит', hangUnder({ sticky: 1800, stickyWhen: 'built' }).y > 1000)
check('«только вне конструкции» свободного держит', Math.abs(hangUnder({ sticky: 1800, stickyWhen: 'free' }).y - (def.defaults().r + 200)) < 1)


// --- крепость и щадящая поверхность ---------------------------------------------
//
// Смертельная поверхность губит всё, что коснулось. Щадящая — всё, кроме
// помеченного крепким. Разница не косметическая: в чужом наборе череп помечен
// неуязвимым и обязан пройти там, где перемалывает обычных, и без этого
// различия такой уровень становится непроходимым — тихо, потому что сама
// поверхность работает.
console.log('\n=== крепость ===')

const floorOf = (extra) => ({
  id: 'f', type: 'terrain',
  data: { ...getEntity('terrain').defaults(), points: [[0, 800], [1600, 800], [1600, 900], [0, 900]], ...extra },
})

const survives = (floor, ball) => {
  const w = new World({
    width: 1600, height: 900, gravity: { x: 0, y: 1800 },
    entities: [floor, { id: 'b', type: 'game-ball', data: { ...def.defaults(), x: 800, y: 100, ...ball } }],
  })
  for (let i = 0; i < 180; i++) w.step(1 / 60)
  return w.instances.some((i) => i.id === 'b')
}

check('на обычном полу выживают все', survives(floorOf({}), {}))
check('смертельный губит обычного', !survives(floorOf({ deadly: true }), {}))
check('и крепкого тоже — он смертелен без оговорок',
  !survives(floorOf({ deadly: true }), { tough: true }))
check('щадящий губит обычного', !survives(floorOf({ deadly: true, sparesTough: true }), {}))
check('а крепкого пропускает', survives(floorOf({ deadly: true, sparesTough: true }), { tough: true }))

check('tough есть в инспекторе', def.editor.props().some((f) => f.key === 'tough'))
check('sparesTough есть в инспекторе рельефа',
  getEntity('terrain').editor.props().some((f) => f.key === 'sparesTough'))

// --- сцепка с прилипшим -----------------------------------------------------------
//
// Прилипший к стене шар может служить опорой, а может и не служить, и это
// разные вопросы. В чужом наборе разведено ровно так: липкий якорь держится за
// стену затем, чтобы к нему цеплялись, а липкая бомба и колючка — нет.
console.log('\n=== сцепка с прилипшим ===')

const stuckTo = (extra) => {
  const w = new World({
    width: 1600, height: 900, gravity: { x: 0, y: 1800 },
    entities: [ceiling, {
      id: 's', type: 'game-ball',
      data: { ...def.defaults(), x: 800, y: 200 + def.defaults().r, sticky: 1800, ...extra },
    }],
  })
  for (let i = 0; i < 120; i++) w.step(1 / 60)
  const inst = w.instances.find((i) => i.id === 's')
  return { stuck: inst?.rt.stuck, attachable: inst?.rt.p.attachable }
}

const openStuck = stuckTo({ static: true })
check('липкий якорь прилип', openStuck.stuck)
check('и к нему можно цепляться', openStuck.attachable)

const closedStuck = stuckTo({ static: true, anchorableStuck: false })
check('запретивший — тоже прилип', closedStuck.stuck)
check('но опорой не служит', !closedStuck.attachable)

check('anchorableStuck есть в инспекторе',
  def.editor.props().some((f) => f.key === 'anchorableStuck'))

// Липкой бывает не только сущность, но и поверхность: тогда держит она, а не
// коснувшийся. В чужом наборе это отдельный тег геометрии, и величины у него
// нет — только сам признак.
const ceilingSticky = {
  id: 'c2', type: 'terrain',
  data: { ...getEntity('terrain').defaults(), points: [[0, 0], [1600, 0], [1600, 200], [0, 200]], sticky: 1800 },
}
const underSticky = (() => {
  const d = def.defaults()
  const w = new World({
    width: 1600, height: 900, gravity: { x: 0, y: 1800 },
    entities: [ceilingSticky, { id: 'b', type: 'game-ball', data: { ...d, x: 800, y: 200 + d.r } }],
  })
  for (let i = 0; i < 180; i++) w.step(1 / 60)
  return w.instances.find((i) => i.id === 'b')?.rt.p.y ?? Infinity
})()
check('липкий потолок держит нелипкий шар', Math.abs(underSticky - (def.defaults().r + 200)) < 1,
  `y = ${underSticky.toFixed(1)}`)
check('sticky есть в инспекторе рельефа',
  getEntity('terrain').editor.props().some((f) => f.key === 'sticky'))
