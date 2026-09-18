// Поза шара — что показывать.
//
// Три разных понятия легко перепутать, и путаница дорогая:
//
//   профиль  — вес и радиус, их три: свободный, в конструкции, спящий;
//   rt.state — что шар делает в решателе;
//   поза     — что рисовать. Выводится из первых двух и сама ничего не решает.
//
// Список поз закрытый: расширяется кодом, а не строкой в данных. Поэтому здесь
// проверяется и он сам — чтобы часть не могла сослаться на позу, которой нет.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { POSES, WAVED, EVENTS_OF_BALL, poseOf } from '../src/entities/game-ball/index.js'
import { check, equal, near } from './assert.mjs'

const B = getEntity('game-ball').defaults()
const T = getEntity('terrain').defaults()

console.log('=== список поз ===')
equal('поз столько же, сколько названо', POSES.length, 12)
check('все имена разные', new Set(POSES).size === POSES.length)
for (const need of ['stand', 'fall', 'built', 'walk', 'climb', 'drag', 'pull', 'asleep']) {
  check(`поза «${need}» есть`, POSES.includes(need))
}

// --- выводится из состояния ---------------------------------------------------
// Проверяем чистую функцию: она ничего не знает про мир и всё берёт из rt.
console.log('\n=== что из чего следует ===')

const at = (rt) => poseOf(rt, B)
equal('вынимаемый — pull', at({ state: 'pull', p: { vy: 0 } }), 'pull')
equal('в руке — drag', at({ state: 'drag', p: { vy: 0 } }), 'drag')
equal('в конструкции — built', at({ state: 'built', p: { vy: 0 } }), 'built')
equal('идёт — walk', at({ state: 'walk', p: { vy: 0 } }), 'walk')
equal('лезет — climb', at({ state: 'climb', p: { vy: 0 } }), 'climb')
// Прилипание сочетается с занятием, а не заменяет его: в исходнике это три
// отдельных состояния, и прилипший якорь не то же, что прилипший держатель.
equal('прилип свободным — stuck', at({ state: 'free', stuck: true, p: { vy: 0 } }), 'stuck')
equal('прилип в конструкции — stuckBuilt', at({ state: 'built', stuck: true, p: { vy: 0 } }), 'stuckBuilt')
equal('прилип и вынимают — stuckPull', at({ state: 'pull', stuck: true, p: { vy: 0 } }), 'stuckPull')
equal('засасывает — pipe', at({ state: 'free', p: { vy: 0, suction: 2 } }), 'pipe')

// Сон перебивает свободные позы, но не то, что делает игрок: спящего не тащат,
// а если тащат — он уже не спит.
equal('спит — asleep', at({ state: 'free', asleep: true, p: { vy: 0 } }), 'asleep')
equal('но в руке важнее сна', at({ state: 'drag', asleep: true, p: { vy: 0 } }), 'drag')

// --- падение ------------------------------------------------------------------
// Правило автора: свободный шар, движущийся по вертикали, падает. Голое
// «скорость не ноль» не годится: на кромке контакта она дрожит около нуля, и
// части мигали бы каждый кадр.
console.log('\n=== падает или стоит ===')

equal('покой — stand', at({ state: 'free', p: { vy: 0 } }), 'stand')
equal('дрожание на кромке — всё ещё stand', at({ state: 'free', p: { vy: 7 } }), 'stand')
equal('падает вниз — fall', at({ state: 'free', p: { vy: 300 } }), 'fall')
equal('летит вверх — тоже fall', at({ state: 'free', p: { vy: -300 } }), 'fall')
equal('катится вбок, но не по вертикали — stand', at({ state: 'free', p: { vy: 0, vx: 400 } }), 'stand')

// --- в настоящем мире ----------------------------------------------------------
// Чистой функции мало: надо, чтобы состояния, из которых она считает, реально
// возникали. Роняем шар на землю и смотрим обе позы подряд.
console.log('\n=== живьём ===')

