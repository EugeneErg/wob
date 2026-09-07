import { defineEntity } from '../../core/registry.js'
import { LAYERS } from '../../core/globals.js'

// Водоём: стоячая вода, в которой плавают.
//
// ЗАЧЕМ ОН РЯДОМ С ЖИДКОСТЬЮ
//
// Жидкость в этом движке — настоящая: частицы, плотность, вязкость, поверхностное
// натяжение. Она течёт, делится, переливается и расплёскивается, и там, где это
// нужно, ничем её не заменить.
//
// Но за это платят частицами, а частиц нужно тем больше, чем больше площадь.
// Море во весь уровень просит десятки тысяч, то есть либо не помещается в предел
// и набирается плотным слоем сверху, либо считается медленнее, чем идёт.
//
// При этом озеру, в котором просто плавают, ничего из этого не нужно. Оно не
// течёт и не меняет формы; от него нужны ровно две вещи — выталкивать и
// тормозить. Обе считаются по телу, а не по площади, поэтому водоём стоит
// одинаково дёшево и в лужу, и в океан.
//
// Выбор между ними — не «дорого против дёшево», а «течёт или стоит». Вода,
// которую переливают из сосуда в сосуд, — жидкость. Вода, в которой плавают, —
// водоём.
//
// ПОЧЕМУ НЕ ПРОСТО ПОЛЕ СИЛ
//
// Ровная тяга вверх в коробке выталкивает тело тем же усилием на любой глубине,
// поэтому всплывшее не останавливается на поверхности, а выпрыгивает наружу.
// Настоящая выталкивающая сила растёт с погружением и на поверхности как раз
// уравновешивает вес — тело замирает наполовину в воде. Разница видна сразу и
// именно она делает воду водой.

const REF_R = 13   // радиус обычного игрового шара: по нему отмеряется плотность

