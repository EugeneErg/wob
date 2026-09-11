// Конвертер чужого формата и сущности движка не должны разъезжаться.
//
// ПОЧЕМУ КОНВЕРТЕР НЕ СПРАШИВАЕТ УМОЛЧАНИЯ
//
// Он мог бы брать `getEntity('picture').defaults()` и подмешивать. Так и было,
// и это неверно дважды:
//
//   сохранённый уровень обязан быть полным. Поле, приезжающее из умолчания,
//     меняется задним числом, когда умолчание правят: данные не трогали, а
//     уровень стал другим;
//   конвертер, спрашивающий реестр, привязан к клиенту. Его дело — чужой
//     формат, а не устройство сущностей.
//
// Поэтому он называет каждое поле сам. Цена такого решения ровно одна: наборы
// полей могут разойтись молча — у сущности появится поле, а конвертер о нём не
// узнает, и уровень приедет с дырой. Эта проверка и есть плата за развязку.
//
// ПОЧЕМУ ЧЕРЕЗ ФАЙЛ, А НЕ ИМПОРТОМ
//
// Раньше заготовки лежали в `tools/import-wog.mjs` и брались отсюда импортом.
// Это работало, пока конвертер был здесь же, и перестало быть правдой, когда он
// переехал на бэк: сторож остался сторожить мёртвого, а живой мог разойтись с
// сущностями молча — то есть правило перестало охраняться раньше, чем это
// кто-либо заметил.
//
// Теперь список полей выкладывает сам конвертер:
//
//   php artisan wob:convert <res> --fields=tests/converter-fields.json
//
// и читается он не из объявления рядом с кодом, а из того, что конвертер на
// самом деле сложил в пакет по всему набору. Обновлять файл — часть правки
// конвертера, ровно как поднимать версию правил — часть правки физики.
//
// Ловится при этом та сторона, ради которой всё затевалось: поле, добавленное
// сущности здесь, роняет проверку сразу, потому что в файле его нет.

import '../src/entities/index.js'
import { getEntity } from '../src/core/registry.js'
import { LAYERS } from '../src/core/globals.js'
import { readFileSync } from 'node:fs'
import { check, equal } from './assert.mjs'

const dump = JSON.parse(readFileSync(new URL('./converter-fields.json', import.meta.url), 'utf8'))
const BLANKS = dump.entities

console.log('=== поля заготовок ===')

const problems = []
for (const [type, blank] of Object.entries(BLANKS)) {
  const def = getEntity(type)
  if (!def) { problems.push(`${type}: такой сущности в реестре нет`); continue }
  const want = Object.keys(def.defaults()).sort()
  const have = Object.keys(blank.fields).sort()
  for (const k of want) if (!have.includes(k)) problems.push(`${type}.${k}: сущность завела поле, конвертер его не заполняет`)
  for (const k of have) if (!want.includes(k)) problems.push(`${type}.${k}: конвертер кладёт поле, которого у сущности нет`)
}
check('у каждой заготовки ровно те поля, что у сущности', !problems.length,
  problems.length ? problems.join('; ') : `${Object.keys(BLANKS).length} заготовок сошлись`)

// Поле, которое конвертер заполняет не всегда, — дыра в половине уровней.
// Размещения, стоящие на ассете, сюда не попадают: они хранят одни отличия, и
// неполнота у них не изъян, а смысл ссылки.
const partial = Object.entries(BLANKS)
  .filter(([, blank]) => blank.sometimes.length)
  .map(([type, blank]) => `${type}: ${blank.sometimes.join(', ')}`)
check('и заполняет их у каждой сущности, а не через раз', !partial.length,
  partial.length ? partial.join('; ') : 'пропусков нет')

// Типы тоже: строка вместо числа не поле пропустит, а тихо испортит значение.
console.log('\n=== типы значений ===')

const kind = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v)
const wrong = []
for (const [type, blank] of Object.entries(BLANKS)) {
  const def = getEntity(type).defaults()
  for (const [k, was] of Object.entries(blank.fields)) {
    if (def[k] === undefined) continue
    if (kind(def[k]) !== was) wrong.push(`${type}.${k}: ${was} вместо ${kind(def[k])}`)
  }
}
check('и того же вида', !wrong.length, wrong.length ? wrong.join('; ') : 'все значения того же вида')

// --- слои ---------------------------------------------------------------------
// Конвертер раскладывает картинки по глубине своими числами. Если шкала слоёв в
// движке сдвинется, задник окажется перед конструкцией, и ничто об этом не
// скажет: уровень соберётся, просто нарисуется наизнанку.
console.log('\n=== слои ===')

for (const [name, value] of Object.entries(dump.layers)) {
  equal(`слой «${name}» тот же, что в движке`, value, LAYERS[name])
}