const w = new World({
  width: 1200, height: 800, gravity: { x: 0, y: 1800 },
  entities: [
    { id: 'g', type: 'terrain', data: { ...T, points: [[0, 700], [1200, 700], [1200, 800], [0, 800]] } },
    { id: 'b', type: 'game-ball', data: { ...B, x: 600, y: 200 } },
  ],
})
const ball = () => w.instances.find((i) => i.id === 'b')
const pose = () => poseOf(ball().rt, ball().data)

for (let i = 0; i < 12; i++) w.step(1 / 60)
equal('отпущенный шар падает', pose(), 'fall')
for (let i = 0; i < 180; i++) w.step(1 / 60)
equal('долежавшись до земли — стоит', pose(), 'stand')
check('и позу вернуло из списка', POSES.includes(pose()))

// --- части --------------------------------------------------------------------
// Спрайты поверх тела. Часть видна, если её список поз пуст или содержит
// текущую. Списка нет у двух третей частей в наборе — они видны всегда.
console.log('\n=== части ===')

const PNG = 'https://example.test/body.png'
const def = getEntity('game-ball')
const draw = (parts, rt) => def.shapes({ ...B, x: 100, y: 100, parts }, rt, null)
  .filter((s) => s.k === 'image')

const rtFree = { state: 'free', p: { x: 100, y: 100, vy: 0, radius: 13, links: [] }, look: { x: 0, y: 1 }, preview: [] }
const rtBuilt = { ...rtFree, state: 'built' }

equal('без частей растров не рисуется', draw([], rtFree).length, 0)
equal('часть без списка поз видна всегда', draw([{ src: PNG, poses: [] }], rtFree).length, 1)
equal('и в конструкции тоже', draw([{ src: PNG, poses: [] }], rtBuilt).length, 1)

const hilite = [{ src: PNG, poses: ['built'] }]
equal('часть только для конструкции у свободного не видна', draw(hilite, rtFree).length, 0)
equal('а у встроенного видна', draw(hilite, rtBuilt).length, 1)

equal('часть без картинки не рисуется', draw([{ src: '', poses: [] }], rtFree).length, 0)

// Смещение задано в долях радиуса: шар меняет размер между профилями, и части
// обязаны ехать вместе с ним, а не отрываться.
const off = draw([{ src: PNG, poses: [], dx: 1, dy: 0, scale: 1 }], rtFree)[0]
equal('смещение считается от радиуса', off.x + off.w / 2, 100 + 13)

const big = draw([{ src: PNG, poses: [], scale: 2 }], rtFree)[0]
equal('масштаб растит часть', big.w, 13 * 2 * 2)

// Кружок остаётся, только пока рисовать больше нечего.
//
// Тут была проверка «тело рисуется и при наличии частей», и она проходила по
// ложной причине: искала любой кружок, а глаза шара тоже кружки. Ищем именно
// тело — по его цвету и радиусу.
const bodyIn = (shapes) => shapes.find((s) =>
  (s.k === 'circle' || s.k === 'ellipse') && s.fill === B.color)

check('без частей тело рисуется кружком',
  !!bodyIn(def.shapes({ ...B, x: 100, y: 100 }, rtFree, null)))

// Когда картинки есть, они и ЕСТЬ тело, а кружок под ними — второе тело,
// нарисованное поверх первого. У блока это особенно заметно: его картинка
// 200×50, а кружок вокруг неё радиусом сто.
check('с нарисованной частью кружка нет',
  !bodyIn(def.shapes({ ...B, x: 100, y: 100, parts: [{ src: PNG, poses: [] }] }, rtFree, null)))

// Но условие именно «в этой позе»: части только для конструкции не должны
// стирать тело у свободного шара, иначе он станет невидимым.
check('часть чужой позы кружок не убирает',
  !!bodyIn(def.shapes({ ...B, x: 100, y: 100, parts: [{ src: PNG, poses: ['built'] }] }, rtFree, null)))
check('а в своей — убирает',
  !bodyIn(def.shapes({ ...B, x: 100, y: 100, parts: [{ src: PNG, poses: ['built'] }] }, rtBuilt, null)))

// --- пропорция картинки ------------------------------------------------------
// Без неё часть рисуется квадратом: у тела блока картинка 200×50, и квадрат из
// неё даёт круг вместо бруска.
console.log('\n=== пропорция ===')

