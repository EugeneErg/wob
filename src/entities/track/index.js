import { defineEntity } from '../../core/registry.js'
import { LAYERS } from '../../core/globals.js'
import { sample, phase, tracksOf } from '../../core/anim.js'

// Дорожка: двигает и поворачивает то, что к ней привязано, по временной таблице.
//
// ТРЕТИЙ СПОСОБ ЗАДАТЬ ОДНО И ТО ЖЕ ДВИЖЕНИЕ
//
//   мотор   — крутит с постоянной скоростью
//   рельсы  — везут по пути
//   дорожка — двигает и крутит по расписанию
//
// Все трое работают одинаково: держат свои точки, двигают их, а дети едут
// следом через родство. Ничего нового для этого не понадобилось — механика уже
// была, ею пользовались мотор и рельсы.
//
// ПОЧЕМУ ДВЕ ТОЧКИ
//
// По одной точке выводится только сдвиг: чтобы у кадра был ещё и поворот, нужна
// вторая. Так же устроен жёсткий мотор, и там об этом написано теми же словами.
//
// ВЕЗОМОЕ НЕ ВЫПАДАЕТ ИЗ МИРА
//
// У дорожки нет тела, поэтому привязанное к ней возят: собственная физика его
// больше не двигает. Но оно по-прежнему ТОЛКАЕТ то, во что упирается, — как
// движущаяся платформа. Не «вне физики», а «не подчиняется тяжести».
//
// ПОЧЕМУ НЕТ МАСШТАБА
//
// Кадр несёт поворот и перенос, масштаба в нём нет. Причина не в лени: тело
// хранит форму покоя, снятую при рождении, и подгонка формы каждую итерацию
// тянет вершины обратно к ней. Раздвинь их — сожмётся в тот же кадр. Чтобы
// масштаб держался, масштабировать надо саму форму покоя, а это правка
// решателя, а не сущности.
//
// Масштаб остался там, где он и работает, — у картинки, как её собственное
// свойство отрисовки, рядом с яркостью и прозрачностью.

const NAMES = ['dx', 'dy', 'rot']

