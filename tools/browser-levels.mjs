// Пройтись по импортированному уровню настоящим браузером.
//
// Рядом с browser-play.mjs, который ходит по витрине и форкам: этот — про то,
// доезжает ли уровень до экрана и можно ли в нём что-то делать. Отчёт импорта
// доказывает, что уровень не падает и постройка держится; играбельность он не
// доказывает вовсе, и посмотреть на это можно только глазами.
//
// Запускать при поднятых бэке (:8000) и фронте (:5173).

import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const APP = process.env.APP_URL || 'http://localhost:5173'
const OUT = process.env.SHOT_DIR || '/tmp/level'
fs.mkdirSync(OUT, { recursive: true })

const problems = []
const wait = (ms = 900) => new Promise((r) => setTimeout(r, ms))
const say = (s) => console.log('  ' + s)

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/tmp/chromium',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1400, height: 900 })
page.on('console', (m) => { if (m.type() === 'error') problems.push('консоль: ' + m.text().slice(0, 180)) })
page.on('pageerror', (e) => problems.push('исключение: ' + String(e).slice(0, 180)))
page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${new URL(r.url()).pathname}`) })

const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` })
const labels = () => page.evaluate(
  () => [...document.querySelectorAll('button')].map((b) => b.textContent.trim()).filter(Boolean),
)
const clickText = async (t) => {
  const ok = await page.evaluate((txt) => {
    const b = [...document.querySelectorAll('button')].find((e) => e.textContent.trim().includes(txt))
    if (!b) return false
    b.click()
    return true
  }, t)
  await wait()
  return ok
}

await page.goto(APP, { waitUntil: 'networkidle2' })
await wait(1200)
await shot('1-меню')

say('вход: ' + (await clickText('Войти как разработчик') ? 'да' : 'кнопки нет'))
await wait(1200)
// Импортированная история — черновик в личной библиотеке, а витрина Play
// показывает выпущенное. Идём через Create.
say('create: ' + (await clickText('Create') ? 'да' : 'кнопки нет'))
await wait(1500)
await shot('2-витрина')
say('на витрине: ' + (await labels()).slice(0, 8).join(' | '))

// Открываем импортированную историю. Кнопка на карточке одна, искать её среди
// вложенных элементов незачем.
const story = await clickText('Open') ? 'открыта' : 'кнопки Open нет'
await wait(2200)
await shot('3-карта-главы')
say('история: ' + (story || 'не найдена'))
say('на карте: ' + (await labels()).slice(0, 8).join(' | '))

// Внутрь главы — двойным щелчком по её точке на карте истории.
//
// Раньше здесь щёлкали по `.area`, и прогон молча оставался на карте истории:
// дальше он считал фигуры на ней и рапортовал, что уровень «пустой». Пустым был
// не уровень, а экран, до которого прогон не дошёл.
await page.evaluate(() => {
  const n = document.querySelector('.pt')
  if (n) n.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
})
await wait(2200)
await shot('4-карта-главы')
say('в главе: ' + (await labels()).slice(0, 8).join(' | '))

// Уровень открывается двойным щелчком по узлу карты.
//
// Здесь два места, на которых этот прогон молча стоял и рапортовал «пусто».
//
// Узел на карте ГЛАВЫ — это `.node`, а `.pt` бывает только на карте истории.
// Селектор был от соседнего экрана и просто ничего не находил.
//
// И щелчок должен быть настоящим. `click({ clickCount: 2 })` одним вызовом не
// порождает dblclick, а обработчик слушает именно его; синтетическое событие
// на элементе работает, но лучше сперва щёлкнуть мышью — так проверяется то,
// что делает человек, а не то, что умеет DOM.
const node = await page.evaluate(() => {
  const n = document.querySelector('.node')
  if (!n) return null
  const r = n.getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, cap: (n.textContent || '').trim().slice(0, 40) }
})
if (node) {
  // Сперва настоящий щелчок мышью — так проверяется то, что делает человек.
  // Синтетическое событие следом: `click({ clickCount: 2 })` одним вызовом не
  // порождает dblclick, а обработчик слушает именно его.
  await page.mouse.click(node.x, node.y); await wait(80)
  await page.mouse.click(node.x, node.y); await wait(300)
  await page.evaluate(() => {
    const n = document.querySelector('.node')
    if (n) n.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
  })
  await wait(2500)
}
say('уровень: ' + (node?.cap || 'узел не найден'))
await shot('5-редактор')

// В редакторе камера стоит там, где её оставили, и шары бывают за кадром.
// Запускаем игру: она ставит камеру по уровню.
if (await clickText('Test')) say('запущен')
await wait(3500)
await shot('6-игра')

// Картинки шаров: они приходят из ассета, а не из уровня, и это единственное
// место, где видно, доехал ли ассет шара до экрана целиком.
say('картинок шаров: ' + await page.evaluate(() =>
  [...document.querySelectorAll('image')].filter((i) => (i.getAttribute('href') || '').includes('/api/media/')).length))

// Что доехало до экрана. Считаем по тегам: так видно, есть ли картинки,
// многоугольники рельефа и шары, а не только «что-то нарисовалось».
const scene = await page.evaluate(() => {
  const svg = [...document.querySelectorAll('svg')].sort((a, b) => b.childElementCount - a.childElementCount)[0]
  if (!svg) return null
  const by = {}
  for (const el of svg.querySelectorAll('*')) by[el.tagName] = (by[el.tagName] || 0) + 1
  return { viewBox: svg.getAttribute('viewBox'), by }
})
say('на сцене: ' + JSON.stringify(scene))
say('кнопки уровня: ' + (await labels()).slice(0, 8).join(' | '))

// Тащим шар: берём то, что под курсором в середине, и ведём вбок и вверх.
await page.mouse.move(700, 560)
await page.mouse.down()
for (let i = 0; i < 14; i++) { await page.mouse.move(700 + i * 10, 560 - i * 9); await wait(25) }
await page.mouse.up()
await wait(1500)
await shot('6-после-перетаскивания')

await browser.close()
console.log('\nснимки: ' + OUT)
console.log('проблемы: ' + (problems.length ? '\n  ' + [...new Set(problems)].slice(0, 12).join('\n  ') : 'нет'))
