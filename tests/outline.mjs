// Видимый контур картинки — из её прозрачности.
//
// Картинки глав на доске истории лежат внахлёст, и браузер, как замерено,
// ловит нажатие всем прямоугольником: прозрачный угол верхней съедает нажатия
// по нижней. Форма области нажатия берётся отсюда.
//
// Картинки здесь не читаются: та часть — три строки про холст, и проверять в
// ней нечего. Проверяется то, где может быть ошибка, — раскладка поля, форма
// контура и отсев пыли.

import { fieldOfAlpha, ringArea, keepSolidRings, traceField, STEP } from '../src/core/outline.js'
import { check } from './assert.mjs'

// Картинка как строка рисунка: '#' непрозрачно, '.' пусто.
const picture = (rows) => {
  const h = rows.length, w = rows[0].length
  const rgba = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) rgba[(y * w + x) * 4 + 3] = rows[y][x] === '#' ? 255 : 0
  }
  return { rgba, w, h }
}

const filled = (n, ch) => new Array(n).fill(ch).join('')
const rings = (d) => (d.match(/M/g) || []).length
const nums = (d) => (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number)
const bounds = (d) => {
  const n = nums(d)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (let i = 0; i < n.length; i += 2) {
    x0 = Math.min(x0, n[i]); x1 = Math.max(x1, n[i])
    y0 = Math.min(y0, n[i + 1]); y1 = Math.max(y1, n[i + 1])
  }
  return { x0, y0, x1, y1 }
}

console.log('\n=== поле прозрачности ===')
{
  const { rgba, w, h } = picture(['..##..', '.####.', '.####.', '..##..'])
  const step = 1
  const field = fieldOfAlpha(rgba, w, h, step)
  const nx = Math.ceil(w / step) + 3
  check('поле размером с сетку мешера', field.length === nx * (Math.ceil(h / step) + 3))
  // Рамка в одну клетку по краям — она замыкает контур у края картинки.
  check('рамка слева пуста', field[1 * nx + 0] === 0)
  check('рамка сверху пуста', field[0 * nx + 3] === 0)
  check('непрозрачная точка на месте', field[1 * nx + 3] === 1)
  check('прозрачная точка на месте', field[1 * nx + 1] === 0)
}

console.log('\n=== площадь кольца ===')
{
  const square = 'M0 0L10 0L10 10L0 10Z'
  check(`квадрат 10 на 10 — площадь 100 (вышло ${ringArea(square)})`, ringArea(square) === 100)
  // Обход в другую сторону — та же фигура, и площадь обязана быть та же:
  // иначе дыра считалась бы отрицательной и вылетала бы как «мельче пыли».
  const back = 'M0 0L0 10L10 10L10 0Z'
  check('сторона обхода на площадь не влияет', ringArea(back) === 100)
  check('обрывок кольца — не площадь', ringArea('M0 0L1 1Z') === 0)
}

console.log('\n=== отсев пыли ===')
{
  const body = 'M0 0L100 0L100 100L0 100Z'      // 10000
  const part = 'M0 0L30 0L30 30L0 30Z'          // 900, сотая доля тела — 100
  const dust = 'M0 0L5 0L5 5L0 5Z'              // 25
  const kept = keepSolidRings(body + part + dust)
  check(`тело и настоящая часть остались, пыль ушла (колец ${rings(kept)})`, rings(kept) === 2)
  check('тело на месте', kept.includes('L100 100'))
  check('пыли нет', !kept.includes('L5 5'))

  // Одно кольцо не с чем сравнивать — оно и есть тело, каким бы мелким ни было.
  check('одинокое кольцо не выбрасывается', rings(keepSolidRings(dust)) === 1)
  check('пустой путь остаётся пустым', keepSolidRings('') === '')
}

console.log('\n=== контур ===')
{
  // Квадрат 20 на 20 внутри картинки 40 на 40.
  const rows = []
  for (let y = 0; y < 40; y++) {
    rows.push(y >= 10 && y < 30
      ? filled(10, '.') + filled(20, '#') + filled(10, '.')
      : filled(40, '.'))
  }
  const { rgba, w, h } = picture(rows)
  const d = traceField(fieldOfAlpha(rgba, w, h, STEP), w, h, STEP)

  check('контур нашёлся', d.length > 0)
  check(`у сплошного квадрата одно кольцо (вышло ${rings(d)})`, rings(d) === 1)

  const b = bounds(d)
  const near = (got, want) => Math.abs(got - want) <= STEP
  check(`левый край около 10 (вышло ${b.x0})`, near(b.x0, 10))
  check(`правый край около 30 (вышло ${b.x1})`, near(b.x1, 30))
  check(`верхний край около 10 (вышло ${b.y0})`, near(b.y0, 10))
  check(`нижний край около 30 (вышло ${b.y1})`, near(b.y1, 30))
}

console.log('\n=== две отдельные части ===')
{
  // Два квадрата с промежутком: у значка бывают отдельные камни, и терять их
  // нельзя — по ним тоже нажимают.
  const rows = []
  for (let y = 0; y < 40; y++) {
    rows.push(y >= 8 && y < 32
      ? filled(4, '.') + filled(12, '#') + filled(8, '.') + filled(12, '#') + filled(4, '.')
      : filled(40, '.'))
  }
  const { rgba, w, h } = picture(rows)
  const d = traceField(fieldOfAlpha(rgba, w, h, STEP), w, h, STEP)
  check(`две части — два кольца (вышло ${rings(d)})`, rings(d) === 2)
}

console.log('\n=== картинка без прозрачности ===')
{
  const rows = new Array(20).fill(filled(20, '#'))
  const { rgba, w, h } = picture(rows)
  const d = traceField(fieldOfAlpha(rgba, w, h, STEP), w, h, STEP)
  // Рамка вокруг картинки пуста, поэтому контур есть и обходит её целиком.
  // Это правильно: непрозрачная картинка и должна ловить нажатие вся.
  const b = bounds(d)
  check(`сплошная картинка — одно кольцо (вышло ${rings(d)})`, rings(d) === 1)
  check('и оно обходит её целиком', b.x0 <= STEP && b.x1 >= w - STEP)
}

console.log('\n=== пустая картинка ===')
{
  const rows = new Array(20).fill(filled(20, '.'))
  const { rgba, w, h } = picture(rows)
  check('ловить нечего — контура нет', traceField(fieldOfAlpha(rgba, w, h, STEP), w, h, STEP) === '')
}

console.log('\n=== поле не той раскладки ===')
{
  // Чужой массив не должен молча обводиться мусором: лучше пусто, и тогда
  // картинка ловит нажатие прямоугольником, как ловила до всего этого.
  check('чужое поле отвергается', traceField(new Float32Array(10), 40, 40, STEP) === '')
}
