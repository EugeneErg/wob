// Шары друг с другом: кто кого расталкивает.
//
// Прицепленный шар нарочно проходит сквозь других — иначе постройка не
// собиралась бы. Но в чужом наборе у этого есть два исключения, и оба заметны:
// глыба и Beauty расталкивают построенное всегда (`collidewithattached`, 75
// шаров), а балун и Pilot распирают соседей, пока сами висят в конструкции
// (`collideattached`, 292 шара).

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check } from './assert.mjs'

const B = { ...getEntity('game-ball').defaults(), minLinks: 1, maxLinks: 2, range: 200 }
const T = getEntity('terrain').defaults()
const world = (ents, g = 1800) => new World({ width: 1600, height: 900, gravity: { x: 0, y: g }, entities: ents })
const run = (w, sec) => { for (let i = 0; i < sec * 60; i++) w.step(1 / 60) }
const at = (w, id) => w.instances.find((i) => i.id === id)?.rt?.p

// Построенная пара и свободный шар, падающий ровно на неё. Падающий не умеет
// ни цепляться, ни лазать, ни ходить: иначе он встал бы в конструкцию, залез на
// связь или ускакал по полу, и проверялось бы не столкновение, а они.
//
// Меряем, куда он опустился ниже всего: остановился на построенном — значит
// оно его держит, ушёл к полу — значит прошёл насквозь.
const STILL = { minLinks: 0, maxLinks: 0, climber: false, jump: 0, speed: 0, walkForce: 0 }

function dropOnto(free, built) {
  const w = world([
    { id: 'g', type: 'terrain', data: { ...T, points: [[0, 800], [1600, 800], [1600, 900], [0, 900]] } },
    { id: 'a', type: 'game-ball', data: { ...B, x: 700, y: 500, static: true, links: ['b'], ...built } },
    { id: 'b', type: 'game-ball', data: { ...B, x: 700, y: 620, links: ['a'], ...built } },
    { id: 'f', type: 'game-ball', data: { ...B, x: 700, y: 560, ...STILL, ...free } },
  ])
  let low = 0
  for (let i = 0; i < 180; i++) { w.step(1 / 60); low = Math.max(low, at(w, 'f').y) }
  return low
}

console.log('=== сквозь построенное ===')

const through = dropOnto({}, {})
const stopped = dropOnto({ hitsBuilt: true }, {})
check('обычный проходит сквозь конструкцию и падает на пол', through > 780, `ниже всего был на ${through.toFixed(1)}`)
check('расталкивающий построенное — останавливается на ней', stopped < 620, `ниже всего был на ${stopped.toFixed(1)}`)
// Признак смотрит на ДРУГОГО: «толкаюсь с теми, кто в конструкции». Значит
// построенный шар с этим признаком свободного не держит — свободный не в
// конструкции, и толкаться им не о чем. Я сперва ждал здесь обратного и
// проверка поймала ожидание, а не правило.
const asked = dropOnto({}, { hitsBuilt: true })
check('а построенный с тем же признаком свободного не держит', asked > 780,
  `ниже всего был на ${asked.toFixed(1)}`)

console.log('\n=== пока оба в конструкции ===')

// Два шара висят на общем якоре так, что их тела перекрываются.
function sideBySide(extra) {
  const w = world([
    { id: 'anchor', type: 'game-ball', data: { ...B, x: 700, y: 400, static: true, links: ['l', 'r'] } },
    { id: 'l', type: 'game-ball', data: { ...B, x: 694, y: 500, links: ['anchor'], ...extra } },
    { id: 'r', type: 'game-ball', data: { ...B, x: 706, y: 500, links: ['anchor'], ...extra } },
  ], 0)
  run(w, 2)
  return Math.hypot(at(w, 'l').x - at(w, 'r').x, at(w, 'l').y - at(w, 'r').y)
}

const overlap = sideBySide({})
const apart = sideBySide({ builtHitsBuilt: true })
check('обычные висят один в другом', overlap < 20, `между серединами ${overlap.toFixed(1)} px`)
check('распирающие друг друга расходятся на свои радиусы', apart > 24, `между серединами ${apart.toFixed(1)} px`)

// Тот же признак вне конструкции ничего не меняет: он про «пока оба в ней».
{
  const w = world([
    { id: 'g', type: 'terrain', data: { ...T, points: [[0, 800], [1600, 800], [1600, 900], [0, 900]] } },
    { id: 'a', type: 'game-ball', data: { ...B, x: 700, y: 500, static: true, links: ['b'] } },
    { id: 'b', type: 'game-ball', data: { ...B, x: 700, y: 620, links: ['a'] } },
    { id: 'f', type: 'game-ball', data: { ...B, x: 700, y: 560, ...STILL, builtHitsBuilt: true } },
  ])
  run(w, 3)
  check('свободный с этим признаком по-прежнему проходит сквозь конструкцию', at(w, 'f').y > 760,
    `y = ${at(w, 'f').y.toFixed(1)}`)
}

console.log('\n=== разброс скорости ===')

// Двое одинаковых идут по земле в одну сторону. Без разброса они неразличимы,
// с разбросом расходятся — и каждый держит свой темп от начала до конца.
function pacesOf(spread) {
  const w = world([
    { id: 'g', type: 'terrain', data: { ...T, points: [[0, 800], [1600, 800], [1600, 900], [0, 900]] } },
    ...[0, 1, 2, 3].map((i) => ({
      id: `w${i}`, type: 'game-ball',
      data: { ...B, x: 300 + i * 90, y: 780, speedSpread: spread },
    })),
  ])
  run(w, 1)
  return [0, 1, 2, 3].map((i) => +(w.instances.find((x) => x.id === `w${i}`).rt.pace).toFixed(3))
}

const same = pacesOf(0)
const varied = pacesOf(0.5)
check('без разброса темп у всех ровно один', same.every((p) => p === 1), same.join(', '))
check('с разбросом темпы разные', new Set(varied).size === varied.length, varied.join(', '))
check('и все укладываются в объявленную долю',
  varied.every((p) => p >= 0.5 - 1e-9 && p <= 1.5 + 1e-9), varied.join(', '))