export default defineEntity({
  type: 'track',
  title: 'Track',
  z: LAYERS.overlay - 10,
  icon: '<svg viewBox="0 0 24 24"><path d="M3 18C6 6 10 18 13 12s5-8 8-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="3" cy="18" r="2" fill="currentColor"/><circle cx="21" cy="10" r="2" fill="currentColor"/></svg>',

  defaults: () => ({
    x: 0, y: 0,          // точка отсчёта: её и двигаем
    // Кадры: по строке на момент, в строке все значения сразу. Смещение в
    // пикселях, поворот в градусах — оба относительно точки отсчёта.
    keys: [{ t: 0, dx: 0, dy: 0, rot: 0 }, { t: 2, dx: 0, dy: 0, rot: 360 }],
    dur: 2,              // длительность круга
    loop: true,
    signal: '',          // идёт по сигналу; пусто — идёт всегда
    invert: false,       // идёт, пока сигнала нет
    show: true,
    color: '#c8a2e0',
  }),

  spawn(ctx, data) {
    const [x, y] = ctx.place(data.x, data.y)
    const mk = (px, py) => ctx.addPoint({
      x: px, y: py, radius: 2, mass: 1, pinned: true,
      attachable: false, collision: { world: false, points: false },
    })
    // Вторая точка — плечо, по которому выводится поворот кадра.
    return { a: mk(x, y), b: mk(x + ARM, y), t: 0 }
  },

  update(rt, ctx, dt, data) {
    const on = data.signal ? (!!ctx.signal(data.signal) !== !!data.invert) : true
    if (on) rt.t += dt

    const at = phase(rt.t, data.dur, data.loop)
    const tr = tracksOf(data.keys, NAMES)
    const dx = sample(tr.dx, at) || 0
    const dy = sample(tr.dy, at) || 0
    const rot = (sample(tr.rot, at) || 0) * Math.PI / 180

    const [x, y] = ctx.place(data.x + dx, data.y + dy)
    const ang = rot + (ctx.angle || 0)
    ctx.placeAt(rt.a, x, y)
    ctx.placeAt(rt.b, x + Math.cos(ang) * ARM, y + Math.sin(ang) * ARM)
  },

  // Путь виден целиком: иначе автор правит его по числам вслепую.
  shapes(data, rt, ctx) {
    if (!data.show) return []
    const [x0, y0] = ctx ? ctx.place(data.x, data.y) : [data.x, data.y]
    const tr = tracksOf(data.keys, NAMES)
    const pts = (data.keys || []).map((k) => [x0 + (+k.dx || 0), y0 + (+k.dy || 0)])
    const out = []

    if (pts.length > 1) {
      out.push({ k: 'poly', layer: LAYERS.overlay - 10, pts, closed: false, stroke: data.color, sw: 2, dash: '5 6', opacity: 0.7 })
      for (const [px, py] of pts) {
        out.push({ k: 'circle', layer: LAYERS.overlay - 10, x: px, y: py, r: 4, fill: data.color, opacity: 0.8 })
      }
    }
    // Где дорожка сейчас — видно и в редакторе (там время стоит на нуле).
    const at = phase(rt ? rt.t : 0, data.dur, data.loop)
    const cx = x0 + (sample(tr.dx, at) || 0)
    const cy = y0 + (sample(tr.dy, at) || 0)
    const ang = (sample(tr.rot, at) || 0) * Math.PI / 180
    out.push({ k: 'circle', layer: LAYERS.overlay - 10, x: cx, y: cy, r: 9, fill: 'none', stroke: data.color, sw: 2 })
    out.push({
      k: 'line', layer: LAYERS.overlay - 10,
      x1: cx, y1: cy, x2: cx + Math.cos(ang) * 16, y2: cy + Math.sin(ang) * 16,
      stroke: data.color, sw: 2, cap: 'round',
    })
    return out
  },

  editor: {
    create: {
      start: () => ({ x: 0, y: 0, ready: false }),
      click(draft, pt) { draft.x = pt.x; draft.y = pt.y; draft.ready = true; return 'done' },
      move(draft, pt) { draft.x = pt.x; draft.y = pt.y },
      shapes: (draft) => [{ k: 'circle', x: draft.x, y: draft.y, r: 9, fill: 'none', stroke: '#c8a2e0', sw: 2, dash: '4 4' }],
      finish: (draft) => (draft.ready ? { ...blank(), x: draft.x, y: draft.y } : null),
    },
    bounds(data) {
      const xs = [0, ...(data.keys || []).map((k) => +k.dx || 0)]
      const ys = [0, ...(data.keys || []).map((k) => +k.dy || 0)]
      const x = data.x + Math.min(...xs) - 12
      const y = data.y + Math.min(...ys) - 12
      return { x, y, w: Math.max(...xs) - Math.min(...xs) + 24, h: Math.max(...ys) - Math.min(...ys) + 24 }
    },
    hit: (data, pt) => Math.hypot(pt.x - data.x, pt.y - data.y) <= 14,
    move(data, dx, dy) { data.x += dx; data.y += dy },
    handles: (data) => [{ id: 0, x: data.x, y: data.y }],
    moveHandles(data, ids, dx, dy) { if (ids.length) { data.x += dx; data.y += dy } },
    deleteHandles: () => false,
    props: () => [
      {
        key: 'keys', type: 'list', grow: true, label: 'Keyframes',
        note: 'One row per moment: when, how far from the origin, and at what angle.',
        fields: [
          { key: 't', label: 'sec', min: 0, max: 120, step: 0.1 },
          { key: 'dx', label: 'dx', min: -20000, max: 20000, step: 5 },
          { key: 'dy', label: 'dy', min: -20000, max: 20000, step: 5 },
          { key: 'rot', label: '°', min: -3600, max: 3600, step: 5 },
        ],
      },
      { key: 'dur', label: 'Loop length, seconds', type: 'range', min: 0.1, max: 120, step: 0.1 },
      { key: 'loop', label: 'Repeat', type: 'bool' },
      { key: 'signal', label: 'Runs while this signal is on', type: 'text' },
      { key: 'invert', label: 'Runs while it is off', type: 'bool' },
      { key: 'show', label: 'Draw the path', type: 'bool' },
      { key: 'color', label: 'Color', type: 'color' },
    ],
  },
})

const ARM = 40

const blank = () => ({
  x: 0, y: 0,
  keys: [{ t: 0, dx: 0, dy: 0, rot: 0 }, { t: 2, dx: 0, dy: 0, rot: 360 }],
  dur: 2, loop: true, signal: '', invert: false, show: true, color: '#c8a2e0',
})
