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

import '../src/entities/index.js'
import { getEntity } from '../src/core/registry.js'
import { LAYERS } from '../src/core/globals.js'
import { BLANKS, USED_LAYERS } from '../tools/import-wog.mjs'
import { check, equal } from './assert.mjs'

console.log('=== поля заготовок ===')

const problems = []
for (const [type, blank] of Object.entries(BLANKS)) {
  const def = getEntity(type)
  if (!def) { problems.push(`${type}: такой сущности в реестре нет`); continue }
  const want = Object.keys(def.defaults()).sort()
  const have = Object.keys(blank).sort()
  for (const k of want) if (!have.includes(k)) problems.push(`${type}.${k}: сущность завела поле, конвертер его не заполняет`)
  for (const k of have) if (!want.includes(k)) problems.push(`${type}.${k}: конвертер кладёт поле, которого у сущности нет`)
}
check('у каждой заготовки ровно те поля, что у сущности', !problems.length,
  problems.length ? problems.join('; ') : `${Object.keys(BLANKS).length} заготовок сошлись`)

// Типы тоже: строка вместо числа не поле пропустит, а тихо испортит значение.
console.log('\n=== типы значений ===')

const kind = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v)
const wrong = []
for (const [type, blank] of Object.entries(BLANKS)) {
  const def = getEntity(type).defaults()
  for (const k of Object.keys(blank)) {
    if (def[k] === undefined) continue
    if (kind(blank[k]) !== kind(def[k])) wrong.push(`${type}.${k}: ${kind(blank[k])} вместо ${kind(def[k])}`)
  }
}
check('и того же вида', !wrong.length, wrong.length ? wrong.join('; ') : 'все значения того же вида')

// --- слои ---------------------------------------------------------------------
// Конвертер раскладывает картинки по глубине своими числами. Если шкала слоёв в
// движке сдвинется, задник окажется перед конструкцией, и ничто об этом не
// скажет: уровень соберётся, просто нарисуется наизнанку.
console.log('\n=== слои ===')

equal('шкала слоёв та же, что в движке', JSON.stringify(USED_LAYERS), JSON.stringify(LAYERS))
