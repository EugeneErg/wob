import { defineEntity } from '../../core/registry.js'
import { LAYERS } from '../../core/globals.js'

// Очаг: место, где горит.
//
// Ничего не двигает и не держит. Всё, что он делает, — ставит жар в точке, а
// дальше загорается то, что рядом и умеет гореть.
//
// ПОЧЕМУ ЭТО РАБОТАЕТ, НЕ ЗНАЯ ПРО ШАРЫ
//
// Жар — свойство точки из общего списка, как всасывание. Труба ставит всасывание
// на устье, а шар находит его через `q.suction > 0`, ничего не зная о трубах;
// здесь ровно так же. Очаг не знает, что загорится, а горящий шар не знает, от
// чего загорелся: от очага, от соседа или от чего-то, чего ещё не написали.
//
// Из этого же следует, что горящий шар сам становится очагом — ему достаточно
// поставить себе жар, и он подожжёт соседей тем же способом.

export default defineEntity({
  type: 'fire',
  title: 'Fire',
  z: LAYERS.body + 5,
  icon: '<svg viewBox="0 0 24 24"><path d="M12 3s5 4.5 5 9a5 5 0 0 1-10 0c0-2 1-3.5 1-3.5S9 11 10 12c0-3 2-6.5 2-9z" fill="currentColor"/></svg>',

  defaults: () => ({
    x: 0, y: 0,
    r: 60,             // на каком расстоянии поджигает
    signal: '',        // горит по сигналу; пусто — горит всегда
    invert: false,     // горит, пока сигнала нет
    show: true,
    color: '#ff9a3c',
  }),

  spawn(ctx, data) {
    const [x, y] = ctx.place(data.x, data.y)
    return {
      p: ctx.addPoint({
        x, y,
        radius: Math.max(2, data.r),
        mass: 1,
        pinned: true,
        heat: 1,
        attachable: false,
        collision: { world: false, points: false },
      }),
    }
  },

  update(rt, ctx, dt, data) {
    const on = data.signal ? (!!ctx.signal(data.signal) !== !!data.invert) : true
    ctx.setHeat(rt.p, on ? 1 : 0)
    rt.p.radius = Math.max(2, data.r)
  },

  shapes(data, rt, ctx) {
    if (!data.show) return []
    const [x, y] = ctx ? ctx.place(data.x, data.y) : [data.x, data.y]
    const hot = !rt || rt.p.heat > 0
    const t = ctx?.time || 0
    // Пламя дышит: неподвижный огонь читается как значок, а не как огонь.
    const k = hot ? 1 + Math.sin(t * 7) * 0.08 + Math.sin(t * 11.3) * 0.04 : 1
    const r = data.r * 0.42 * k

    if (!hot) {
      return [{ k: 'circle', x, y, r, fill: 'none', stroke: data.color, sw: 2, dash: '6 6', opacity: 0.4 }]
    }
    return [
      { k: 'circle', x, y, r: r * 2.2, fill: data.color, opacity: 0.10 },
      { k: 'circle', x, y, r: r * 1.4, fill: data.color, opacity: 0.18 },
      { k: 'circle', x, y: y - r * 0.25, r, fill: data.color, opacity: 0.75 },
      { k: 'circle', x, y: y - r * 0.55, r: r * 0.45, fill: '#ffe9a8', opacity: 0.9 },
    ]
  },

  editor: {
    create: {
      start: () => ({ x: 0, y: 0, ready: false }),
      click(draft, pt) { draft.x = pt.x; draft.y = pt.y; draft.ready = true; return 'done' },
      move(draft, pt) { draft.x = pt.x; draft.y = pt.y },
      shapes: (draft) => [{ k: 'circle', x: draft.x, y: draft.y, r: 60, fill: 'none', stroke: '#ff9a3c', sw: 2, dash: '6 6' }],
      finish: (draft) => (draft.ready ? { ...blank(), x: draft.x, y: draft.y } : null),
    },
    bounds: (data) => ({ x: data.x - data.r, y: data.y - data.r, w: data.r * 2, h: data.r * 2 }),
    hit: (data, pt) => Math.hypot(pt.x - data.x, pt.y - data.y) <= data.r,
    move(data, dx, dy) { data.x += dx; data.y += dy },
    handles: (data) => [{ id: 0, x: data.x, y: data.y }],
    moveHandles(data, ids, dx, dy) { if (ids.length) { data.x += dx; data.y += dy } },
    deleteHandles: () => false,
    props: () => [
      { key: 'r', label: 'Sets alight within', type: 'range', min: 10, max: 600, step: 5, global: true },
      { key: 'signal', label: 'Burns while this signal is on', type: 'text' },
      { key: 'invert', label: 'Burns while it is off', type: 'bool' },
      { key: 'show', label: 'Draw it', type: 'bool' },
      { key: 'color', label: 'Color', type: 'color' },
    ],
  },
})

const blank = () => ({ x: 0, y: 0, r: 60, signal: '', invert: false, show: true, color: '#ff9a3c' })
