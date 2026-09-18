// Посмотреть на доску истории двумя парами глаз: игрока и автора.
//
// Числа про доску врут особенно охотно: значки лежат, места посчитаны, точки
// разложены — и всё это можно сложить так, что остров окажется за краем экрана
// или кнопка перестанет нажиматься. Единственная проверка, которая это ловит, —
// снимок экрана.
//
// Обе стороны нужны, и по разным причинам. У игрока проверяется, что видно и во
// что можно ткнуть. У автора — правило истории: всё, что кладёт импортёр, автор
// может задать руками; значок главы и задник истории он должен и видеть на
// доске, и уметь выбрать.
//
// Запускать при поднятых бэке (:8000) и фронте (:5173).

import puppeteer from 'puppeteer-core'

const APP = process.env.APP_URL || 'http://localhost:5173'
const WHO = process.env.WOB_PLAYER || 'player@wob.local'
const INTO = process.env.INTO || '/tmp/claude-0/shots'

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/tmp/chromium',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })

const noise = []
page.on('pageerror', (e) => noise.push('исключение: ' + String(e).slice(0, 200)))
page.on('console', (m) => { if (m.type() === 'error') noise.push('консоль: ' + m.text().slice(0, 200)) })

await page.goto(APP, { waitUntil: 'networkidle0' })

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

/*
  Входим дверью приложения, а не запросом мимо него.

  Кука, поставленная голым `fetch`, открывает все ручки сервера — и этого хватало,
  пока проверялась игра. Редактору мало: он смотрит на `session.status`, а его
  ставит сам вход. Запрос мимо двери оставлял автора гостем на его же экране, и
  экран честно предлагал войти.

  Модуль берётся у Vite по тому же адресу, что и у приложения, — значит это тот
  же самый модуль, а не вторая его копия.
*/
const enter = async (email) => {
  await page.evaluate(async (who) => {
    const session = await import('/src/core/session.js')

    await session.signInAsDeveloper(who)
  }, email)

  await wait(600)
}

await enter(WHO)

/** Нажать на первую кнопку, чья подпись подходит. */
async function press(text) {
  const hit = await page.evaluateHandle((want) => {
    const all = [...document.querySelectorAll('button, .card, .cover')]

    return all.find((b) => (b.textContent || '').toLowerCase().includes(want.toLowerCase())) || null
  }, text)

  const el = hit.asElement()

  if (!el) return false

  await el.click()
  await wait(700)

  return true
}

const shot = async (name) => {
  await page.screenshot({ path: `${INTO}/${name}.png` })
  console.log(`снимок: ${INTO}/${name}.png`)
}

await wait(1200)

// Главное меню: играть.
if (!await press('Play')) console.log('ВНИМАНИЕ: кнопки Play в меню нет')

await wait(1200)
await shot('1-истории')

// Открыть историю: карточка обложки ведёт в игру.
const opened = await page.evaluate(() => {
  const card = document.querySelector('.cover')

  if (!card) return false

  card.click()

  return true
})

if (!opened) console.log('ВНИМАНИЕ: карточки истории на экране нет')

await wait(1500)
await shot('2-главы')

const board = await page.evaluate(() => {
  const svg = document.querySelector('.board')

  if (!svg) return null

  return {
    viewBox: svg.getAttribute('viewBox'),
    задник: document.querySelectorAll('.board image.back').length,
    главы: document.querySelectorAll('.board .spot').length,
    контуры: document.querySelectorAll('.board path.grab').length,
    прямоугольники: document.querySelectorAll('.board rect.grab').length,
    чёрные: document.querySelectorAll('.board .spot.shut').length,
  }
})

console.log('доска:', JSON.stringify(board, null, 0))

// Проверить, что кнопки не спорят: попасть в каждую по её собственной фигуре.
const grabs = await page.evaluate(() => {
  const out = []

  for (const g of document.querySelectorAll('.board .grab')) {
    const r = g.getBoundingClientRect()
    const x = Math.round(r.x + r.width / 2)
    const y = Math.round(r.y + r.height / 2)
    const top = document.elementFromPoint(x, y)
    out.push({
      x, y,
      своя: top === g,
      кто: top ? `${top.tagName.toLowerCase()}.${top.getAttribute('class') || ''}` : 'никто',
    })
  }

  return out
})