export default defineEntity({
  type: 'pool',
  title: 'Pool',
  z: LAYERS.ground - 2,
  icon: '<svg viewBox="0 0 24 24"><path d="M3 9h18v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" fill="currentColor" opacity=".3"/><path d="M3 9c2 0 2-2 4.5-2S10 9 12 9s2-2 4.5-2S19 9 21 9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',

  defaults: () => ({
    x: 0, y: 0,        // середина водоёма
    w: 600, h: 300,
    // Доля тела над водой в покое — это 1 − 1/плотность. При единице
    // выталкивание ровно равно весу на полном погружении, то есть шар висит
    // целиком под водой; наполовину он всплывает при двойке.
    density: 2,
    // Сопротивление держит воду спокойной. При слабом качание не гаснет и шар
    // ещё через двадцать секунд ходит вверх-вниз — вода так себя не ведёт.
    drag: 4,
    waves: true,
    color: '#2f6f8f',
    surface: '#9fd8ef',
  }),

  update(rt, ctx, dt, data) {
    const [cx, cy] = ctx.place(data.x, data.y)
    const hw = Math.abs(data.w) / 2, hh = Math.abs(data.h) / 2
    const top = cy - hh
    const drag = data.drag || 0
    const density = data.density ?? 1

    for (const p of ctx.points) {
      if (p.pinned || !p.collision.world) continue
      if (p.x < cx - hw || p.x > cx + hw || p.y < top - p.radius || p.y > cy + hh) continue

      // Какая доля тела под водой. Считаем по глубине середины: полностью
      // погружённое — единица, едва коснувшееся — ноль, между ними линейно.
      // Точная площадь сегмента круга дала бы разницу в единицы процентов и
      // ничего бы не изменила на глаз.
      const depth = p.y - top
      const f = Math.max(0, Math.min(1, (depth + p.radius) / (2 * p.radius)))
      if (f <= 0) continue

      // Выталкивание: вес вытесненной воды, отнесённый к массе тела. Отсюда и
      // единица плотности — при ней обычный шар висит ровно наполовину.
      const g = ctx.gravityAt(p.x, p.y)
      const k = (f * density * (p.radius * p.radius)) / (REF_R * REF_R * (p.mass || 1))
      let ax = -g.x * k, ay = -g.y * k
      if (drag) { const d = drag * f; ax -= p.vx * d; ay -= p.vy * d }
      ctx.applyAccel(p, ax, ay)
    }
  },

  shapes(data, rt, ctx) {
    const [cx, cy] = ctx ? ctx.place(data.x, data.y) : [data.x, data.y]
    const w = Math.abs(data.w), h = Math.abs(data.h)
    const x = cx - w / 2, y = cy - h / 2
    const t = ctx?.time || 0

    // Поверхность — единственное, что видно снаружи, и по ней читается, где
    // вода кончается. Рябь мелкая: крупная волна врала бы про уровень.
    const pts = []
    const n = Math.max(8, Math.min(64, Math.round(w / 24)))
    for (let i = 0; i <= n; i++) {
      const px = x + (w * i) / n
      const wave = data.waves ? Math.sin(px / 48 + t * 1.3) * 2.2 + Math.sin(px / 17 - t * 0.7) * 1.1 : 0
      pts.push([px, y + wave])
    }
    const body = [...pts, [x + w, y + h], [x, y + h]]

    return [
      { k: 'poly', pts: body, closed: true, fill: data.color, opacity: 0.42, layer: LAYERS.ground - 2 },
      { k: 'poly', pts, closed: false, stroke: data.surface, sw: 2.5, opacity: 0.75, cap: 'round', layer: LAYERS.ground - 1 },
    ]
  },

  editor: {
    create: {
      start: () => ({ a: null, b: null }),
      click(draft, pt) {
        if (!draft.a) { draft.a = pt; draft.b = pt; return }
        draft.b = pt
        return 'done'
      },
      move(draft, pt) { if (draft.a) draft.b = pt },
      shapes(draft) {
        if (!draft.a || !draft.b) return []
        const r = rectOf(draft)
        return [{ k: 'rect', ...r, fill: 'rgba(47,111,143,.35)', stroke: '#9fd8ef', sw: 2, dash: '6 6' }]
      },
      finish(draft) {
        if (!draft.a || !draft.b) return null
        const r = rectOf(draft)
        const base = { ...blank(), x: r.x + r.w / 2, y: r.y + r.h / 2 }
        return r.w < 16 || r.h < 16 ? base : { ...base, w: r.w, h: r.h }
      },
    },

    bounds: (data) => ({
      x: data.x - Math.abs(data.w) / 2, y: data.y - Math.abs(data.h) / 2,
      w: Math.abs(data.w), h: Math.abs(data.h),
    }),
    hit: (data, pt) => Math.abs(pt.x - data.x) <= Math.abs(data.w) / 2
      && Math.abs(pt.y - data.y) <= Math.abs(data.h) / 2,
    move(data, dx, dy) { data.x += dx; data.y += dy },

    handles: (data) => {
      const hw = Math.abs(data.w) / 2, hh = Math.abs(data.h) / 2
      return [
        { id: 0, x: data.x - hw, y: data.y - hh },
        { id: 1, x: data.x + hw, y: data.y - hh },
        { id: 2, x: data.x + hw, y: data.y + hh },
        { id: 3, x: data.x - hw, y: data.y + hh },
      ]
    },

    moveHandles(data, ids, dx, dy) {
      if (!ids.length) return
      const left = ids.some((i) => i === 0 || i === 3)
      const right = ids.some((i) => i === 1 || i === 2)
      const top = ids.some((i) => i === 0 || i === 1)
      const bottom = ids.some((i) => i === 2 || i === 3)
      if ((left && right) || (top && bottom)) { data.x += dx; data.y += dy; return }

      let w = data.w, h = data.h, sx = 0, sy = 0
      if (left) { w = data.w - dx; sx = dx / 2 } else if (right) { w = data.w + dx; sx = dx / 2 }
      if (top) { h = data.h - dy; sy = dy / 2 } else if (bottom) { h = data.h + dy; sy = dy / 2 }
      if (w < 16 || h < 16) return
      data.w = w; data.h = h; data.x += sx; data.y += sy
    },

    deleteHandles: () => false,

    props: () => [
      { key: 'density', label: 'Density (2 = a ball floats half out, below 1 it sinks)', type: 'range', min: 0, max: 6, step: 0.05, global: true },
      { key: 'drag', label: 'Drag inside (1/s)', type: 'range', min: 0, max: 20, step: 0.1, global: true },
      { key: 'w', label: 'Width', type: 'number', min: 16, max: 12000, step: 1 },
      { key: 'h', label: 'Depth', type: 'number', min: 16, max: 12000, step: 1 },
      { key: 'waves', label: 'Ripple the surface', type: 'bool' },
      { key: 'color', label: 'Water', type: 'color' },
      { key: 'surface', label: 'Surface line', type: 'color' },
    ],
  },
})

const blank = () => ({
  x: 0, y: 0, w: 600, h: 300, density: 2, drag: 4,
  waves: true, color: '#2f6f8f', surface: '#9fd8ef',
})

function rectOf(draft) {
  const { a, b } = draft
  return {
    x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y),
  }
}
