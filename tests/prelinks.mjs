// Заранее построенная конструкция.
//
// Уровень может начинаться не с россыпи шаров, а с готовой постройки. Приём для
// этого в проекте был с самого начала — системный шар живёт так, — но игровой
// им не пользовался, и заранее связанный шар просто уходил бродить по земле.
//
// Проверяется в основном разница между двумя смыслами одного и того же списка:
// у системного шара это постоянное правило, у игрового — начальное условие.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { toggleLinks } from '../src/entities/peer-links.js'
import { check, equal } from './assert.mjs'

const D = getEntity('game-ball').defaults()
const S = getEntity('system-ball').defaults()
const ground = { id: 'g', type: 'terrain', data: { points: [[0, 780], [1600, 780], [1600, 900], [0, 900]], smoothness: 0.35, fill: '#2a3326', edge: '#66804f' } }
const ball = (id, x, y, links = []) => ({ id, type: 'game-ball', data: { ...D, x, y, links } })
const world = (ents) => new World({ width: 1600, height: 900, gravity: { x: 0, y: 1800 }, entities: [ground, ...ents] })

// --- 1. конструкция появляется сразу ----------------------------------------
console.log('=== готовая постройка ===')

let w = world([ball('a', 700, 400, ['b', 'c']), ball('b', 800, 400, ['a', 'c']), ball('c', 750, 320, ['a', 'b'])])
w.step(1 / 60)
const balls = () => w.instances.filter((i) => i.type === 'game-ball')

equal('каждая пара связана один раз, а не дважды', w.physics.links.length, 3)
check('все три шара сразу в конструкции, а не бродят',
  balls().every((i) => i.rt.state === 'built'), balls().map((i) => i.rt.state).join(', '))
check('связи рисует тот, у кого id меньше',
  balls().reduce((n, i) => n + i.rt.links.length, 0) === 3)

const side = () => {
  const p = Object.fromEntries(balls().map((i) => [i.id, i.rt.p]))
  return Math.hypot(p.a.x - p.b.x, p.a.y - p.b.y)
}
const before = side()
for (let i = 0; i < 180; i++) w.step(1 / 60)
const after = side()
check('упавшая постройка держит форму', Math.abs(after - before) < 12,
  `сторона была ${before.toFixed(1)}, стала ${after.toFixed(1)}`)
equal('и не рассыпалась', w.physics.links.length, 3)

// --- 2. список у игрового шара — начальное условие ---------------------------
// Порванную связь восстанавливать нельзя: это отменяло бы игру.
console.log('\n=== порванное не отрастает ===')

w = world([ball('a', 700, 400, ['b']), ball('b', 800, 400, ['a'])])
w.step(1 / 60)
equal('связь построена', w.physics.links.length, 1)
w.physics.removeLink(w.physics.links[0])
for (let i = 0; i < 30; i++) w.step(1 / 60)
equal('и после разрыва не отрастает', w.physics.links.length, 0)

// --- 3. а у системного шара — постоянное правило -----------------------------
// Он опора: автор объявил связь, значит она должна быть.
console.log('\n=== у опоры наоборот ===')

w = new World({ width: 1600, height: 900, gravity: { x: 0, y: 1800 }, entities: [ground,
  { id: 'sa', type: 'system-ball', data: { ...S, x: 700, y: 400, links: ['sb'] } },
  { id: 'sb', type: 'system-ball', data: { ...S, x: 800, y: 400, links: ['sa'] } }] })
w.step(1 / 60)
equal('связь построена', w.physics.links.length, 1)
w.physics.removeLink(w.physics.links[0])
for (let i = 0; i < 30; i++) w.step(1 / 60)
equal('и восстанавливается', w.physics.links.length, 1)

// --- 4. ссылка в никуда не роняет уровень ------------------------------------
console.log('\n=== ссылка на то, чего нет ===')

w = world([ball('a', 700, 400, ['ghost'])])
for (let i = 0; i < 60; i++) w.step(1 / 60)
equal('связей не построено', w.physics.links.length, 0)
check('шар жив и ведёт себя обычно', balls().length === 1 && Number.isFinite(balls()[0].rt.p.y))

// --- 3b. готовое не стягивается ----------------------------------------------
// Длина покоя связи — про то, что строит игрок: он ставит шар куда попало, и
// связь подбирает его в сетку. Постройку, с которой уровень начинается, автор
// поставил именно так, и дёргать её в первом же кадре нельзя.
console.log('\n=== заданная длина покоя не трогает готовое ===')

w = world([
  { id: 'a', type: 'game-ball', data: { ...D, x: 400, y: 400, links: ['b'], linkMin: 60, linkMax: 60 } },
  { id: 'b', type: 'game-ball', data: { ...D, x: 580, y: 400, links: ['a'], linkMin: 60, linkMax: 60 } },
])
for (let i = 0; i < 120; i++) w.step(1 / 60)
const p = balls().map((i) => i.rt.p)
const kept = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)
check('расстояние осталось тем, каким его поставили', Math.abs(kept - 180) < 12,
  `поставили 180, длина покоя 60, стало ${kept.toFixed(1)}`)

// --- 4b. якорь ---------------------------------------------------------------
// Закреплённый шар — это тот же игровой шар, а не отдельный вид. Разведи их, и
// связь между ними станет невыразимой: список ищет соседа своего типа.
console.log('\n=== якорь ===')

w = world([
  { id: 'anchor', type: 'game-ball', data: { ...D, x: 700, y: 300, static: true, links: ['hang'] } },
  { id: 'hang', type: 'game-ball', data: { ...D, x: 700, y: 400, links: ['anchor'] } },
])
for (let i = 0; i < 180; i++) w.step(1 / 60)
const anchor = balls().find((i) => i.id === 'anchor').rt.p
const hang = balls().find((i) => i.id === 'hang').rt.p
check('якорь не сдвинулся', Math.abs(anchor.x - 700) < 0.01 && Math.abs(anchor.y - 300) < 0.01,
  `(${anchor.x.toFixed(2)}, ${anchor.y.toFixed(2)})`)
check('висящий на нём шар не упал на землю', hang.y < 500,
  `y = ${hang.y.toFixed(1)} (земля 780)`)
equal('связь цела', w.physics.links.length, 1)

// --- 5. редактор -------------------------------------------------------------
console.log('\n=== редактор ===')

const def = getEntity('game-ball')
check('групповая операция объявлена', def.editor.bulk?.label === 'Link / unlink')

const list = [ball('a', 0, 0), ball('b', 10, 0), ball('c', 20, 0)]
toggleLinks(list)
check('первое нажатие связывает всех попарно',
  list.every((e) => e.data.links.length === 2), list.map((e) => e.data.links.join('+')).join(' | '))
toggleLinks(list)
check('второе — разрывает', list.every((e) => e.data.links.length === 0))

toggleLinks(list)
def.editor.forget(list[0].data, 'b')
check('удалённого соседа вычёркивают из списка', !list[0].data.links.includes('b'),
  list[0].data.links.join(', '))