console.log('нажатия по серединам фигур:')
for (const g of grabs) console.log(`  (${g.x}, ${g.y}) своя: ${g.своя ? 'да' : 'нет — ' + g.кто}`)

// Внутрь главы: по открытой, а закрытые молчат.
const entered = await page.evaluate(() => {
  const spot = document.querySelector('.board .spot:not(.shut) .grab')

  if (!spot) return false

  spot.dispatchEvent(new PointerEvent('click', { bubbles: true }))

  return true
})

if (!entered) console.log('ВНИМАНИЕ: ни одной открытой главы на доске')

await wait(1500)
await shot('3-карта-главы')

const map = await page.evaluate(() => {
  const el = document.querySelector('.map')

  if (!el) return null

  const r = el.getBoundingClientRect()
  const dots = [...document.querySelectorAll('.map .node, .map .dot, .map .point')]

  return {
    рамка: `${Math.round(r.width)}x${Math.round(r.height)}`,
    фон: getComputedStyle(el).backgroundImage.slice(0, 60),
    точек: dots.length,
    заКраем: dots.filter((d) => {
      const b = d.getBoundingClientRect()

      return b.left < r.left - 2 || b.right > r.right + 2 || b.top < r.top - 2 || b.bottom > r.bottom + 2
    }).length,
  }
})

console.log('карта главы:', JSON.stringify(map))

// Навести на точку: название показывается у той, на которую показывают.
const aimed = await page.evaluate(() => {
  const dots = [...document.querySelectorAll('.map .node')]
  const one = dots[Math.floor(dots.length / 2)]

  if (!one) return null

  const r = one.getBoundingClientRect()

  return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }
})

if (aimed) {
  await page.mouse.move(aimed.x, aimed.y)
  await wait(400)
  const caps = await page.evaluate(() => [...document.querySelectorAll('.map .cap')].map((c) => c.textContent.trim()))
  console.log(`подписей видно: ${caps.length}${caps.length ? ' — ' + caps.join(' | ') : ''}`)
  await shot('4-наведение')
}

// --- та же доска глазами автора ---------------------------------------------
// Правило истории: всё, что кладёт импортёр, автор может задать руками. Сторожит
// его `tests/screens.mjs`, но видно ли это на доске — вопрос к глазам.
console.log('\n--- редактор ---')

await enter(process.env.WOB_EMAIL || 'author@wob.local')
await page.goto(APP, { waitUntil: 'networkidle0' })
await wait(1200)

if (!await press('Create')) console.log('ВНИМАНИЕ: кнопки Create в меню нет')

await wait(1200)

const onBoard = await page.evaluate(() => {
  const card = document.querySelector('.cover')

  if (!card) return false

  card.click()

  return true
})

if (!onBoard) console.log('ВНИМАНИЕ: истории у автора не видно')

await wait(1800)
await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Fit')?.click())
await wait(600)
await shot('5-доска-автора')

/*
  Какую историю правит автор — спрашиваем сервер.

  Не у модуля библиотеки: `import()` из проверки даёт Vite свой экземпляр
  модуля, а не тот, в котором лежат данные приложения, и полка оттуда приходит
  пустой. Не из localStorage: истории автора помечены серверными, а такие в
  браузер намеренно не пишутся.
*/
const STORY = await page.evaluate(async () => {
  const r = await fetch('/api/library', { credentials: 'same-origin' })
  const body = await r.json()

  return body.stories?.[0]?.id || null
})

console.log('история автора:', STORY)

const editor = await page.evaluate(() => ({
  главы: document.querySelectorAll('.area').length,
  сознач: document.querySelectorAll('.area.marked').length,
  значков: document.querySelectorAll('.area-icon').length,
  задник: document.querySelectorAll('.backdrop img').length,
  кнопказадника: [...document.querySelectorAll('button')].some((b) => /Задник|Сменить задник/.test(b.textContent)),
}))

console.log('редактор:', JSON.stringify(editor))

