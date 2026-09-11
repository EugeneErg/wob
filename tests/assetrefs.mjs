// Уровень называет ассет, а не копирует его.
//
// ЗАЧЕМ
//
// Раньше ассет был штампом: поставил — его сущности легли копией. Для кочки
// незаметно, для настроенного вида шара нет. В наборе, ради которого всё
// затевалось, 54 вида на 2706 шаров: внешность копировалась бы пятьдесят раз
// каждая, почти четыре мегабайта на одни только части и волны.
//
// ПОЧЕМУ ЭТО НЕ СПОРИТ С ПОЛНОТОЙ ДАННЫХ
//
// В другом месте записано обратное правило: сохранённое не полагается на
// умолчания. Граница проходит по изменяемости. Умолчание меняется оттого, что
// кто-то правил движок, — молча и без согласия автора. Ассет не меняется вовсе:
// его нельзя ни исправить, ни удалить, только пометить устаревшим. Поэтому
// «ассет плюс отличия» — полное описание, а не обнадёживающее.

import { resolveAssets, resolveLevel, foldAssets, diffFrom } from '../src/core/assets.js'
import { check, equal } from './assert.mjs'

const ball = { r: 13, color: '#e2704a', parts: [{ name: 'body', src: 'body.png' }], x: 0, y: 0 }
const shelf = [
  { id: 'a-common', title: 'Common', entities: [{ id: 'ball', type: 'game-ball', data: ball }] },
  { id: 'a-pair', title: 'Motor and arm', entities: [
    { id: 'm', type: 'object', data: { mass: 4 } },
    { id: 'arm', type: 'object', data: { mass: 1 }, parent: 'm' },
  ] },
]

console.log('=== разворачивание ===')

const one = resolveAssets([
  { id: 'b-1', type: 'game-ball', asset: 'a-common', data: { x: 100, y: 200 } },
], shelf)

equal('сущность одна', one.entities.length, 1)
equal('поломок нет', one.missing.length, 0)
equal('поле из ассета доехало', one.entities[0].data.color, '#e2704a')
equal('сложное поле тоже', one.entities[0].data.parts[0].src, 'body.png')
equal('отличие перекрыло ассет', one.entities[0].data.x, 100)
equal('и ссылка осталась при сущности', one.entities[0].asset, 'a-common')

// Правка развёрнутого не должна доставать до ассета: иначе один поставленный
// шар менял бы вид всем остальным, и неизменяемость была бы на словах.
one.entities[0].data.parts[0].src = 'other.png'
equal('ассет не тронут правкой развёрнутого', shelf[0].entities[0].data.parts[0].src, 'body.png')

console.log('\n=== группа ===')

const pair = resolveAssets([
  { id: 'e1', type: 'object', asset: 'a-pair', member: 'm', data: { x: 10 } },
  { id: 'e2', type: 'object', asset: 'a-pair', member: 'arm', data: { x: 20 }, parent: 'e1' },
], shelf)
equal('обе части развернулись', pair.entities.length, 2)
equal('каждая взяла своё', `${pair.entities[0].data.mass},${pair.entities[1].data.mass}`, '4,1')
equal('родство внутри уровня цело', pair.entities[1].parent, 'e1')

console.log('\n=== поломка не заминается ===')

const bad = resolveAssets([
  { id: 'x', type: 'game-ball', asset: 'a-missing', data: {} },
  { id: 'y', type: 'object', asset: 'a-pair', member: 'nobody', data: {} },
], shelf)
equal('несуществующий ассет назван', bad.missing.length, 2)
equal('и сущностей от него не появилось', bad.entities.length, 0)
equal('сказано, какой именно', bad.missing[0].asset, 'a-missing')
equal('и какой участник', bad.missing[1].member, 'nobody')

// Заминать нельзя: такой уровень нельзя нарисовать, и подстановка пустышки
// спрятала бы поломку до того, как в неё сыграют.
check('пустышка не подставляется', !bad.entities.some((e) => e.id === 'x'))

console.log('\n=== сущности без ссылки ===')