const wide = def.shapes({ ...B, x: 100, y: 100, parts: [{ src: PNG, poses: [], scale: 1, aspect: 4 }] }, rtFree, null)
  .find((s) => s.k === 'image')
near('ширина считается от радиуса', wide.w, 13 * 2, 1e-9)
near('а высота — из пропорции', wide.h, 13 * 2 / 4, 1e-9)

const square = def.shapes({ ...B, x: 100, y: 100, parts: [{ src: PNG, poses: [], scale: 1 }] }, rtFree, null)
  .find((s) => s.k === 'image')
near('без пропорции часть квадратная', square.h, square.w, 1e-9)

// --- в инспекторе ---------------------------------------------------------------
// Правило проекта: возможность, доступная импортёру и недоступную автору,
// считается несделанной.
console.log('\n=== доступно автору ===')

const props = def.editor.props(B)
const partsField = props.find((f) => f.key === 'parts')
check('части есть в инспекторе', !!partsField)
equal('и строку можно завести', partsField.grow, true)
const cells = Object.fromEntries(partsField.fields.map((f) => [f.key, f.type || 'number']))
equal('картинка выбирается, а не набирается', cells.src, 'media')
equal('позы — набор из закрытого списка', cells.poses, 'set')
equal('и список тот самый', partsField.fields.find((f) => f.key === 'poses').options, POSES)
check('засасываемость тоже открыта', props.some((f) => f.key === 'suckable'))

// --- волны ---------------------------------------------------------------------
// Синусная анимация частей. Отдельным списком, а не внутри части: в исходнике
// так же, и одна волна нередко качает несколько частей сразу.
console.log('\n=== волны ===')

const one = (parts, waves, rt) => def.shapes({ ...B, x: 100, y: 100, parts, waves }, rt, null)
  .find((s) => s.k === 'image')
const body = [{ name: 'body', src: PNG, poses: [], scale: 1 }]
const still = { ...rtFree, t: 0, phase: 0 }
const later = (t) => ({ ...rtFree, t, phase: 0 })

// Четверть круга частоты 1 — синус в единице, значит размах приложен целиком.
const bounce = [{ part: 'body', pose: '', prop: 'dy', freq: 1, amp: 0.5, shift: 0 }]
equal('в нулевой момент синус ничего не даёт', one(body, bounce, still).y, one(body, [], still).y)
near('через четверть круга — полный размах', one(body, bounce, later(0.25)).y - one(body, [], still).y, 13 * 0.5, 0.01)

const grow = [{ part: 'body', pose: '', prop: 'sx', freq: 1, amp: 0.5, shift: 0 }]
near('масштаб по x растёт от единицы', one(body, grow, later(0.25)).w, 13 * 2 * 1.5, 0.01)
near('а высота не тронута', one(body, grow, later(0.25)).h, 13 * 2, 0.01)

// Волна выбирает часть по имени: иначе синус для глаза качал бы и тело.
const two = [{ name: 'body', src: PNG, poses: [] }, { name: 'eye', src: PNG, poses: [] }]
const eyeOnly = [{ part: 'eye', pose: '', prop: 'dx', freq: 1, amp: 1, shift: 0 }]
const shots = def.shapes({ ...B, x: 100, y: 100, parts: two, waves: eyeOnly }, later(0.25), null)
  .filter((s) => s.k === 'image')
equal('тело осталось на месте', shots[0].x, one(body, [], still).x)
check('а глаз уехал', Math.abs(shots[1].x - shots[0].x) > 12)

// Волна привязана к позе: походка не должна играть у висящего в конструкции.
const walkOnly = [{ part: 'body', pose: 'walk', prop: 'dy', freq: 1, amp: 1, shift: 0 }]
equal('чужая поза волну не запускает', one(body, walkOnly, later(0.25)).y, one(body, [], still).y)
check('своя — запускает', one(body, walkOnly, { ...rtFree, state: 'walk', t: 0.25, phase: 0 }).y
  !== one(body, [], still).y)

