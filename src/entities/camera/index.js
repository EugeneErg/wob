import { defineEntity } from '../../core/registry.js'
import { LAYERS } from '../../core/globals.js'

// Камера: куда смотреть.
//
// ПОЧЕМУ СУЩНОСТЬ, А НЕ ПОЛЕ УРОВНЯ
//
// Сначала это было полем `camera` у уровня: размер окна и точка. Поле проще, но
// у него два изъяна. Оно не переживает сохранения на сервер — там у уровня явные
// столбцы, и лишнее молча отбрасывается (проверено: отправили сорок камер,
// вернулось ноль). И оно умеет ровно одно — стоять на месте.
//
// Сущность не требует от сервера ничего: `entities` он хранит нетронутым и о
// типах не знает. А заодно получает всё, что уже есть у сущностей, — её видно,
// её двигают и растягивают за углы, её можно привязать к телу.
//
// ПРЕДЛОЖЕНИЕ, А НЕ ПРИКАЗ
//
// Камерой распоряжается зритель. Отнимать у него мышь посреди игры нельзя,
// поэтому камера не ставит вид, а предлагает — и только пока летит. Долетела и
// замолчала: дальше вид принадлежит зрителю, пока не начнётся следующий пролёт.
//
// ПОЧЕМУ У ПРОЛЁТА ЗАДАНА ТОЛЬКО ШИРИНА
//
// Высота считается из ширины по соотношению сторон конечного вида. Иначе автору
// пришлось бы держать пропорцию в голове на каждом кадре, а стоит ошибиться —
// картинка поедет по вертикали. Одно число вместо двух и никакой возможности
// их рассогласовать.

const EASE = (t) => t * t * (3 - 2 * t)   // мягкий разгон и торможение

export default defineEntity({
  type: 'camera',
  title: 'Camera',
  z: LAYERS.overlay,
  icon: '<svg viewBox="0 0 24 24"><rect x="2" y="7" width="14" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 12l6-4v12l-6-4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',

  defaults: () => ({
    x: 800, y: 450,      // середина конечного вида
    w: 1600, h: 900,     // его размер
    // Пролёт: точки, через которые камера идёт перед тем, как встать на место.
    // travel — секунды в пути до точки, pause — сколько на ней постоять.
    shots: [],
    signal: '',          // пусто — пролёт в начале уровня; иначе по сигналу
    show: true,
    color: '#e8c46a',
  }),

  spawn: () => ({ t: 0, flying: true, was: false }),

  update(rt, ctx, dt, data) {
    const on = data.signal ? !!ctx.signal(data.signal) : true

    // Пролёт по сигналу начинается заново на каждом его появлении: если дверь
    // открылась второй раз, показать её надо снова.
    if (data.signal && on && !rt.was) { rt.t = 0; rt.flying = true }
    rt.was = on
    if (!on || !rt.flying) return

    const [cx, cy] = ctx.place(data.x, data.y)
    const rest = { x: cx, y: cy, w: Math.abs(data.w), h: Math.abs(data.h) }
    const legs = plan(data, rest)

    rt.t += dt
    const at = sample(legs, rt.t)
    ctx.suggestView(at.view)
    // Долетев, камера замолкает — иначе зритель не смог бы отвести взгляд.
    if (at.done) rt.flying = false
  },

  shapes(data, rt, ctx) {
    if (!data.show) return []
    const [cx, cy] = ctx ? ctx.place(data.x, data.y) : [data.x, data.y]
    const rest = { x: cx, y: cy, w: Math.abs(data.w), h: Math.abs(data.h) }
    const out = [frame(rest, data.color, 2.5, null)]

    // Путь пролёта виден целиком: иначе автор правит его вслепую, по числам.
    const legs = plan(data, rest)
    for (let i = 0; i < legs.length - 1; i++) {
      out.push(frame(legs[i], data.color, 1.5, '8 7'))
      out.push({
        k: 'line',
        x1: legs[i].x, y1: legs[i].y, x2: legs[i + 1].x, y2: legs[i + 1].y,
        stroke: data.color, sw: 2, opacity: 0.55, dash: '4 6',
      })
      out.push({ k: 'circle', x: legs[i].x, y: legs[i].y, r: 6, fill: data.color, opacity: 0.8 })
    }
    return out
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
        return [{ k: 'rect', ...r, fill: 'none', stroke: '#e8c46a', sw: 2, dash: '6 6' }]
      },
      finish(draft) {
        if (!draft.a || !draft.b) return null
        const r = rectOf(draft)
        const base = { ...blank(), x: r.x + r.w / 2, y: r.y + r.h / 2 }
        return r.w < 40 || r.h < 40 ? base : { ...base, w: r.w, h: r.h }
      },
    },

    bounds: (data) => ({
      x: data.x - Math.abs(data.w) / 2, y: data.y - Math.abs(data.h) / 2,
      w: Math.abs(data.w), h: Math.abs(data.h),
    }),
    // Ловим по рамке, а не по всей площади: камера накрывает пол-уровня, и
    // сплошная область перехватывала бы щелчки по всему, что под ней.
    hit(data, pt) {
      const hw = Math.abs(data.w) / 2, hh = Math.abs(data.h) / 2
      const dx = Math.abs(pt.x - data.x), dy = Math.abs(pt.y - data.y)
      if (dx > hw + 12 || dy > hh + 12) return false
      return dx > hw - 12 || dy > hh - 12
    },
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
      if (w < 80 || h < 45) return
      data.w = w; data.h = h; data.x += sx; data.y += sy
    },
    deleteHandles: () => false,

    props: () => [
      { key: 'w', label: 'View width', type: 'number', min: 80, max: 20000, step: 10 },
      { key: 'h', label: 'View height', type: 'number', min: 45, max: 20000, step: 10 },
      {
        key: 'shots', type: 'list', grow: true, label: 'Flyover',
        note: 'The camera passes through these before settling. Height follows the width, so the picture never skews.',
        fields: [
          { key: 'x', label: 'x', min: -20000, max: 20000, step: 10 },
          { key: 'y', label: 'y', min: -20000, max: 20000, step: 10 },
          { key: 'w', label: 'width', min: 80, max: 20000, step: 10 },
          { key: 'pause', label: 'wait', min: 0, max: 30, step: 0.25 },
          { key: 'travel', label: 'then fly', min: 0, max: 30, step: 0.25 },
        ],
      },
      { key: 'signal', label: 'Fly when this signal fires (empty = at the start)', type: 'text' },
      { key: 'show', label: 'Draw it', type: 'bool' },
      { key: 'color', label: 'Color', type: 'color' },
    ],
  },
})

