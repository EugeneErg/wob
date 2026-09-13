import { defineEntity } from '../../core/registry.js'
import { LAYERS } from '../../core/globals.js'

// Прямоугольная область, внутри которой на всё действует своя тяга. Восходящий
// поток над решёткой, боковая тяга у вентиляционной шахты, участок с
// ослабленной тяжестью, вязкая область, где всё вязнет.
//
// ЧЕМ ОТЛИЧАЕТСЯ ОТ СОСЕДЕЙ
//
// Ветер — на весь уровень и переливается между двумя векторами; вентилятор
// вдувает струю в общую воздушную среду и та её разносит; источник тяготения
// тянет к точке и падает с расстоянием. Здесь ничего этого нет: ровная тяга в
// заданных границах, снаружи её нет совсем. Самое простое из четырёх и потому
// самое частое.
//
// ТЯГА ИЛИ СИЛА
//
// Ускорение не зависит от веса: перо и наковальня в нём летят одинаково. Сила —
// зависит: тяжёлое сдвинется меньше. Оба поведения нужны, и подменять одно
// другим нельзя, поэтому выбор вынесен ручкой, а не угадывается.
//
// ЗАТУХАНИЕ
//
// Линейное сопротивление: ускорение против скорости, тем сильнее, чем быстрее
// тело идёт. Такая область гасит движение, не толкая ни в какую сторону.
//
// Мерится коэффициентом в единицах 1/с, а не долей от нуля до единицы. Доля
// выглядела бы понятнее, но потребовала бы выдуманного пересчёта: у полей,
// ради которых это писалось, затухание уже задано таким коэффициентом и
// доходит до двадцати. Своя шкала означала бы множитель с потолка.

