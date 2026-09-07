// Документация не отстала от кода.
//
// Она уже один раз отстала: за десяток итераций прибавилось пять сущностей и
// десяток полей, а справочник продолжал описывать прежний набор. Неверная
// документация хуже отсутствующей — по отсутствующей идут читать код, а по
// неверной делают выводы.
//
// Здесь проверяется не текст, а покрытие: у каждой сущности реестра есть свой
// раздел, и в нём упомянуто каждое её поле. Что про поле написано — дело автора,
// но умолчать о нём молча больше не выйдет.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import '../src/entities/index.js'
import { allEntities } from '../src/core/registry.js'
import { check, equal } from './assert.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs-ru')
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8')

console.log('=== справочник сущностей ===')

const ref = read('05-сущности.md')
const types = allEntities()
const missing = []
const undocumented = []

for (const def of types) {
  const section = ref.split('## ').find((s) => s.startsWith(`${def.type} — `))
  if (!section) { missing.push(def.type); continue }
  for (const field of Object.keys(def.defaults())) {
    if (!section.includes(`\`${field}\``)) undocumented.push(`${def.type}.${field}`)
  }
}

check('у каждой сущности есть свой раздел', !missing.length,
  missing.length ? `не описаны: ${missing.join(', ')}` : `${types.length} сущностей`)
check('и в нём упомянуто каждое её поле', !undocumented.length,
  undocumented.length ? `не упомянуты: ${undocumented.join(', ')}` : 'все поля на месте')

// Порядок разделов обещан тот же, что в рельсе редактора. Обещание дешёвое, а
// перепутанный порядок сбивает: читатель ищет сущность там, где видел кнопку.
const order = [...ref.matchAll(/^## ([a-z-]+) — /gm)].map((m) => m[1])
equal('порядок разделов совпадает с порядком кнопок',
  order.join(' '), types.map((d) => d.type).join(' '))

console.log('\n=== счётчики в тексте ===')

// Число сущностей названо словом в двух местах. Слово легко забыть поправить.
// Число названо словом, а не цифрой, и слово легко забыть поправить. Словарь
// заканчивается там, где заканчивается — если сущностей станет больше, проверка
// про это промолчит, и это осознанно: лучше молчание, чем ложная тревога.
const WORDS = {
  13: 'тринадцать', 14: 'четырнадцать', 15: 'пятнадцать', 16: 'шестнадцать',
  17: 'семнадцать', 18: 'восемнадцать', 19: 'девятнадцать', 20: 'двадцать',
  21: 'двадцать один', 22: 'двадцать два', 23: 'двадцать три', 24: 'двадцать четыре',
  25: 'двадцать пять',
}
const word = WORDS[types.length]
check('справочник называет верное число сущностей',
  !word || new RegExp(word, 'i').test(ref), `их ${types.length} (${word || 'нет слова в словаре'})`)
check('и оглавление тоже',
  !word || new RegExp(word, 'i').test(read('README.md')))

console.log('\n=== фасад мира ===')

// Список методов фасада в описании архитектуры — единственное место, где он
// собран целиком. Метод, добавленный в мир и забытый здесь, невидим читателю.
const arch = read('07-архитектура-клиента.md')
const facade = ['surfaceAt', 'deadlyAt', 'suggestView', 'gravityAt', 'pathFrom', 'peers', 'shared']
const lost = facade.filter((m) => !arch.includes(m))
check('описанный фасад включает добавленные методы', !lost.length,
  lost.length ? `нет упоминаний: ${lost.join(', ')}` : `${facade.length} проверено`)