// Волны складываются: у ходьбы тело сжимается по x, тянется по y и прыгает.
const both = [
  { part: 'body', pose: '', prop: 'dy', freq: 1, amp: 0.5, shift: 0 },
  { part: 'body', pose: '', prop: 'dy', freq: 1, amp: 0.5, shift: 0 },
]
near('две волны на одну величину складываются', one(body, both, later(0.25)).y - one(body, [], still).y, 13, 0.02)

// --- разброс ---------------------------------------------------------------------
// Иначе десяток одинаковых шаров качается в такт и конструкция дышит как один
// организм. Разброс берётся на группу: у ходьбы качаются тело и оба глаза, и
// если каждому достанется своя фаза, походка развалится.
console.log('\n=== разброс ===')

// Разброс односторонний и прибавляется: по описанию формата игра берёт число из
// отрезка [0, разброс] и прибавляет его к частоте, размаху и сдвигу.
const jit = [{ part: 'body', pose: '', prop: 'dy', freq: 1, amp: 0.5, shift: 0, group: 0, vShift: 0.5 }]
const atPhase = (ph) => def.shapes({ ...B, x: 100, y: 100, parts: body, waves: jit }, { ...rtFree, t: 0.25, phase: ph }, null)
  .find((s) => s.k === 'image').y
check('у разных шаров разная фаза', Math.abs(atPhase(0.3) - atPhase(0.8)) > 0.01)
equal('но у одного и того же она постоянна', atPhase(0.3), atPhase(0.3))

const g0 = { part: 'body', pose: '', prop: 'dy', freq: 1, amp: 0.5, group: 0, vShift: 0.5 }
const same = def.shapes({ ...B, x: 100, y: 100, parts: two, waves: [
  { ...g0, part: 'body' }, { ...g0, part: 'eye' },
] }, { ...rtFree, t: 0.25, phase: 0.42 }, null).filter((s) => s.k === 'image')
near('части одной группы качаются вместе', same[0].y, same[1].y, 1e-9)

// --- доступно автору ---------------------------------------------------------------
console.log('\n=== волны в инспекторе ===')

const wavesField = def.editor.props({ ...B, parts: two }).find((f) => f.key === 'waves')
check('волны есть в инспекторе', !!wavesField)
equal('и строку можно завести', wavesField.grow, true)
const wc = Object.fromEntries(wavesField.fields.map((f) => [f.key, f.type || 'number']))
equal('часть выбирается, а не набирается', wc.part, 'pick')
equal('поза тоже', wc.pose, 'pick')
equal('и что качать', wc.prop, 'pick')
equal('имена частей берутся из самого шара',
  wavesField.fields.find((f) => f.key === 'part').options({ parts: two }).join(','), 'body,eye')
equal('качать можно ровно четыре величины', WAVED.join(','), 'dx,dy,sx,sy')

// --- глаза ----------------------------------------------------------------------
// Глаз — обычная часть плюс зрачок. Зрачок ездит внутри неё в сторону взгляда;
// `pupilInset` — доля полуразмера, на которую он не доезжает до края.
console.log('\n=== глаза ===')

const PUP = 'https://example.test/pupil.png'
const eye = [{ name: 'eye', src: PNG, poses: [], scale: 1, pupil: PUP, pupilInset: 0.2, pupilSize: 0.3 }]
const shot = (rt) => def.shapes({ ...B, x: 100, y: 100, parts: eye }, rt, null).filter((s) => s.k === 'image')

const down = shot({ ...rtFree, look: { x: 0, y: 1 } })
equal('глаз и зрачок — две фигуры', down.length, 2)
equal('зрачок поверх глаза', down[1].layer > down[0].layer, true)
check('глядя вниз, зрачок ниже середины глаза',
  down[1].y + down[1].h / 2 > down[0].y + down[0].h / 2)

const right = shot({ ...rtFree, look: { x: 1, y: 0 } })
check('глядя вправо — правее', right[1].x + right[1].w / 2 > right[0].x + right[0].w / 2)
near('и по вертикали ровно посередине', right[1].y + right[1].h / 2, right[0].y + right[0].h / 2, 1e-9)

