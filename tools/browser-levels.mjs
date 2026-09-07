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

// Внутрь главы — двойным щелчком по её области, как написано в подсказке внизу.
const area = await page.$('.area')
if (area) { await area.click({ clickCount: 2 }); await wait(1800) }
await shot('4-карта-главы')
say('в главе: ' + (await labels()).slice(0, 8).join(' | '))

// Первый уровень: точка на карте, затем запуск.
const node = await page.evaluate(() => {
  const n = document.querySelector('.pt')
  if (!n) return null
  n.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return n.textContent.trim().slice(0, 40) || 'точка'
})
await wait(1200)
say('точка: ' + (node || 'не найдена'))
for (const t of ['Play', 'Test', 'Открыть', 'Edit']) {
  if (await clickText(t)) { say('запуск через «' + t + '»'); break }
}
await wait(3000)
await shot('5-уровень')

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