// Пролёт разворачивается в список видов: точки автора плюс конечный вид.
//
// Время у точки читается однозначно: `pause` — сколько на ней постоять,
// `travel` — сколько лететь ОТ НЕЁ до следующей. У конечного вида ни того, ни
// другого: долетели — и всё.
//
// Сначала я записал travel как «время до этой точки», и получилось, что время
// последнего перелёта — до конечного вида — не принадлежит никому. Такую
// двусмысленность лучше убирать в определении, а не разбирать потом в коде.
function plan(data, rest) {
  const aspect = rest.h / (rest.w || 1)
  const legs = (data.shots || []).map((s) => {
    const w = Math.abs(+s.w) || rest.w
    return {
      x: +s.x || 0, y: +s.y || 0, w, h: w * aspect,
      travel: Math.max(0, +s.travel || 0),
      pause: Math.max(0, +s.pause || 0),
    }
  })
  return [...legs, { ...rest, travel: 0, pause: 0 }]
}

// Где камера на данной секунде полёта.
function sample(legs, t) {
  if (legs.length < 2) return { view: legs[0], done: true }
  let left = t
  for (let i = 0; i < legs.length - 1; i++) {
    const cur = legs[i], next = legs[i + 1]
    if (left < cur.pause) return { view: cur, done: false }
    left -= cur.pause
    if (left < cur.travel) {
      const k = EASE(cur.travel ? left / cur.travel : 1)
      return {
        view: {
          x: cur.x + (next.x - cur.x) * k,
          y: cur.y + (next.y - cur.y) * k,
          w: cur.w + (next.w - cur.w) * k,
          h: cur.h + (next.h - cur.h) * k,
        },
        done: false,
      }
    }
    left -= cur.travel
  }
  return { view: legs[legs.length - 1], done: true }
}

const frame = (v, color, sw, dash) => ({
  k: 'rect',
  x: v.x - v.w / 2, y: v.y - v.h / 2, w: v.w, h: v.h,
  fill: 'none', stroke: color, sw, dash: dash || undefined, opacity: dash ? 0.6 : 0.9,
})

const blank = () => ({
  x: 800, y: 450, w: 1600, h: 900, shots: [], signal: '', show: true, color: '#e8c46a',
})

function rectOf(draft) {
  const { a, b } = draft
  return {
    x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y),
  }
}
