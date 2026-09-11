import { defineEntity } from '../../core/registry.js'
import { LAYERS } from '../../core/globals.js'

// Раздатчик: по нажатию делает копию того, что к нему прицеплено.
//
// ЧЕМ ОН НЕ РОЖДЕНИЕ
//
// Рождение и раздатчик держат детей одинаково — до срока их в мире нет, — и
// содержимое у обоих не описывают, а строят. Различаются они в двух местах, и
// оба различия существенны:
//
//   рождение   внутри начинка, она ВЫХОДИТ, когда носитель лопнул;
//              содержимое тратится, рождение уходит;
//   раздатчик  внутри ОБРАЗЕЦ, по нему делается копия;
//              образец остаётся, раздатчик стоит и может выдать ещё.
//
// Поэтому это отдельная сущность, а не ещё один повод у рождения: «по одному
// за раз» сломало бы то, чем рождение является.
//
// ПРО ПРЕДЕЛ
//
// Предел не на «сколько всего выдано», а на «сколько живо сейчас». Выданное
// лопнуло по дороге — выдавай ещё; пока живо — нельзя. Иначе раздатчик либо
// бесконечен и ломает любую цель, либо кончается и заставляет проходить
// уровень заново из-за одной оплошности.
//
// Число здесь уместно, хотя в других местах его отвергли: содержимое описано
// образцом, а число ограничивает копии одного образца — это настоящий счёт, а
// не подмена описания.
//
// СЧИТАЕТ РОДСТВО, А НЕ РАЗДАТЧИК
//
// Копия остаётся ребёнком раздатчика, поэтому спрашивать мир ни о чём не надо:
// мир сам говорит родителю, что ребёнок ушёл и по какому поводу. Потерянная
// копия освобождает место, дошедшая до трубы — нет.

const blank = () => ({ x: 0, y: 0, r: 26, limit: 1, color: '#c9a227' })

const mark = (data, x, y) => [
  { k: 'circle', x, y, r: data.r, fill: 'none', stroke: data.color, sw: 2, dash: '4 4' },
  { k: 'line', x1: x - data.r * 0.4, y1: y, x2: x + data.r * 0.4, y2: y, stroke: data.color, sw: 2 },
  { k: 'line', x1: x, y1: y - data.r * 0.4, x2: x, y2: y + data.r * 0.4, stroke: data.color, sw: 2 },
]

export default defineEntity({
  type: 'dispenser',
  title: 'Dispenser',
  holdsChildren: true,
  z: LAYERS.overlay,
  icon: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 8v8M8 12h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',

  defaults: blank,

  // Своей геометрии нет, но место в мире нужно: копии встают относительно него,
  // и он сам может ехать на чём-то.
  spawn(ctx, data) {
    const p = ctx.addPoint({
      x: data.x, y: data.y, radius: 1, mass: 1, pinned: true,
      collision: { world: false, points: false },
    })

    return { p, live: 0 }
  },

  pointer: {
    priority: 8,
    hit: (rt, ctx, pt, data) => Math.hypot(pt.x - data.x, pt.y - data.y) <= Math.abs(data.r),
    down(rt, ctx, pt, data) {
      if (rt.live >= (data.limit || 0)) return

      // Сдвиг — путь, который раздатчик проехал: копия встаёт там, где он
      // сейчас, а не там, где её нарисовали.
      if (ctx.release(rt.p.x - data.x, rt.p.y - data.y, true)) rt.live += 1
    },
  },

  // Ребёнок ушёл. Место освобождает только потеря: дошедшего до трубы место не
  // освобождает, иначе предел в одну копию дал бы бесконечно много донесённых.
  lost(rt, ctx, data, why) {
    if (why === 'taken') return

    rt.live = Math.max(0, rt.live - 1)
  },

  shapes: () => [],

  editor: {
    create: {
      start: () => ({ x: 0, y: 0, ready: false }),
      click(draft, pt) { draft.x = pt.x; draft.y = pt.y; draft.ready = true; return 'done' },
      move(draft, pt) { draft.x = pt.x; draft.y = pt.y },
      shapes: (draft) => mark(blank(), draft.x, draft.y),
      finish: (draft) => (draft.ready ? { ...blank(), x: draft.x, y: draft.y } : null),
    },
    shapes: (data) => mark(data, data.x, data.y),
    bounds: (data) => ({ x: data.x - data.r, y: data.y - data.r, w: data.r * 2, h: data.r * 2 }),
    hit: (data, pt) => Math.hypot(pt.x - data.x, pt.y - data.y) <= data.r + 6,
    move(data, dx, dy) { data.x += dx; data.y += dy },
    handles: (data) => [{ id: 0, x: data.x, y: data.y }],
    moveHandles(data, ids, dx, dy) { if (ids.length) { data.x += dx; data.y += dy } },
    deleteHandles: () => false,
    props: () => [
      { key: 'limit', label: 'How many may be alive at once', type: 'number', min: 1, max: 99, step: 1 },
      { key: 'r', label: 'Press radius', type: 'range', min: 8, max: 200, step: 1 },
      { key: 'color', label: 'Color', type: 'color' },
    ],
    note: 'Attach to it whatever it should hand out. A press makes a copy; a new one is only allowed '
      + 'once an old one is gone. Reaching the pipe does not free a slot — being lost does.',
  },
})
