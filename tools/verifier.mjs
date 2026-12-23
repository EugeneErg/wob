// Проверка прогонов: пересчёт записи тем же решателем, что и в игре.
//
// Зачем отдельная служба на Node, когда бэкенд на PHP. Прогон — это лог ввода,
// а не число: чтобы узнать время, его надо проиграть. Проиграть его может
// только тот же самый код физики — расхождение в одной частице даёт другой
// исход, — а этот код здесь, в src/core. Переписать решатель на PHP значило бы
// завести вторую физику, которая обязана совпадать с первой до последнего бита
// и не совпадёт: любая правка в игре тихо разъедет проверку с реальностью.
//
// Поэтому проверка живёт рядом с игрой и разговаривает с бэкендом по HTTP.
// В терминах архитектуры бэка это один порт с одним адаптером: PHP решает,
// хранит и ранжирует, а знать, что где-то есть второй язык, ему незачем.

import { createServer } from 'node:http'
import { engineFor, knownVersions, currentVersion } from './engines.mjs'
import { EVENTS } from '../src/core/globals.js'
import { resolveLevel } from '../src/core/assets.js'
import { CATEGORY } from '../src/core/replays.js'
import { categoryOf, openChapters, openNodes, storyCategoryOf } from '../src/core/chain.js'

const PORT = Number(process.env.VERIFIER_PORT || 8090)

// Дальше этого прогон считается неправдоподобным и не проверяется.
//
// Не про читерство, а про ресурсы: запись можно подделать так, чтобы она
// считалась вечно, и служба, которая честно возьмётся за такую работу,
// перестанет успевать за настоящими.
const MAX_TICKS = 60 * 60 * 60   // час игры

// Сколько ждём после последнего действия, если цель ещё не достигнута: шары
// могут ехать к трубе сами. Дальше заявленного времени ждать незачем.
const TAIL = 60 * 3

// Причины, по которым отказ — не отказ прогону: ответить не смогли мы.
const undecided = (reason, more = {}) => ({ ok: false, undecided: true, reason, ...more })
const refused = (reason, more = {}) => ({ ok: false, reason, ...more })

/**
 * Проиграть один заход на уровень.
 *
 * Уровень заканчивает игрок, а не мир: набрал нужное — появилась кнопка, и
 * попытка длится, пока её не нажали. Нажатие в записи ввода не лежит, это и есть
 * заявленное время. Поэтому сверяется не равенство, а то, что к этому тику цель
 * уже была достигнута и что игрок ничего не делал после него.
 *
 * Дойти ли до цели, решает пересчёт, и только он: заявленное число не
 * подсказывает, когда остановиться раньше.
 */
function playVisit(engine, level, { seed, input = [], ticks, checks = [] }, assets) {
  const { Run, REPLAY } = engine
  const { level: whole, missing } = resolveLevel(level, assets)

  if (missing.length) return undecided('missing-assets', { missing: missing.map((m) => m.asset) })

  const lastInput = input.length ? input[input.length - 4] : -1

  if (lastInput >= MAX_TICKS) return refused('implausible-length')

  const run = new Run(whole, { mode: REPLAY, seed, input, checks })

  if (run.world.missing.length) return undecided('unknown-entity', { missing: [...run.world.missing] })

  let got = 0
  let reached = false
  run.world.on(EVENTS.progress, (e) => {
    got += e?.delta ?? 1
    // Однажды достигнутая цель не отбирается: в игре кнопка тоже остаётся.
    if (got >= whole.goal) reached = true
  })
  // Цель «ноль» выполнена с начала.
  if (!(whole.goal > 0)) reached = true

  const limit = Math.min(MAX_TICKS, Math.max(ticks, lastInput + 1 + TAIL))
  const step = run.clock.dt

  while (!reached && run.clock.tick < limit) {
    run.frame(step)
    // Повтор сам останавливается через три секунды после последнего действия —
    // зрителю дальше смотреть не на что. Но игрок мог ждать шаров и дольше.
    run.stopped = false
  }

  const seen = { ticks: run.clock.tick, claimed: ticks, finished: reached, diverged: run.diverged }

  if (!reached) {
    // Отметки разошлись — значит, у игрока мир шёл иначе, чем здесь. Это повод
    // разбираться с браузером, а не с игроком, и назвать это надо отдельно.
    return refused(run.diverged === null ? 'not-finished' : 'diverged', seen)
  }

  if (run.clock.tick > ticks) return refused('wrong-time', seen)
  if (lastInput >= ticks) return refused('input-after-finish', seen)

  return { ok: true, reason: null, ...seen }
}