// Отступ отмеряется от КРАЯ глаза, и это не придирка к словам: в описании
// формата прямо сказано, что при отступе меньше зрачка тот вылезает наружу, а
// при большом — замирает в середине. Оба случая закрепляем: это поведение
// исходника, и переносить надо его, а не своё представление о приличиях.
const inside = [{ name: 'eye', src: PNG, poses: [], scale: 1, pupil: PUP, pupilInset: 0.4, pupilSize: 0.3 }]
const held = def.shapes({ ...B, x: 100, y: 100, parts: inside }, { ...rtFree, look: { x: 1, y: 0 } }, null)
  .filter((s) => s.k === 'image')
check('отступа хватает — зрачок внутри глаза',
  held[1].x >= held[0].x - 1e-9 && held[1].x + held[1].w <= held[0].x + held[0].w + 1e-9)

const tiny = [{ name: 'eye', src: PNG, poses: [], scale: 1, pupil: PUP, pupilInset: 0, pupilSize: 0.3 }]
const poke = def.shapes({ ...B, x: 100, y: 100, parts: tiny }, { ...rtFree, look: { x: 1, y: 0 } }, null)
  .filter((s) => s.k === 'image')
check('отступа не хватает — зрачок вылезает, как и в исходнике',
  poke[1].x + poke[1].w > poke[0].x + poke[0].w)

const wideInset = [{ name: 'eye', src: PNG, poses: [], scale: 1, pupil: PUP, pupilInset: 4, pupilSize: 0.3 }]
const pinned = def.shapes({ ...B, x: 100, y: 100, parts: wideInset }, { ...rtFree, look: { x: 1, y: 0 } }, null)
  .filter((s) => s.k === 'image')
near('большой отступ держит зрачок в середине',
  pinned[1].x + pinned[1].w / 2, pinned[0].x + pinned[0].w / 2, 1e-9)

equal('часть без зрачка рисуется одна',
  def.shapes({ ...B, x: 100, y: 100, parts: [{ src: PNG, poses: [] }] }, rtFree, null)
    .filter((s) => s.k === 'image').length, 1)

// --- растяжение и болтанка ------------------------------------------------------
// Оба берутся из ОПИСАНИЯ ФОРМАТА, а не из догадки: `stretch` — это
// {скорость},{вдоль},{поперёк}, и тянет часть движение шара; `xrange`/`yrange` —
// отрезок, в котором часть ездит при движении, и по умолчанию её нет вовсе.
console.log('\n=== растяжение ===')

const strip = [{ name: 'body', src: PNG, poses: [], scale: 1, speedRef: 100, stretchAlong: 2, stretchAcross: 0.5 }]
const moving = (vx, vy) => def.shapes({ ...B, x: 100, y: 100, parts: strip },
  { ...rtFree, p: { ...rtFree.p, vx, vy } }, null).find((s) => s.k === 'image')

const rest = moving(0, 0)
near('в покое часть не растянута', rest.w, 13 * 2, 1e-9)
near('и не сплющена', rest.h, 13 * 2, 1e-9)

const fast = moving(100, 0)
near('на полной скорости тянется вдоль движения', fast.w, 13 * 2 * 2, 1e-9)
near('и сжимается поперёк', fast.h, 13 * 2 * 0.5, 1e-9)
equal('и разворачивается по движению', fast.rot, 0)

const half = moving(50, 0)
near('на половине скорости — половина растяжения', half.w, 13 * 2 * 1.5, 1e-9)

const falling = moving(0, 100)
near('падая вниз, часть повёрнута по движению', falling.rot, 90, 1e-9)

const noRef = def.shapes({ ...B, x: 100, y: 100, parts: [{ src: PNG, poses: [], scale: 1, stretchAlong: 2 }] },
  { ...rtFree, p: { ...rtFree.p, vx: 500 } }, null).find((s) => s.k === 'image')
near('без указанной скорости растяжения нет вовсе', noRef.w, 13 * 2, 1e-9)

console.log('\n=== болтанка ===')

// По умолчанию части НЕ болтает: в описании формата сказано прямо, что без
// xrange/yrange часть стоит на месте.
const fixedPart = [{ name: 'body', src: PNG, poses: [], scale: 1, speedRef: 100 }]
const sway = [{ name: 'body', src: PNG, poses: [], scale: 1, speedRef: 100, dxMin: -0.5, dxMax: 0.5 }]
const xAt = (parts, vx) => def.shapes({ ...B, x: 100, y: 100, parts },
  { ...rtFree, p: { ...rtFree.p, vx } }, null).find((s) => s.k === 'image')