export default defineEntity({
  type: 'field',
  title: 'Force field',
  z: LAYERS.background + 5,
  icon: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 16V8M9 11l3-3 3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',

  defaults: () => ({
    x: 0, y: 0,          // середина области
    w: 300, h: 200,
    ax: 0, ay: -900,     // тяга внутри, px/с²
    byMass: false,       // считать это силой, а не ускорением
    damping: 0,          // сопротивление, 1/с: 0 — нет, 20 — как в киселе
    // Выключено насовсем. Отдельно от сигнала: сигнал — это выключатель,
    // который кто-то щёлкает по ходу игры, а это «поля тут нет». В исходнике
    // так помечают поле, оставленное про запас.
    enabled: true,
    // Действует только на геометрию, но не на шары.
    //
    // Отличать одно от другого не по типу сущности — мир их не знает, — а по
    // тому, входит ли точка в твёрдое тело. Признак `rigid` у точки для этого
    // и заведён: у вершины ящика он больше нуля, у шара ноль. Значит поле
    // спрашивает не «кто ты», а «жёстко ли ты связан», и следующее тело,
    // собранное так же, попадёт под него само.
    geomOnly: false,
    signal: '',          // включается сигналом с шины
    invert: false,       // работает, пока сигнала нет
    show: true,
    color: '#7fb6cc',
  }),

  update(rt, ctx, dt, data) {
    if (data.enabled === false) return
    if (data.signal && (!!ctx.signal(data.signal) === !!data.invert)) return

    const [cx, cy] = ctx.place(data.x, data.y)
    const hw = Math.abs(data.w) / 2, hh = Math.abs(data.h) / 2
    const damp = data.damping || 0
    const byMass = !!data.byMass

    const rigidOnly = !!data.geomOnly

    for (const p of ctx.points) {
      if (p.pinned || !p.collision.world) continue
      if (rigidOnly && !p.rigid) continue
      if (p.x < cx - hw || p.x > cx + hw || p.y < cy - hh || p.y > cy + hh) continue

      // Направление тяги поворачивается вместе с родителем: поле на вращающейся
      // платформе должно дуть туда, куда платформа смотрит.
      const [dx, dy] = ctx.dir(data.ax, data.ay)
      let ax = dx, ay = dy
      if (byMass) { const m = p.mass || 1; ax /= m; ay /= m }
      // Гашение показательное, а не вычитанием.
      //
      // Вычитание — явный шаг: при большом сопротивлении гасящая сила за такт
      // перелетает через ноль, и точка начинает трястись. Это известная поломка
      // самого исходника (около сорока и выше), и повторять её незачем: у нас
      // множитель за шаг равен exp(−damp·h), и он устойчив при любой величине.
      // При малых значениях оба способа совпадают, поэтому уже сделанное не
      // сдвигается.
      if (damp) {
        const keep = Math.exp(-damp * dt)
        ax += (p.vx * (keep - 1)) / dt
        ay += (p.vy * (keep - 1)) / dt
      }
      ctx.applyAccel(p, ax, ay)
    }
  },

  shapes(data, rt, ctx) {
    if (!data.show) return []
    const [cx, cy] = ctx ? ctx.place(data.x, data.y) : [data.x, data.y]
    const w = Math.abs(data.w), h = Math.abs(data.h)
    const x = cx - w / 2, y = cy - h / 2
    const out = [{
      k: 'rect', x, y, w, h,
      fill: data.color, opacity: 0.10,
      stroke: data.color, sw: 1.5, dash: '7 6',
    }]

    // Стрелки показывают, куда тянет. Их число зависит от размера области, а
    // не задано числом: у большого поля одна стрелка в середине не говорит
    // ничего о том, где оно кончается.
    const speed = Math.hypot(data.ax, data.ay)
    if (speed > 1) {
      const [dx, dy] = ctx ? ctx.dir(data.ax, data.ay) : [data.ax, data.ay]
      const nx = dx / speed, ny = dy / speed
      const step = 90
      const cols = Math.max(1, Math.min(6, Math.round(w / step)))
      const rows = Math.max(1, Math.min(6, Math.round(h / step)))
      const len = Math.min(34, Math.min(w, h) * 0.35)
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          const px = x + (w * (i + 0.5)) / cols
          const py = y + (h * (j + 0.5)) / rows
          const x2 = px + nx * len, y2 = py + ny * len
          out.push({ k: 'line', x1: px - nx * len, y1: py - ny * len, x2, y2, stroke: data.color, sw: 2, opacity: 0.55, cap: 'round' })
          // наконечник
          out.push({
            k: 'poly', closed: true, fill: data.color, opacity: 0.55,
            pts: [[x2, y2], [x2 - nx * 9 - ny * 5, y2 - ny * 9 + nx * 5], [x2 - nx * 9 + ny * 5, y2 - ny * 9 - nx * 5]],
          })
        }
      }
    } else if (data.damping) {
      // Поле без тяги, но с сопротивлением, стрелками не покажешь: оно никуда
      // не тянет. Помечаем штриховкой, иначе оно неотличимо от пустого места.
      const n = Math.max(2, Math.min(8, Math.round(w / 70)))
      for (let i = 1; i < n; i++) {
        const px = x + (w * i) / n
        out.push({ k: 'line', x1: px, y1: y, x2: px - h * 0.25, y2: y + h, stroke: data.color, sw: 1.5, opacity: 0.3 })
      }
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
        return [{ k: 'rect', ...r, fill: 'rgba(127,182,204,.15)', stroke: '#7fb6cc', sw: 2, dash: '6 6' }]
      },
      finish(draft) {
        if (!draft.a || !draft.b) return null
        const r = rectOf(draft)
        const base = { ...blank(), x: r.x + r.w / 2, y: r.y + r.h / 2 }
        // Рамка в один клик — промах, а не область: даём размер по умолчанию.
        return r.w < 12 || r.h < 12 ? base : { ...base, w: r.w, h: r.h }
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

    // Тянем за угол — противоположный стоит на месте: середина смещается на
    // половину того, на что подвинулась сторона.
    moveHandles(data, ids, dx, dy) {
      if (!ids.length) return
      const left = ids.some((i) => i === 0 || i === 3)
      const right = ids.some((i) => i === 1 || i === 2)
      const top = ids.some((i) => i === 0 || i === 1)
      const bottom = ids.some((i) => i === 2 || i === 3)
      if ((left && right) || (top && bottom)) { data.x += dx; data.y += dy; return }

      let w = data.w, h = data.h, sx = 0, sy = 0
      if (left) { w = data.w - dx; sx = dx / 2 }
      else if (right) { w = data.w + dx; sx = dx / 2 }
      if (top) { h = data.h - dy; sy = dy / 2 }
      else if (bottom) { h = data.h + dy; sy = dy / 2 }
      if (w < 12 || h < 12) return
      data.w = w; data.h = h; data.x += sx; data.y += sy
    },

    deleteHandles: () => false,

    props: () => [
      { key: 'ax', label: 'Pull sideways', type: 'range', min: -3000, max: 3000, step: 25, global: true },
      { key: 'ay', label: 'Pull up / down', type: 'range', min: -3000, max: 3000, step: 25, global: true },
      { key: 'byMass', label: 'Heavy things resist it', type: 'bool', global: true },
      { key: 'damping', label: 'Drag inside (1/s)', type: 'range', min: 0, max: 20, step: 0.1, global: true },
      { key: 'w', label: 'Width', type: 'number', min: 12, max: 12000, step: 1 },
      { key: 'h', label: 'Height', type: 'number', min: 12, max: 12000, step: 1 },
      { key: 'enabled', label: 'On', type: 'bool', global: true },
      { key: 'geomOnly', label: 'Only moves solid bodies, not balls', type: 'bool', global: true },
      { key: 'signal', label: 'Switched by signal', type: 'text' },
      { key: 'invert', label: 'On while the signal is off', type: 'bool' },
      { key: 'show', label: 'Draw it', type: 'bool' },
      { key: 'color', label: 'Color', type: 'color' },
    ],
  },
})

const blank = () => ({
  x: 0, y: 0, w: 300, h: 200, ax: 0, ay: -900,
  byMass: false, damping: 0, signal: '', invert: false, show: true, color: '#7fb6cc',
})

function rectOf(draft) {
  const { a, b } = draft
  return {
    x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y),
  }
}
