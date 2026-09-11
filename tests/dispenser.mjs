// Раздатчик: по нажатию делает копию того, что к нему прицеплено.
//
// Проверяется не «сколько выдал», а поводок: предел стоит на том, сколько
// копий живо СЕЙЧАС. Выданное лопнуло по дороге — выдавай ещё; пока живо —
// нельзя. Без первого уровень заставлял бы проходить заново из-за одной
// оплошности, без второго раздатчик ломал бы любую цель.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, equal } from './assert.mjs'

const B = getEntity('game-ball').defaults()
const T = getEntity('terrain').defaults()
const D = getEntity('dispenser').defaults()

const floor = (extra) => ({
  id: 'f', type: 'terrain',
  data: { ...T, points: [[0, 800], [1600, 800], [1600, 900], [0, 900]], ...extra },
})

const stand = (extra = [], limit = 2) => {
  const w = new World({
    width: 1600, height: 900, gravity: { x: 0, y: 1800 },
    entities: [
      { id: 'd', type: 'dispenser', data: { ...D, x: 400, y: 200, limit } },
      { id: 'proto', type: 'game-ball', parent: 'd', data: { ...B, x: 400, y: 240, r: 9 } },
      ...extra,
    ],
  })
  return {
    w,
    balls: () => w.instances.filter((i) => i.type === 'game-ball').length,
    press: () => { w.pointerDown({ x: 400, y: 200 }); w.pointerUp({ x: 400, y: 200 }); w.step(1 / 60) },
    run: (n) => { for (let i = 0; i < n; i++) w.step(1 / 60) },
  }
}

console.log('=== образец ждёт своего часа ===')

const idle = stand()
equal('до нажатия в мире никого', idle.balls(), 0)
idle.run(60)
equal('и сам он не появляется', idle.balls(), 0)

console.log('\n=== предел на живые копии ===')

const lim = stand([floor({ deadly: true })])
lim.press()
equal('нажали раз — одна копия', lim.balls(), 1)
lim.press()
equal('нажали два — две', lim.balls(), 2)
lim.press()
equal('нажали три — предел держит', lim.balls(), 2)

// Обе падают на шипы и гибнут: место освобождается.
lim.run(120)
equal('обе погибли', lim.balls(), 0)
lim.press()
equal('после потери можно ещё', lim.balls(), 1)

console.log('\n=== труба места не освобождает ===')

// Дошедшее до трубы засчитано, и освобождать под него место значило бы
// разрешить одним раздатчиком бесконечно много донесённых. Повод ухода
// приходит вместе с известием, и раздатчик его различает.
//
// Спрашиваем правило там, где оно живёт, а не через настоящую трубу: труба
// засасывает по своим условиям, и проверка про них — не про это.
const def = getEntity('dispenser')
const счёт = (why) => {
  const rt = { live: 2 }
  def.lost(rt, null, D, why, 'кто-то')
  return rt.live
}
equal('потерянная копия освобождает место', счёт('gone'), 1)
equal('погибшая тоже', счёт('death'), 1)
equal('а дошедшая до трубы — нет', счёт('taken'), 2)

console.log('\n=== как выглядит ===')

equal('в игре не рисует ничего', def.shapes(D, {}).length, 0)
check('в редакторе показан меткой', def.editor.shapes({ ...D, x: 10, y: 10 }).length > 0)
check('предел настраивается', def.editor.props().some((f) => f.key === 'limit'))