near('без отрезка часть стоит на месте', xAt(fixedPart, 100).x, xAt(fixedPart, 0).x, 1e-9)
check('с отрезком — отстаёт от движения', xAt(sway, 100).x < xAt(sway, 0).x)
near('и ровно на свой отрезок', xAt(sway, 0).x - xAt(sway, 100).x, 13 * 0.5, 1e-9)
check('в другую сторону — в другую', xAt(sway, -100).x > xAt(sway, 0).x)

// Волны болтанкой не ограничены: это два разных движения, и в исходнике тоже.
const pushed = def.shapes({ ...B, x: 100, y: 100, parts: fixedPart,
  waves: [{ part: 'body', pose: '', prop: 'dy', freq: 1, amp: 1, shift: 0 }] }, later(0.25), null)
  .find((s) => s.k === 'image')
near('волна двигает часть и без отрезка', pushed.y - one(body, [], still).y, 13, 0.02)

// --- в инспекторе ------------------------------------------------------------------
console.log('\n=== глаза в инспекторе ===')

const pcells = Object.fromEntries(partsField.fields.map((f) => [f.key, f.type || 'number']))
equal('зрачок выбирается картинкой', pcells.pupil, 'media')
for (const k of ['pupilInset', 'pupilSize', 'speedRef', 'stretchAlong', 'stretchAcross', 'dxMin', 'dxMax', 'dyMin', 'dyMax']) {
  check(`${k} открыт автору`, k in pcells)
}

// --- связка картинкой --------------------------------------------------------------
// В исходнике связь — всегда растр, натянутый между шарами: видны волокна и
// узлы. Пока картинки нет, рисуется линией, как рисовалась всегда.
console.log('\n=== связка ===')

const link = { a: { x: 100, y: 100 }, b: { x: 200, y: 100 }, tension: 0, breakForce: 1 }
const withLinks = (extra) => def.shapes(
  { ...B, x: 100, y: 100, ...extra },
  { ...rtFree, links: [link] }, null,
)
const plainLink = withLinks({})
check('без картинки связь — линии', plainLink.some((s) => s.k === 'line'))
check('и растра среди них нет', !plainLink.some((s) => s.k === 'image'))

const LNK = 'https://example.test/strand.png'
const drawn = withLinks({ linkSrc: LNK, linkWidth: 0.5 })
const strand = drawn.find((s) => s.k === 'image')
check('с картинкой рисуется растр', !!strand)
check('и линий связи больше нет', !drawn.some((s) => s.k === 'line'))

// Связка нарисована СТОЯ: тяж идёт по высоте картинки. В наборе это так у всех
// двадцати трёх связок и ни у одной иначе. Раньше здесь ждали обратного —
// и ждали зря: растянутая поперёк, она давала бабочку с остриями вместо тяжа.
near('длина связи — это ВЫСОТА растра', strand.h, 100, 1e-9)
near('толщина — ширина, и считается от размера шара', strand.w, 0.5 * 13 * 2, 1e-9)
near('середина растра — середина связи', strand.x + strand.w / 2, 150, 1e-9)
near('и по второй оси тоже', strand.y + strand.h / 2, 100, 1e-9)
equal('стоячая картинка довёрнута на прямой угол', strand.rot, -90)

// Куда легла длинная сторона — вот что важно на самом деле. Какая сторона
// картинки длинная, это соглашение и его можно менять; а то, что она легла
// ровно на связь, менять нельзя. Поэтому проверяем концы, а не углы.
const longEnds = (s) => {
  const cx = s.x + s.w / 2, cy = s.y + s.h / 2
  const t = s.rot * Math.PI / 180
  // поворот в svg: (x,y) → (x·cos − y·sin, x·sin + y·cos); берём точку (0, h/2)
  const ex = -Math.sin(t) * s.h / 2, ey = Math.cos(t) * s.h / 2
  return [{ x: cx + ex, y: cy + ey }, { x: cx - ex, y: cy - ey }]
}
const onLink = (s, l) => {
  const [p, q] = longEnds(s)
  const fits = (u, v) => Math.hypot(u.x - v.x, u.y - v.y) < 1e-6
  return (fits(p, l.a) && fits(q, l.b)) || (fits(p, l.b) && fits(q, l.a))
}
check('длинная сторона растра легла ровно на концы связи', onLink(strand, link))

