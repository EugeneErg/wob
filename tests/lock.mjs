// Замок: область держит сигнал, пока в ней её ключ.
//
// Ключ — слово, а не ссылка. Родством связать их нельзя по смыслу: родство
// значит «я вожу тебя за собой», а замок ключ не возит. Слово же даёт «любой
// из» даром и не заставляет никого знать друг друга.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { EVENTS } from '../src/core/globals.js'
import { check, equal } from './assert.mjs'

const L = getEntity('lock').defaults()
const O = getEntity('object').defaults()
const T = getEntity('terrain').defaults()
const B = getEntity('game-ball').defaults()

const board = (lock, bodies) => {
  const w = new World({
    width: 1600, height: 900, gravity: { x: 0, y: 1800 },
    entities: [
      { id: 'g', type: 'terrain', data: { ...T, points: [[0, 700], [1600, 700], [1600, 900], [0, 900]] } },
      { id: 'k', type: 'lock', data: { ...L, x: 800, y: 640, w: 300, h: 120, signal: 'done', ...lock } },
      ...bodies,
    ],
  })
  return { w, run: (n) => { for (let i = 0; i < n; i++) w.step(1 / 60) }, sig: () => w.signals.get('done') }
}

const brick = (id, x, extra = {}) => ({
  id, type: 'object',
  data: { ...O, points: [[x, 300], [x + 80, 300], [x + 80, 360], [x, 360]], static: false, ...extra },
})

console.log('=== ключ по слову ===')

const named = board({ key: 'rocket' }, [brick('r', 760, { key: 'rocket' }), brick('x', 200)])
named.run(10)
equal('пока летит — заперт', named.sig(), false)
named.run(90)
equal('свой ключ открыл', named.sig(), true)

const stranger = board({ key: 'rocket' }, [brick('x', 760)])
stranger.run(100)
equal('чужое тело не открывает', stranger.sig(), false)

// «Любой из»: два тела с одним словом, замок открывает любое.
const many = board({ key: 'rocket' }, [brick('a', 700, { key: 'rocket' }), brick('b', 900, { key: 'rocket' })])
many.run(100)
equal('любой из носителей слова годится', many.sig(), true)

console.log('\n=== задержка ===')

const slow = board({ key: 'rocket', delay: 1 }, [brick('r', 760, { key: 'rocket' })])
slow.run(50)
equal('лежит, но срок не вышел', slow.sig(), false)
slow.run(60)
equal('срок вышел — открыт', slow.sig(), true)

console.log('\n=== пустой ключ ждёт постройку ===')

// Так закрывается целевая высота: замок широкий, тонкий и ждёт любой
// прицепленный шар. Свободный, летящий мимо, не считается.
const free = board({ key: '' }, [
  { id: 'b', type: 'game-ball', data: { ...B, x: 800, y: 300 } },
])
free.run(100)
equal('свободный шар не открывает', free.sig(), false)

const built = board({ key: '' }, [
  { id: 'b', type: 'game-ball', data: { ...B, x: 800, y: 640, static: true } },
])
built.run(30)
equal('прицепленный открывает', built.sig(), true)

console.log('\n=== как выглядит ===')

const def = getEntity('lock')
equal('по умолчанию в игре не виден', def.shapes(L, {}).length, 0)
check('но можно показать', def.shapes({ ...L, show: true }, {}).length > 0)
check('в редакторе виден всегда', def.editor.shapes(L).length > 0)
check('ключ настраивается', def.editor.props().some((f) => f.key === 'key'))

// --- шаг к цели -------------------------------------------------------------------
//
// Отдельного «уровень кончился» не нужно: цель уже считается шагами, и лунка
// их уже засчитывает. Замок делает то же самое, поэтому уровень с целью в один
// шаг кончается, когда замок открылся.
console.log('\n=== шаг к цели ===')

const counting = (extra) => {
  const w = new World({
    width: 1600, height: 900, gravity: { x: 0, y: 1800 },
    entities: [
      { id: 'g', type: 'terrain', data: { ...T, points: [[0, 700], [1600, 700], [1600, 900], [0, 900]] } },
      { id: 'k', type: 'lock', data: { ...L, x: 800, y: 640, w: 300, h: 120, key: 'rocket', counts: true, ...extra } },
      brick('r', 760, { key: 'rocket' }),
    ],
  })
  let done = 0
  w.on(EVENTS.progress, (e) => { done += e.delta })
  return { run: (n) => { for (let i = 0; i < n; i++) w.step(1 / 60) }, done: () => done, w }
}

const step = counting({})
step.run(10)
equal('пока не открыт — шагов нет', step.done(), 0)
step.run(90)
equal('открылся — один шаг', step.done(), 1)
step.run(60)
equal('и не набивает счёт, пока лежит', step.done(), 1)

check('counts есть в инспекторе', getEntity('lock').editor.props().some((f) => f.key === 'counts'))

// --- наоборот ---------------------------------------------------------------------
//
// Замок умеет держать, пока ключа НЕТ. Тем же полем выражается «пока здесь
// ничего не осталось» — условие, которое иначе потребовало бы своей сущности, а
// по сути это тот же замок, прочитанный с другой стороны.
console.log('\n=== наоборот ===')

const gone = board({ key: 'rocket', invert: true }, [brick('r', 760, { key: 'rocket' })])
gone.run(100)
equal('пока ключ внутри — заперт', gone.sig(), false)

const never = board({ key: 'rocket', invert: true }, [brick('x', 200)])
never.run(100)
equal('ключа нет — открыт', never.sig(), true)

check('invert есть в инспекторе', getEntity('lock').editor.props().some((f) => f.key === 'invert'))
