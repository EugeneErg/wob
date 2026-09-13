// Прогнать ВСЕ уровни залитой истории настоящим движком в настоящем браузере.
//
// Это то, что заменило `--check` у старого конвертера. Решение автора: заливаем
// на бэк выпуском, потом прогоняем на фронте. Пока проверка жила в конвертере,
// конвертер тянул `World` и реестр сущностей, то есть зависел от клиента, —
// а конвертер теперь на PHP и не должен знать про сущности вовсе.
//
// Рядом стоит browser-levels.mjs, и он про другое: там человек проходит путь
// руками — щёлкает, тащит, открывает один уровень и смотрит, живой ли он. Тут
// не про путь, а про охват: пятьдесят восемь уровней, каждый три секунды.
// Пройти их руками нельзя, а знать про каждый надо.
//
// ПОЧЕМУ НЕ node
//
// Потому что тогда это снова был бы `--check`: тот же движок, тот же процесс,
// те же данные из файла. Здесь данные едут через сервер, разворачиваются
// ассетами, картинки приезжают ссылками — то есть проверяется путь, которым
// уровень доходит до игрока, а не только то, что конвертер собрал.
//
// Модули берутся у vite прямо из исходников (`import('/src/core/world.js')`),
// поэтому отдельной страницы для этого заводить не нужно.
//
// Запускать при поднятых бэке (:8000) и фронте (:5173).

import puppeteer from 'puppeteer-core'

const APP = process.env.APP_URL || 'http://localhost:5173'
const EMAIL = process.env.WOB_EMAIL || 'author@wob.local'
const SECONDS = Number(process.env.SECONDS || 3)

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/tmp/chromium',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
})
const page = await browser.newPage()

const noise = []
page.on('pageerror', (e) => noise.push('исключение: ' + String(e).slice(0, 160)))
page.on('console', (m) => { if (m.type() === 'error') noise.push('консоль: ' + m.text().slice(0, 160)) })

await page.goto(APP, { waitUntil: 'domcontentloaded' })