const plain = resolveAssets([{ id: 'p', type: 'terrain', data: { points: [] } }], shelf)
equal('проходят как есть', plain.entities[0].data.points.length, 0)
equal('и поломкой не считаются', plain.missing.length, 0)

console.log('\n=== сворачивание ===')

// Редактор правит развёрнутое, а хранится ссылка и только отличия.
const edited = [{
  id: 'b-1', type: 'game-ball', asset: 'a-common',
  data: { ...ball, x: 100, y: 200, color: '#00ff00' },
}]
const folded = foldAssets(edited, shelf)
equal('осталось только отличное', Object.keys(folded[0].data).sort().join(','), 'color,x,y')
equal('ссылка на месте', folded[0].asset, 'a-common')
equal('совпадающее со сложным полем не отличие', folded[0].data.parts, undefined)

// Круг: развернуть — свернуть — снова развернуть должно дать то же самое.
const round = resolveAssets(folded, shelf).entities[0].data
equal('круг сходится по цвету', round.color, '#00ff00')
equal('и по тому, что пришло из ассета', round.parts[0].src, 'body.png')
equal('и по радиусу', round.r, 13)

// Ассет пропал — сущность остаётся полной. Потерять работу автора хуже, чем
// сохранить лишние поля.
const orphan = foldAssets([{ id: 'z', type: 'game-ball', asset: 'gone', data: { ...ball } }], shelf)
equal('без ассета данные не режутся', Object.keys(orphan[0].data).length, Object.keys(ball).length)

console.log('\n=== отличия ===')

equal('одинаковое отличием не считается', Object.keys(diffFrom({ a: 1 }, { a: 1 })).join(','), '')
equal('разное считается', Object.keys(diffFrom({ a: 1 }, { a: 2 })).join(','), 'a')
equal('сравнение по значению, а не по ссылке',
  Object.keys(diffFrom({ a: [1, 2] }, { a: [1, 2] })).join(','), '')
equal('новое поле — отличие', Object.keys(diffFrom({}, { b: 3 })).join(','), 'b')

console.log('\n=== уровень целиком ===')

const lvl = resolveLevel({
  id: 'l1', name: 'A level', width: 1600, height: 900, goal: 3,
  entities: [{ id: 'b', type: 'game-ball', asset: 'a-common', data: { x: 5 } }],
}, shelf)
equal('прочее у уровня не тронуто', `${lvl.level.name}/${lvl.level.goal}`, 'A level/3')
equal('сущности развернулись', lvl.level.entities[0].data.color, '#e2704a')

// --- реактивные данные разворачиваются так же, как обычные --------------------
//
// В редакторе уровень живёт в реактивном хранилище, то есть каждый вложенный
// массив и объект там — Proxy. Клонировать Proxy нельзя: `structuredClone`
// кидает DataCloneError, и уносит с собой весь экран — снаружи это выглядит как
// «уровень с ассетами не открывается», без единой подсказки о причине.
//
// Здесь Proxy подделан вручную: реактивности Vue в проверках нет, а нужна не
// она, а ровно то её свойство, о которое всё разбилось.
console.log('\n=== реактивные данные ===')

const deep = (o) => {
  if (!o || typeof o !== 'object') return o
  const out = Array.isArray(o) ? o.map(deep) : Object.fromEntries(Object.entries(o).map(([k, v]) => [k, deep(v)]))
  return new Proxy(out, {})
}

const liveAsset = { id: 'a-1', entities: [deep({ id: 'e', type: 'game-ball', data: { r: 13, links: ['b2'] } })] }
const livePlace = deep({ id: 'b1', type: 'game-ball', asset: 'a-1', data: { x: 10, links: ['b2'] } })

const live = resolveAssets([livePlace], [liveAsset])
equal('реактивное размещение разворачивается', live.missing.length, 0)
equal('и берёт значение из ассета', live.entities[0].data.r, 13)
equal('и своё поверх него', live.entities[0].data.x, 10)
check('а на выходе — обычные данные, без обёрток',
  JSON.stringify(live.entities[0].data.links) === '["b2"]')
