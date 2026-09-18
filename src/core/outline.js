/*
  Видимый контур картинки — из её же прозрачности.

  ЗАЧЕМ

  Картинки глав на доске истории лежат внахлёст, а браузер ловит нажатие всем
  прямоугольником картинки: замерено — прозрачный угол верхней съедает нажатия
  по нижней. Значит области нажатия нужна форма.

  ФОРМА ОТДЕЛЬНО ОТ КАРТИНКИ

  Обрезка (clip-path) прозрачность учитывает, но она же и рисование обрежет:
  выброшенная мелочь исчезнет с глаз. Поэтому картинка остаётся нетронутой и
  не ловит ничего (`pointer-events: none`), а рядом с ней кладётся невидимая
  фигура по контуру — она и ловит. Проверено: мимо неё нажатие проваливается
  на нижнюю картинку, а по пустому месту не попадает ни во что.

  Отсюда и свобода выбрасывать мелкие кольца: они больше не часть рисунка, а
  только область нажатия, и пылинка в семь пикселей как цель не нужна никому.

  ПОЧЕМУ НЕ ХРАНИМ

  Контур считается при открытии истории и нигде не лежит. Он выводится из
  картинки целиком, а выведенное, положенное в базу, немедленно расходится с
  источником: заменили картинку — контур остался от прежней, и ничто об этом
  не скажет. Замерено, что это дёшево: на шести значках оригинала своя работа
  занимает единицы миллисекунд на картинку, а загрузка самих картинок идёт всё
  равно — их показывают.

  ОТКУДА АЛГОРИТМ

  Ниоткуда: он в проекте уже есть. Поверхность воды и обводка грунта рисуются
  через marching squares с прореживанием Рамера–Дугласа–Пойкера, и у мешера
  для этого уже открыт вход «контур произвольного поля» — им обводят грунт.
  Прозрачность картинки такое же скалярное поле, порог 0.5 вместо плотности.
  Второй реализации того же самого здесь нет и не будет.
*/

import { SurfaceMesher } from '../entities/liquid/mesher.js'

// Шаг сетки в пикселях картинки. Единица дала бы кольцо по каждому пикселю —
// вершин вчетверо больше, а на глаз то же самое: значок и так рисуется не
// крупнее своего натурального размера.
export const STEP = 2

// Порог видимости. Полупрозрачный край есть у всякого значка (сглаживание), и
// резать его надо посередине, а не по первому ненулевому пикселю: иначе контур
// раздувается на ширину размытия.
const SOLID = 0.5

// Кольца мельче сотой доли самого большого — пыль от сглаживания, а не деталь.
// По значкам оригинала это видно прямо: у `ii_c5` из 19 колец 13 мельче 10 px²
// при картинке в 13200 px², а настоящая отдельная часть (камень у первого
// острова) — 214 px² при теле в 9280. Порог проходит между ними с запасом в
// обе стороны.
const DUST = 0.01

/**
 * Прозрачность картинки в поле сетки мешера.
 *
 * Раскладка у мешера своя: `nx = ceil(W/шаг) + 3` и начало в `-шаг`, то есть
 * вокруг картинки остаётся рамка в одну пустую клетку. Она тут кстати —
 * контур замыкается по краю сам, и значок, упирающийся в край картинки, не
 * даёт разомкнутого кольца.
 *
 * @param {Uint8ClampedArray|number[]} rgba точки картинки по четыре числа
 */
export function fieldOfAlpha(rgba, w, h, step = STEP) {
  const nx = Math.ceil(w / step) + 3
  const ny = Math.ceil(h / step) + 3
  const field = new Float32Array(nx * ny)

  for (let gy = 0; gy < ny; gy++) {
    const py = (gy - 1) * step
    if (py < 0 || py >= h) continue

    const row = gy * nx

    for (let gx = 0; gx < nx; gx++) {
      const px = (gx - 1) * step
      if (px < 0 || px >= w) continue

      field[row + gx] = rgba[(py * w + px) * 4 + 3] / 255
    }
  }

  return field
}

/** Площадь кольца по формуле шнурков. Знак не нужен: дыра — тоже цель или пыль. */
export function ringArea(ring) {
  const n = String(ring).match(/-?\d+(?:\.\d+)?/g)
  if (!n || n.length < 6) return 0

  let sum = 0

  for (let i = 0; i < n.length; i += 2) {
    const j = (i + 2) % n.length
    sum += Number(n[i]) * Number(n[j + 1]) - Number(n[j]) * Number(n[i + 1])
  }

  return Math.abs(sum) / 2
}

/** Выбросить пыль, оставив тело и настоящие отдельные части. */
export function keepSolidRings(path, dust = DUST) {
  const rings = String(path || '').split('M').filter(Boolean).map((r) => 'M' + r)
  if (rings.length < 2) return rings.join('')

  const areas = rings.map(ringArea)
  const biggest = Math.max(...areas)
  if (!(biggest > 0)) return ''

  return rings.filter((_, i) => areas[i] >= biggest * dust).join('')
}

/**
 * Контур поля прозрачности как путь SVG в пикселях картинки.
 *
 * Отделено от чтения картинки нарочно: здесь вся суть и ни одной строки,
 * которой нужен браузер, — значит это можно проверять.
 */
export function traceField(field, w, h, step = STEP) {
  const mesher = new SurfaceMesher(w, h, step, 1)
  if (field.length !== mesher.nx * mesher.ny) return ''

  // Сглаживание нулевое: у значка край рубленый по замыслу рисовальщика, и
  // округлять его — врать про картинку. Воде сглаживание нужно, значку нет.
  return keepSolidRings(mesher.contourField(field, SOLID, 0))
}

const cache = new Map()

/**
 * Контур картинки по ссылке.
 *
 * Пусто означает «контура нет» — картинка либо не дошла, либо непрозрачна
 * целиком. И то и другое лечится одинаково: фигуру не ставим, и картинка ловит
 * нажатие прямоугольником, то есть ведёт себя как вела до всего этого.
 *
 * @returns {Promise<{ d: string, w: number, h: number } | null>}
 */
export async function outlineOf(src, step = STEP) {
  if (!src) return null

  const key = src + '@' + step
  if (cache.has(key)) return cache.get(key)

  const made = (async () => {
    let img

    try {
      img = await load(src)
    } catch {
      return null
    }

    const w = img.naturalWidth, h = img.naturalHeight
    if (!w || !h) return null

    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(img, 0, 0)

    let rgba

    try {
      rgba = ctx.getImageData(0, 0, w, h).data
    } catch {
      // Холст «запачкан» чужой картинкой, читать его нельзя. Носители мы
      // отдаём со своего домена, так что случиться этому неоткуда, но падать
      // из-за чужой ссылки история не должна.
      return null
    }

    const d = traceField(fieldOfAlpha(rgba, w, h, step), w, h, step)

    return d ? { d, w, h } : null
  })()

  cache.set(key, made)

  return made
}

function load(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('picture did not load'))
    img.src = src
  })
}
