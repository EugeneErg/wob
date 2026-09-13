// Уровень, который кончается тем, что довезённую штуку разбивают.
//
// В чужом формате это `endonmessage`: лопнувшая таблетка поднимает зашитый в
// игру сценарий, а тот кончает уровень. Сценария у нас нет и взять неоткуда, но
// само событие в данных есть — лопающая поверхность на дне и шар с начинкой.
// Шаг к цели и говорит то же самое: эту штуку довезли и разбили.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, equal } from './assert.mjs'

const T = getEntity('terrain').defaults()
const B = { ...getEntity('game-ball').defaults(), minLinks: 0, maxLinks: 0, climber: false, jump: 0, poppable: true }

function drop(extra) {
  const w = new World({
    width: 1200, height: 900, gravity: { x: 0, y: 1800 }, goal: 1,
    entities: [
      { id: 'grinder', type: 'terrain', data: { ...T, points: [[0, 800], [1200, 800], [1200, 900], [0, 900]], bursting: true } },
      { id: 'pill', type: 'game-ball', data: { ...B, x: 600, y: 300, ...extra } },
    ],
  })
  let steps = 0
  w.on('goal:progress', (e) => { steps += e.delta })
  for (let i = 0; i < 180; i++) w.step(1 / 60)
  return { steps, alive: w.instances.some((i) => i.id === 'pill') }
}

const counted = drop({ popCounts: true })
const plain = drop({})

equal('лопнувшая таблетка засчитывает шаг', counted.steps, 1)
check('и сама исчезает', counted.alive === false)
equal('обычный лопающийся шар шага не даёт', plain.steps, 0)
check('но так же лопается', plain.alive === false)