// Форма главы обязана предлагать значок: иначе положить его может только
// импортёр, а автор — нет.
// Настоящим указателем, а не выдуманным событием: доска берёт область через
// setPointerCapture, и у выдуманного события нет указателя, который можно взять
// — сыпалось исключение, и в отчёте о шуме страницы оно было моим же.
const где = await page.evaluate(() => {
  const area = document.querySelector('.area')

  if (!area) return null

  const r = area.getBoundingClientRect()

  return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + 8) }
})

if (где) {
  await page.mouse.click(где.x, где.y)
  await wait(500)
  await page.evaluate(() => [...document.querySelectorAll('button')]
    .find((b) => b.textContent.includes('Название и фон'))?.click())
  await wait(600)
  const поля = await page.evaluate(() =>
    [...document.querySelectorAll('.field')].map((f) => f.textContent.replace(/\s+/g, ' ').trim().slice(0, 40)))
  console.log('поля формы главы:', JSON.stringify(поля, null, 0))
  await shot('6-форма-главы')
}

// --- правка доски доезжает до сервера ----------------------------------------
// Ручки проверены тестами сервера, но между ними и доской лежит очередь писем, и
// сломаться она может молча: автор двигает планету, на экране она едет, а на
// сервере остаётся где была. Узнать об этом можно только спросив сервер.
// Форма главы осталась открытой с прошлой проверки и накрывает доску: тащить
// под ней нечего.
await page.evaluate(() => [...document.querySelectorAll('button')]
  .find((b) => b.textContent.trim() === 'Cancel')?.click())
await wait(500)

const было = await page.evaluate(async (id) => {
  const r = await fetch(`/api/stories/${id}`, { credentials: 'same-origin' })
  const body = await r.json()

  return body.backdrop?.x ?? null
}, STORY)

// Место на заднике, где сверху никого нет: в середине лежит планета с
// островами, и нажатие там досталось бы главе, а не заднику.
const тащим = await page.evaluate(() => {
  const el = document.querySelector('.backdrop')

  if (!el) return null

  const r = el.getBoundingClientRect()

  for (let доля = 0.08; доля < 0.5; доля += 0.04) {
    const x = Math.round(r.x + r.width * доля)
    const y = Math.round(r.y + r.height * доля)

    if (document.elementFromPoint(x, y)?.closest('.backdrop')) return { x, y }
  }

  return null
})

if (тащим) {
  await page.mouse.move(тащим.x, тащим.y)
  await page.mouse.down()
  await page.mouse.move(тащим.x + 120, тащим.y + 60, { steps: 6 })
  await page.mouse.up()
  await wait(1500)

  const стало = await page.evaluate(async (id) => {
    const r = await fetch(`/api/stories/${id}`, { credentials: 'same-origin' })
    const body = await r.json()

    return body.backdrop?.x ?? null
  }, STORY)

  console.log(`задник на сервере: было ${было}, стало ${стало}`)
  if (было === стало) console.log('ВНИМАНИЕ: правка задника до сервера не доехала')

  // Кладём обратно: проверка не должна двигать чужую историю. Иначе каждый
  // прогон уводит планету на полсотни единиц, и через десяток прогонов острова
  // висят в пустоте — а виновата вроде бы игра.
  const назад = await page.evaluate(async (id, x) => {
    const csrf = await fetch('/sanctum/csrf-cookie', { credentials: 'same-origin' })
    const now = await (await fetch(`/api/stories/${id}`, { credentials: 'same-origin' })).json()
    const token = decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] || '')
    const r = await fetch(`/api/stories/${id}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': token },
      body: JSON.stringify({ backdrop: { ...now.backdrop, x } }),
    })

    void csrf

    return r.status
  }, STORY, было)

  if (назад !== 200) console.log(`ВНИМАНИЕ: вернуть задник на место не вышло (${назад})`)
} else {
  console.log('ВНИМАНИЕ: задника на доске нет — двигать нечего')
}

if (noise.length) {
  console.log('\nшум страницы:')
  for (const n of noise.slice(0, 15)) console.log('  ' + n)
}

await browser.close()
