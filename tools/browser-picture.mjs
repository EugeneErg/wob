// Растр в настоящем браузере.
//
// Зачем отдельно от tests/. Проверка разметки говорит, что в SVG появился
// <image href="...">, и на этом её знание кончается. Красится ли он — вопрос
// не разметки, а браузера: у SVG есть старый xlink:href и новый href, и файл
// с виду правильным атрибутом может не нарисоваться вовсе.
//
// Проверять глазами такое нельзя: пустой <image> выглядит как отсутствующая
// декорация, а отсутствующая декорация выглядит как «автор её не поставил».
// Поэтому считаем пиксели.
//
// Запуск (сначала распаковать Chromium, см. README-browser.md):
//   node tools/browser-picture.mjs

import puppeteer from 'puppeteer-core'
import { PNG } from 'pngjs'
import { renderToString } from '@vue/server-renderer'
import { createSSRApp, h } from 'vue'
import SvgScene from '../src/components/SvgScene.js'
import '../src/entities/index.js'
import { getEntity } from '../src/core/registry.js'

const CHROME = process.env.CHROME || '/tmp/chromium'
const W = 200, H = 150

// Красный квадрат, сделанный здесь же. Готовый base64 из головы уже подводил:
// файл оказался битым, картинка не рисовалась, и проверка обвинила в этом href.
const red = new PNG({ width: 4, height: 4 })
for (let i = 0; i < red.data.length; i += 4) {
  red.data[i] = 255; red.data[i + 1] = 0; red.data[i + 2] = 0; red.data[i + 3] = 255
}
const RED = 'data:image/png;base64,' + PNG.sync.write(red).toString('base64')

const def = getEntity('picture')
const picture = (extra) => def.shapes({ ...def.defaults(), src: RED, ...extra }, null, null)

// Ждём точную площадь: растянутая картинка обязана занять ровно рамку, а
// повёрнутая на 90° — поменять стороны местами.
const cases = [
  ['контроль: обычный прямоугольник', [{ k: 'rect', x: 20, y: 20, w: 160, h: 100, fill: '#ff0000' }], 16000, 0],
  ['растр занимает всю рамку', picture({ x: 20, y: 20, w: 160, h: 100 }), 16000, 0],
  ['поворот на 90° меняет стороны', picture({ x: 20, y: 45, w: 100, h: 50, rot: 90 }), 5000, 0],
  ['прозрачность гасит цвет', picture({ x: 20, y: 20, w: 160, h: 100, opacity: 0.5 }), 0, 16000],
  ['без файла краски нет', def.shapes({ ...def.defaults(), src: '', x: 20, y: 20, w: 160, h: 100 }, null, null), 0, 0],
  // Подкраска делается фильтром яркости. Что фильтр на SVG вообще применяется —
  // вопрос браузера, а не разметки: атрибут может быть на месте и не работать.
  ['подкраска гасит яркость', picture({ x: 20, y: 20, w: 160, h: 100, tint: 0.5 }), 0, 16000],
  ['нулевая подкраска даёт силуэт', picture({ x: 20, y: 20, w: 160, h: 100, tint: 0 }), 0, 0],
]

const browser = await puppeteer.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const page = await browser.newPage()
await page.setViewport({ width: W, height: H })

let failed = 0
for (const [name, shapes, wantBright, wantDim] of cases) {
  const inner = await renderToString(createSSRApp({ render: () => h(SvgScene, { shapes }) }))
  await page.setContent(
    `<body style="margin:0;background:#101a20"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${inner}</svg></body>`,
  )
  await new Promise((r) => setTimeout(r, 150))

  const img = PNG.sync.read(Buffer.from(await page.screenshot({ type: 'png' })))
  let bright = 0, dim = 0
  for (let i = 0; i < img.data.length; i += 4) {
    const r = img.data[i], g = img.data[i + 1], b = img.data[i + 2]
    if (r > 180 && g < 80 && b < 80) bright++
    else if (r > 90 && r < 180 && g < 60 && b < 60) dim++
  }

  // Сглаживание по краям повёрнутой картинки даёт несколько промежуточных
  // пикселей — допуск в один процент, а не точное равенство.
  const near = (got, want) => Math.abs(got - want) <= Math.max(40, want * 0.01)
  const ok = near(bright, wantBright) && near(dim, wantDim)
  if (!ok) failed++
  console.log(`  ${ok ? 'ок   ' : 'ПЛОХО'} ${name} — ярких ${bright} (ждали ${wantBright}), приглушённых ${dim} (ждали ${wantDim})`)
}

await browser.close()
if (failed) {
  console.log(`\n  ── провалено ${failed} из ${cases.length}`)
  process.exitCode = 1
}
