// Кнопка: щелчок поднимает сигнал и, если велено, засчитывает шаг к цели.
//
// Она уже была сделана и убрана: четырнадцать кнопок чужого набора из
// пятнадцати оказались устройством его меню. Вернулась ради пятнадцатой —
// иконки MOM внутри уровня, — и ради того, чего у прежней не было: включения
// сигналом. Пока башня не дотянулась, щёлкать нечего.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { EVENTS } from '../src/core/globals.js'
import { check, equal } from './assert.mjs'

const def = getEntity('button')
const D = def.defaults()

const desk = (extra, signals = {}) => {
  const w = new World({
    width: 1600, height: 900, gravity: { x: 0, y: 0 },
    entities: [{ id: 'b', type: 'button', data: { ...D, x: 800, y: 400, up: '/a.png', signal: 'done', ...extra } }],
  })
  for (const [k, v] of Object.entries(signals)) w.setSignal(k, v)
  let steps = 0
  w.on(EVENTS.progress, (e) => { steps += e.delta })
  return {
    w, steps: () => steps,
    tick: () => w.step(1 / 60),
    press: () => { w.pointerDown({ x: 800, y: 400 }); w.pointerUp({ x: 800, y: 400 }); w.step(1 / 60) },
    sig: () => w.signals.get('done'),
  }
}

console.log('=== держит и щёлкает ===')

const held = desk({})
held.tick()
equal('в покое сигнала нет', held.sig(), false)
held.w.pointerDown({ x: 800, y: 400 }); held.tick()
equal('нажата — сигнал есть', held.sig(), true)
held.w.pointerUp({ x: 800, y: 400 }); held.tick()
equal('отпущена — снова нет', held.sig(), false)

const latch = desk({ latch: true })
latch.press()
equal('защёлка держит после щелчка', latch.sig(), true)
latch.press()
equal('второй щелчок выключает', latch.sig(), false)

console.log('\n=== включается сигналом ===')

// Так собирается «дотянулся И щёлкнул»: замок у иконки держит сигнал, пока
// рядом блок, а кнопка этим сигналом включается. Два разных вопроса задаёт
// каждый своей сущности.
const off = desk({ enabledBy: 'reachable', latch: true })
off.press()
equal('пока сигнала нет — нажать нельзя', off.sig(), false)

const on = desk({ enabledBy: 'reachable', latch: true }, { reachable: true })
on.press()
equal('сигнал появился — нажимается', on.sig(), true)

// Выключили нажатой — значит отпустили: держать сигнал от кнопки, которой
// нет, было бы обещанием, что её ещё можно нажать.
const cut = desk({ enabledBy: 'reachable' }, { reachable: true })
cut.w.pointerDown({ x: 800, y: 400 }); cut.tick()
equal('нажата', cut.sig(), true)
cut.w.setSignal('reachable', false); cut.tick()
equal('выключили — отпустило', cut.sig(), false)

console.log('\n=== шаг к цели ===')

const goal = desk({ counts: true, latch: true })
equal('до нажатия шагов нет', goal.steps(), 0)
goal.press()
equal('нажали — шаг', goal.steps(), 1)
goal.press(); goal.press()
equal('щелчок это событие, а не условие — шаг один', goal.steps(), 1)

console.log('\n=== как выглядит ===')

const shown = (rt, data) => def.shapes({ ...D, ...data }, rt)
equal('в покое — обычная картинка', shown({ ready: true }, { up: '/a.png', over: '/b.png' })[0].src, '/a.png')
equal('под курсором — вторая', shown({ ready: true, hover: true }, { up: '/a.png', over: '/b.png' })[0].src, '/b.png')
check('выключенная бледнее', shown({ ready: false }, { up: '/a.png' })[0].opacity < 1)
equal('без картинки не рисуется ничего', def.shapes(D, {}).length, 0)
check('в редакторе видна рамкой', def.editor.shapes({ ...D, x: 0, y: 0 }).length > 0)