/**
 * Проверить попытку главы или истории.
 *
 * Мало убедиться, что каждый заход честный: подделать можно и маршрут — сыграть
 * только последний уровень и назвать это главой. Поэтому по дороге проверяется,
 * что точка была открыта, а в конце — что пройденного хватает на категорию.
 * Правила те же, по которым играет клиент: core/chain.js.
 *
 * Брошенный заход проверить нельзя: у него нет исхода, с которым сверять. Время
 * его учитывается как заявлено. Умолчать о неудачном заходе запись позволяет, и
 * отсюда этого не видно.
 */
function playChain(engine, { scope, target, category, ticks, segments, story, levels, assets }) {
  const chapters = story?.chapters || []

  if (!Array.isArray(segments) || !segments.length) return refused('no-segments')

  const total = segments.reduce((sum, g) => sum + g.ticks, 0)

  if (total !== ticks) return refused('wrong-time', { ticks: total, claimed: ticks })

  const whole = { chapters: chapters.map((c) => c.id), start: story.start }
  const done = new Map(chapters.map((c) => [c.id, new Set()]))

  for (const [i, g] of segments.entries()) {
    const chapter = chapters.find((c) => c.nodes.some((n) => n.id === g.nodeId))
    const node = chapter?.nodes.find((n) => n.id === g.nodeId)
    const level = levels.find((l) => l.id === g.levelId)

    if (!node || !level || node.levelId !== g.levelId) return refused('unknown-node', { segment: i })
    if (scope === 'chapter' && chapter.id !== target) return refused('wrong-chapter', { segment: i })
    if (scope === 'story' && !openChapters(whole, chapters, done).includes(chapter.id)) {
      return refused('locked-chapter', { segment: i })
    }
    if (!openNodes(chapter, done.get(chapter.id)).includes(node.id)) {
      return refused('locked-level', { segment: i })
    }
    if (!g.finished) continue

    const visit = playVisit(engine, level, g, assets)

    if (!visit.ok) return { ...visit, segment: i }

    done.get(chapter.id).add(node.id)
  }

  const reached = scope === 'story'
    ? storyCategoryOf(whole, chapters, done)
    : categoryOf(chapters.find((c) => c.id === target), done.get(target))

  if (!reached) return refused('not-finished', { ticks, claimed: ticks })
  if (category === 'hundred' && reached !== CATEGORY.FULL) return refused('wrong-category')

  return { ok: true, reason: null, finished: true, ticks, claimed: ticks }
}

/**
 * Проиграть запись и сказать, что получилось на самом деле.
 *
 * Без scope — один уровень, как было до появления глав.
 */
async function verify(claim) {
  const { ticks, rulesVersion, scope = 'level' } = claim

  if (!Number.isInteger(ticks) || ticks < 1 || ticks > MAX_TICKS) return refused('implausible-length')

  // Прогон проигрывается на той физике, на которой игрался, а не на нынешней.
  // Иначе правка решателя объявляла бы подделками все накопленные рекорды —
  // хотя виноваты в их «неправильности» мы, а не те, кто их ставил.
  const engine = await engineFor(rulesVersion)

  if (!engine) {
    return undecided('engine-unavailable', { requested: Number(rulesVersion), known: knownVersions() })
  }

  return scope === 'level'
    ? playVisit(engine, claim.level, claim, claim.assets || [])
    : playChain(engine, claim)
}

const server = createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/verify') {
    res.writeHead(404).end('{"error":"POST /verify"}')

    return
  }

  // Кириллица в названиях не должна рваться на границе куска.
  req.setEncoding('utf8')
  let body = ''
  req.on('data', (chunk) => {
    body += chunk

    // Записи бывают большими, но не безразмерными. История целиком — это десятки
    // заходов вместе со своими уровнями, поэтому запас щедрый.
    if (body.length > 64_000_000) req.destroy()
  })

  req.on('end', async () => {
    res.setHeader('Content-Type', 'application/json')

    try {
      const result = await verify(JSON.parse(body))
      res.writeHead(200).end(JSON.stringify(result))
    } catch (e) {
      // Упавшая проверка — это не «прогон плохой», это «проверить не вышло».
      // Разница важна: во втором случае запись нельзя ни зачесть, ни отвергнуть.
      res.writeHead(500).end(JSON.stringify({ error: e.message }))
    }
  })
})

// Слушать начинаем только при прямом запуске.
//
// Иначе импорт verify() ради проверки поднимал бы порт как побочный эффект —
// и тест, которому нужна одна функция, оставлял бы за собой висящий сервер.
if (process.argv[1] && process.argv[1].endsWith('verifier.mjs')) {
  server.listen(PORT, () => {
    console.log(`verifier listening on ${PORT}, engines: ${knownVersions().join(', ')} (current ${currentVersion})`)
  })
}

export { verify }
