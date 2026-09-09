// Разбиение покадровой анимации между дорожкой и картинкой.
//
// ЗАЧЕМ РАЗБИВАТЬ
//
// В исходном формате одна анимация несёт всё сразу: перенос, поворот, масштаб,
// прозрачность. В движке это два разных дела:
//
//   перенос и поворот — движение. Оно проходит через родство и одинаково
//     годится телу и рисунку; его место в дорожке;
//   масштаб и прозрачность — отрисовка. Через кадр их не провезти: кадр несёт
//     только положение. Их место у картинки.
//
// Проверяется договорённость целиком: что в дорожку ушло ровно движение, что в
// картинке не осталось ничего, кроме отрисовки, что ребёнок назвал существующего
// родителя, и что знаки перевернулись вместе с осью Y.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { convertLevel } from '../tools/import-wog.mjs'
import { check, equal, near } from './assert.mjs'

// Картинке нужен настоящий файл: размер импортёр читает из заголовка PNG.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wob-anim-'))
const head = Buffer.alloc(24)
head.write('\x89PNG', 0, 'binary')
head.writeUInt32BE(100, 16)
head.writeUInt32BE(50, 20)
fs.writeFileSync(path.join(dir, 'deco.png'), head)

const res = new Map([['IMAGE_DECO', 'deco']])
res.root = dir

const rep = { miss: () => {} }
const empty = { attrs: {}, children: [] }

// Сцена в 1000×1000 с одним слоем. Середина картинки в исходнике — (400, 600);
// ось Y перевёрнута, значит в мире это (400, 400).
const scene = (anim) => ({
  attrs: { minx: 0, maxx: 1000, miny: 0, maxy: 1000 },
  children: [{
    tag: 'SceneLayer',
    attrs: { image: 'IMAGE_DECO', x: 400, y: 600, depth: 0, ...anim },
    children: [],
  }],
})

const convert = (anims, extra = {}) => convertLevel({
  name: 'проба', scene: scene(extra), level: empty, res,
  mats: new Map(), fx: new Map(), balls: new Map(), strings: new Map(),
  anims, rep,
})

const of = (out, type) => out.level.entities.filter((e) => e.type === type)
const all = (out) => out.level.entities

// --- 1. чистый поворот: всё уходит в дорожку ---------------------------------
// Так устроены 197 из 282 применений в наборе — подавляющее большинство.
console.log('=== чистый поворот ===')

let out = convert(new Map([['spin', {
  dur: 1, tracks: { rot: [[0, 0], [0.5, 180], [1, 360]] },
}]]), { anim: 'spin' })

let trk = of(out, 'track')
let pic = of(out, 'picture')
equal('дорожка появилась', trk.length, 1)
equal('картинка одна', pic.length, 1)
equal('картинка привязана к дорожке', pic[0].parent, trk[0].id)
equal('дорожка ничего не рисует в игре', trk[0].data.show, false)
equal('в картинке не осталось анимации', pic[0].data.anim.length, 0)

// Ось Y перевёрнута — поворот тоже. Иначе всё, что крутится, крутится обратно.
equal('поворот развёрнут вместе с осью', trk[0].data.keys.at(-1).rot, -360)
equal('кадров столько же, сколько в исходнике', trk[0].data.keys.length, 3)
// Строка всегда полная, даже когда двигали только поворот: пустая клетка в
// инспекторе читается как ноль, а «не задано» и «ноль» — разные вещи.
equal('строка кадра полная', Object.keys(trk[0].data.keys[0]).sort().join(','), 'dx,dy,rot,t')
near('длительность круга сохранена', trk[0].data.dur, 1, 0.001)

// Дорожка встаёт в середину картинки: поворот в исходнике идёт вокруг неё.
near('дорожка стоит по x в середине картинки', trk[0].data.x, pic[0].data.x + pic[0].data.w / 2, 0.01)
near('и по y', trk[0].data.y, pic[0].data.y + pic[0].data.h / 2, 0.01)

// --- 2. родитель идёт раньше ребёнка ------------------------------------------
// Сервер требует, чтобы ребёнок назвал родителя из того же уровня. Порядок он
// не проверяет, но читать пакет сверху вниз должно быть возможно.
check('дорожка стоит перед картинкой',
  all(out).indexOf(trk[0]) < all(out).indexOf(pic[0]))

// --- 3. смешанная: каждому своё -----------------------------------------------
console.log('\n=== смешанная ===')

out = convert(new Map([['wave', {
  dur: 2,
  tracks: {
    rot: [[0, -4], [1, 0], [2, 4]],
    dx: [[0, 4], [1, 0], [2, -4]],
    dy: [[0, 10], [2, 0]],
    sx: [[0, 1.1], [2, 1]],
    alpha: [[0, 1], [2, 0.5]],
  },
}]]), { anim: 'wave' })

trk = of(out, 'track')[0]
pic = of(out, 'picture')[0]

equal('в дорожке — движение', Object.keys(trk.data.keys[0]).sort().join(','), 'dx,dy,rot,t')
equal('в картинке — только отрисовка',
  Object.keys(pic.data.anim[0]).sort().join(','), 'alpha,sx,sy,t')
// Масштаб по высоте в исходнике не менялся — значит единица, а не ноль.
equal('несказанное взяло нейтральное значение, а не ноль', pic.data.anim[0].sy, 1)
near('длительность картинки та же, что у дорожки', pic.data.animDur, trk.data.dur, 0.001)
equal('перенос по y развёрнут', trk.data.keys[0].dy, -10)
equal('перенос по x не тронут', trk.data.keys[0].dx, 4)

// Времена у дорожек разные: dy сказано на 0 и 2, остальное — на 0, 1 и 2. Кадры
// сводятся на объединение моментов, недостающее берётся выборкой — между
// точками всё равно линейно, новых изломов это не выдумывает.
equal('кадры сведены на объединение моментов', trk.data.keys.map((k) => k.t).join(','), '0,1,2')
near('досчитанное значение легло между соседними', trk.data.keys[1].dy, -5, 0.001)

// --- 4. только масштаб: дорожка не нужна ---------------------------------------
console.log('\n=== только отрисовка ===')

out = convert(new Map([['pulse', { dur: 1, tracks: { sx: [[0, 1], [1, 1.5]] } }]]), { anim: 'pulse' })
equal('пустая дорожка не заводится', of(out, 'track').length, 0)
equal('картинка ни к кому не привязана', of(out, 'picture')[0].parent ?? null, null)
equal('масштаб остался у картинки', of(out, 'picture')[0].data.anim.at(-1).sx, 1.5)

// --- 5. без анимации всё как было ------------------------------------------------
out = convert(new Map(), {})
equal('без анимации дорожек нет', of(out, 'track').length, 0)
equal('и картинка сама по себе', of(out, 'picture')[0].data.anim.length, 0)

fs.rmSync(dir, { recursive: true, force: true })