const up = { a: { x: 100, y: 100 }, b: { x: 100, y: 0 }, tension: 0, breakForce: 1 }
const vert = def.shapes({ ...B, x: 100, y: 100, linkSrc: LNK }, { ...rtFree, links: [up] }, null)
  .find((s) => s.k === 'image')
near('вертикальная связь длиной в саму себя', vert.h, 100, 1e-9)
check('и она тоже легла на свои концы', onLink(vert, up))

const slant = { a: { x: 100, y: 100 }, b: { x: 180, y: 40 }, tension: 0, breakForce: 1 }
const diag = def.shapes({ ...B, x: 100, y: 100, linkSrc: LNK }, { ...rtFree, links: [slant] }, null)
  .find((s) => s.k === 'image')
near('косая связь длиной в саму себя', diag.h, 100, 1e-9)
check('и косая легла на свои концы', onLink(diag, slant))

const wprops = def.editor.props(B).map((f) => f.key)
for (const k of ['linkSrc', 'linkWidth', 'linkColor']) check(`${k} открыт автору`, wprops.includes(k))

// --- размер по позе ---------------------------------------------------------------
// В исходнике это statescales: шар в конструкции бывает заметно крупнее
// свободного. Множитель общий на все части, иначе раздутое тело разъехалось бы
// со своими глазами.
console.log('\n=== размер по позе ===')

const grown = { sizes: [{ pose: 'built', scale: 2 }] }
const sizeAt = (rt) => def.shapes({ ...B, x: 100, y: 100, parts: body, ...grown }, rt, null)
  .find((s) => s.k === 'image').w
near('в своей позе шар крупнее', sizeAt(rtBuilt), 13 * 2 * 2, 1e-9)
near('в чужой — обычный', sizeAt(rtFree), 13 * 2, 1e-9)
near('без записей ничего не меняется',
  def.shapes({ ...B, x: 100, y: 100, parts: body }, rtBuilt, null).find((s) => s.k === 'image').w, 13 * 2, 1e-9)

const together = [{ name: 'body', src: PNG, poses: [] }, { name: 'eye', src: PNG, poses: [], dx: 0.5 }]
const pair = def.shapes({ ...B, x: 100, y: 100, parts: together, ...grown }, rtBuilt, null)
  .filter((s) => s.k === 'image')
near('части растут вместе', pair[1].w, pair[0].w, 1e-9)

// --- выбор одной части из группы ----------------------------------------------------
// В исходнике у части бывает список картинок, и игра берёт случайную на каждый
// шар: так тело набирается из разных капель и шары одного вида перестают быть
// близнецами. У нас это несколько частей с общим номером выбора — клетка
// остаётся одной картинкой, и автор видит все варианты строками.
console.log('\n=== один из нескольких ===')

const A = 'https://example.test/a.png'
const C = 'https://example.test/c.png'
const variants = [
  { name: 'body', src: A, poses: [], pick: 1 },
  { name: 'body', src: PNG, poses: [], pick: 1 },
  { name: 'body', src: C, poses: [], pick: 1 },
]
const drawnFor = (ph) => def.shapes({ ...B, x: 100, y: 100, parts: variants }, { ...rtFree, phase: ph }, null)
  .filter((s) => s.k === 'image')
