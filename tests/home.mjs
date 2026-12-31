// Главная — уровень, и он обязан проходиться: это первое, что делает гость.

import { readFileSync } from 'node:fs'
import '../src/entities/index.js'
import { Run, PLAY } from '../src/core/run.js'
import { EVENTS } from '../src/core/globals.js'
import { pickLanguage, wordsFor } from '../src/core/words.js'
import { check, equal } from './assert.mjs'

const home = JSON.parse(readFileSync(new URL('../src/levels/home.json', import.meta.url), 'utf8'))
const ball = (r, id) => r.world.instances.find((i) => i.id === id)?.rt.p

function start() {
  const run = new Run(home, { mode: PLAY })
  const seen = { count: 0 }
  run.world.on(EVENTS.progress, () => { seen.count++ })
  return { run, seen, wait: (s) => { for (let i = 0; i < s * 60; i++) run.frame(1 / 60) } }
}

console.log('=== стоит сама ===')
{
  const { run, seen, wait } = start()
  wait(60)
  const top = ball(run, 'n6')
  check('за минуту башня не упала', top.y < 900, `вершина ${Math.round(top.x)}, ${Math.round(top.y)}`)
  equal('и сама собой не проходится', seen.count, 0)
}

console.log('\n=== проходится рукой ===')
for (const [after, x, y] of [[1, 620, 760], [4, 668, 800], [15, 600, 730]]) {
  const { run, seen, wait } = start()
  wait(after)
  const p = ball(run, 'f1')
  const from = { x: p.x, y: p.y }
  run.down(from)
  for (let k = 1; k <= 30; k++) { run.move({ x: from.x + (x - from.x) * k / 30, y: from.y + (y - from.y) * k / 30 }); run.frame(1 / 60) }
  wait(0.3)
  run.up({ x, y })
  wait(8)
  check(`красный шар поставлен у трубы в ${x}, ${y} — шары побежали`, seen.count > 0, `${seen.count}`)
}

console.log('\n=== язык ===')
equal('русский телефон', pickLanguage('ru-RU'), 'ru')
equal('немецкий — по-английски', pickLanguage('de-DE'), 'en')
equal('язык неизвестен', pickLanguage(undefined), 'en')
// До последнего слова: забытый перевод на экране — это «undefined» или падение.
// Достижения не в счёт: по-английски их называет сервер.
const paths = (o, at = '') => Object.entries(o).filter(([k]) => k !== 'names').flatMap(([k, v]) =>
  (v && typeof v === 'object' ? paths(v, `${at}${k}.`) : [`${at}${k}:${typeof v}`]))
equal('слова есть на обоих', paths(wordsFor('ru')).join('\n') === paths(wordsFor('en')).join('\n'), true)
const { finished } = wordsFor('ru').slots
equal('счёт по-русски', [1, 2, 5, 11, 21, 112].map(finished).join(', '),
  '1 уровень пройден, 2 уровня пройдено, 5 уровней пройдено, 11 уровней пройдено, 21 уровень пройден, 112 уровней пройдено')