const report = await page.evaluate(async ({ email, seconds }) => {
  const json = async (url, init) => {
    const res = await fetch(url, { credentials: 'same-origin', ...init })
    if (!res.ok) throw new Error(`${url} → ${res.status}`)
    return res.json()
  }

  await json('/api/auth/dev', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  })

  const shelf = await json('/api/library')
  const story = shelf.stories[0]
  if (!story) return { fatal: 'в библиотеке нет ни одной истории' }

  const bundle = await json(`/api/stories/${story.id}/export`)

  await import('/src/entities/index.js')
  const { World } = await import('/src/core/world.js')
  const { resolveAssets } = await import('/src/core/assets.js')

  const out = {
    story: story.title,
    levels: bundle.levels.length,
    assets: bundle.assets.length,
    alive: 0,
    withStruct: 0,
    held: 0,
    broke: [],
    weak: [],
    lostAtOnce: 0,
    lostLevels: [],
    sleepers: 0,
    strayed: [],
    unresolved: [],
    slow: [],
    failed: [],
    pictures: 0,
    blankSrc: 0,
  }

  for (const raw of bundle.levels) {
    // Ассет разворачивается там, где уровень берут, — мир про ссылки не знает.
    const { entities, missing } = resolveAssets(raw.entities, bundle.assets)

    if (missing?.length) out.unresolved.push(`${raw.name}: ${missing.slice(0, 3).join(', ')}`)

    // Картинки должны ехать ссылками на медиа. Путь из чужой папки означает,
    // что заливка не прошла, и на экране будет пусто — но не ошибка.
    const walk = (v) => {
      if (Array.isArray(v)) { v.forEach(walk); return }
      if (v && typeof v === 'object') { Object.values(v).forEach(walk); return }
      if (typeof v !== 'string') return
      if (/\.(png|jpg|jpeg|webp|gif|ogg|mp3|wav)$/i.test(v)) { out.pictures++; if (!v.startsWith('/api/media/')) out.blankSrc++ }
    }
    walk(entities)

    const level = { ...raw, entities }
    // Считаем РАЗЛИЧНЫЕ пары, а не перечисленные имена.
    //
    // Связь между двумя шарами одна, а назвать её можно дважды: в `RoadBlocks`
    // пара `b113`–`b115` перечислена у каждого из них по два раза, и счёт по
    // именам обещал двенадцать связей там, где их и в исходнике одиннадцать.
    // Уровень числился недособранным, хотя собирался целиком.
    const pairs = new Set()

    for (const e of entities) {
      if (e.type !== 'game-ball') continue

      for (const other of e.data?.links || []) {
        pairs.add([e.id, other].sort().join('\u0000'))
      }
    }

    const want = pairs.size

    const t0 = performance.now()

    try {
      const w = new World(structuredClone(level))

      // Шар, погибший на первом же тике, не проиграл — его поставили туда, где
      // его убивает. Обычно это перенесённая мимо геометрия, и такое обязано
      // быть на виду, а не растворяться в общем числе потерь за прогон.
      let atOnce = 0
      w.on('ball:lost', () => { atOnce++ })
      w.step(1 / 60)
      if (atOnce) { out.lostAtOnce += atOnce; out.lostLevels.push(`${raw.name} (${atOnce})`) }

      // Судьба ИМЕННО ТЕХ связей, с которыми уровень начался.
      //
      // Считать их итоговое число нельзя: к постройке сходятся свободные шары,
      // лезут на неё и достраивают взамен утраченного. Счётчик видит прежнее
      // число и молчит, а половины исходной постройки уже нет. Так и вышло с
      // `RedCarpet`: без единого гостя он терял десять связей из двадцати, а в
      // полном прогоне числился устоявшим.
      const born = new Set(w.physics.links)
      const built = born.size

      // Спящие обязаны спать там, где их поставили. Смотрим за теми, кому это
      // велено: уехавший, не проснувшись, — это не игра, а потеря.
      //
      // Мера нужна на весь набор, а не на один уровень: гроздь спящих балунов
      // уплывает к потолку медленно и поодиночке, и в отдельном уровне это
      // выглядит мелочью. Когда я это мерил, из 142 спящих такого рода
      // уезжали 113, а самый резвый уплывал на тысячу пикселей.
      const held = new Map()

      for (const i of w.instances) {
        if (i.rt?.asleep && i.data?.sleepHold === 'place') held.set(i.id, { x: i.rt.p.x, y: i.rt.p.y })
      }

      for (let i = 0; i < 60 * seconds; i++) w.step(1 / 60)

      let strayed = 0

      for (const i of w.instances) {
        const was = held.get(i.id)
        if (!was || !i.rt?.asleep) continue
        if (Math.hypot(i.rt.p.x - was.x, i.rt.p.y - was.y) > 8) strayed++
      }

      out.sleepers += held.size
      if (strayed) out.strayed.push(`${raw.name} (${strayed} из ${held.size})`)

      const finite = w.instances.every((i) => {
        const pts = i.rt?.verts || (i.rt?.p ? [i.rt.p] : [])
        return pts.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y))
      })
      if (finite) out.alive++

      if (want) {
        let alive = 0
        for (const l of born) if (!l.removed) alive++

        out.withStruct++
        if (built < want) out.broke.push(`${raw.name} (собрано ${built} из ${want})`)
        else if (alive >= want * 0.8) out.held++
        else out.weak.push(`${raw.name} (осталось ${alive} из ${built})`)
      }
    } catch (e) {
      out.failed.push(`${raw.name}: ${String(e.message).slice(0, 90)}`)
    }

    const spent = performance.now() - t0
    if (spent > seconds * 1000) out.slow.push(`${raw.name} (${(spent / 1000).toFixed(1)} с на ${seconds} с игры)`)
  }

  return out
}, { email: EMAIL, seconds: SECONDS })

await browser.close()

if (report.fatal) {
  console.log(report.fatal)
  process.exit(1)
}

const list = (xs, n = 6) => (xs.length ? '\n    ' + xs.slice(0, n).join('\n    ') + (xs.length > n ? `\n    … ещё ${xs.length - n}` : '') : '')

console.log(`история: ${report.story}`)
console.log(`уровней: ${report.levels}, ассетов в выгрузке: ${report.assets}`)
console.log(`живыми досчитали: ${report.alive} из ${report.levels}`)
console.log(`с готовой постройкой: ${report.withStruct} | устояла: ${report.held}`)
console.log(`осыпалась за прогон: ${report.weak.length}${list(report.weak)}`)
console.log(`собралась не полностью: ${report.broke.length}${list(report.broke)}`)
console.log(`шаров погибло на первом тике: ${report.lostAtOnce}${list(report.lostLevels)}`)
console.log(`спящих на месте: ${report.sleepers} | уехало не проснувшись: ${report.strayed.length}${list(report.strayed)}`)
console.log(`ссылок на файлы: ${report.pictures} | мимо медиа: ${report.blankSrc}`)
console.log(`не разрешились ассеты: ${report.unresolved.length}${list(report.unresolved)}`)
console.log(`упали при сборке: ${report.failed.length}${list(report.failed)}`)
console.log(`считаются дольше, чем длятся: ${report.slow.length}${list(report.slow)}`)
console.log(`шум в консоли: ${noise.length}${list([...new Set(noise)])}`)

const bad = report.failed.length || report.unresolved.length || report.blankSrc
  || report.alive < report.levels
process.exit(bad ? 1 : 0)