equal('из группы рисуется ровно одна часть', drawnFor(0.1).length, 1)
equal('и у того же шара всегда та же', drawnFor(0.1)[0].src, drawnFor(0.1)[0].src)
// Семи образцов мало, чтобы что-то утверждать: на них легко получить два
// варианта из трёх и решить, что третий недостижим. Берём триста и смотрим не
// только на «разные», но и на перекос — вариант, который выпадает вдесятеро
// реже прочих, всё равно что отсутствует.
const tally = new Map()
for (let i = 0; i < 300; i++) {
  const src = drawnFor(i / 300)[0].src
  tally.set(src, (tally.get(src) || 0) + 1)
}
equal('выпадают все варианты группы', tally.size, 3)
check('и все они из группы', [...tally.keys()].every((s) => [A, PNG, C].includes(s)))
const counts = [...tally.values()]
check('без сильного перекоса', Math.min(...counts) * 3 > Math.max(...counts),
  `выпало ${counts.sort((a, b) => b - a).join(' / ')} из 300`)

const mixed = [...variants, { name: 'eye', src: PUP, poses: [] }]
equal('часть без номера рисуется всегда',
  def.shapes({ ...B, x: 100, y: 100, parts: mixed }, rtFree, null)
    .filter((s) => s.k === 'image').length, 2)

// --- в инспекторе --------------------------------------------------------------------
console.log('\n=== новое в инспекторе ===')

const sizesField = def.editor.props(B).find((f) => f.key === 'sizes')
check('размер по позе открыт автору', !!sizesField)
equal('и строку можно завести', sizesField.grow, true)
equal('поза выбирается из списка', sizesField.fields.find((f) => f.key === 'pose').type, 'pick')
check('номер выбора открыт автору', partsField.fields.some((f) => f.key === 'pick'))

// --- звуки на события -----------------------------------------------------------
//
// Проигрыватель устроен сверкой: мир каждый кадр говорит, что ДОЛЖНО звучать
// сейчас. Это несущее — время в игре идёт не только вперёд, повтор прыгает
// назад и крутится на удвоенной скорости, и событийное «сыграть» пришлось бы
// отматывать вручную.
//
// Поэтому одноразовый звук тоже объявляется, просто недолго.
console.log('\n=== звуки ===')

const G = getEntity('terrain').defaults()
const drop = (sounds) => {
  const w = new World({
    width: 1200, height: 800, gravity: { x: 0, y: 1800 },
    entities: [
      { id: 'g', type: 'terrain', data: { ...G, points: [[0, 700], [1200, 700], [1200, 800], [0, 800]] } },
      { id: 'b', type: 'game-ball', data: { ...B, x: 600, y: 200, sounds } },
    ],
  })
  const heard = []
  for (let i = 0; i < 300; i++) {
    w.step(1 / 60)
    for (const s of w.sounds) if (!heard.some((h) => h.id === s.id)) heard.push(s)
  }
  return heard
}

const bounced = drop([{ event: 'bounce', src: 'bounce.ogg', volume: 0.8 }])
equal('падение с высоты подаёт удар', bounced.length, 1)
equal('и тем звуком, что назначен', bounced[0].src, 'bounce.ogg')
equal('громкость доехала', bounced[0].volume, 0.8)
equal('и он одноразовый, а не по кругу', bounced[0].loop, false)

// Событие без назначенного звука — нормальный исход, а не пропуск.
equal('без назначения тихо', drop([]).length, 0)
equal('чужое событие не звучит', drop([{ event: 'exit', src: 'x.ogg' }]).length, 0)

// Касание считается по появлению, а не по наличию: иначе лежащий шар подавал бы
// «приземлился» каждый кадр, и звук слился бы в гул.
check('лежащий шар не гудит', bounced.length === 1, `подано ${bounced.length} раз за 5 секунд`)

// --- список событий ---------------------------------------------------------------
console.log('\n=== события в инспекторе ===')

equal('событий столько, сколько в исходнике', EVENTS_OF_BALL.length, 21)
check('все имена разные', new Set(EVENTS_OF_BALL).size === EVENTS_OF_BALL.length)
const sf = def.editor.props(B).find((f) => f.key === 'sounds')
check('звуки открыты автору', !!sf)
equal('событие выбирается из списка', sf.fields.find((f) => f.key === 'event').type, 'pick')
equal('и список тот самый', sf.fields.find((f) => f.key === 'event').options, EVENTS_OF_BALL)
equal('файл выбирается как звук, а не как картинка', sf.fields.find((f) => f.key === 'src').kind, 'sound')
