import { defineEntity } from '../../core/registry.js'
import { LAYERS } from '../../core/globals.js'

// Табличка: длинный текст, который раскрывается по подходу.
//
// ЧЕМ ОТЛИЧАЕТСЯ ОТ ПОДПИСИ
//
// Подпись коротка и висит в мире всегда: «сюда», «чат-комната №5». Табличка —
// это несколько предложений, и висеть всегда они не могут: в наборах, ради
// которых это сделано, у таблички в среднем пять строк по шестьдесят знаков, а
// в пределе двадцать три. Написать такое прямо в уровне — не показать
// содержимое, а завалить им экран.
//
// Поэтому у таблички два состояния. В покое её не видно вовсе — на месте стоит
// картинка указателя, обычная и отдельная. Подвёл указатель — раскрылась.
//
// ПОЧЕМУ ПО УКАЗАТЕЛЮ, А НЕ ПО БЛИЗОСТИ ШАРА
//
// В исходнике текст показывается, когда рядом оказываются шары. Так можно, но
// это значило бы спрашивать у мира, что за тело подошло, а сущность про чужие
// виды знать не должна. Указатель же в фасаде уже есть и принадлежит игроку —
// а читает табличку именно он, а не шар.
//
// В редакторе видно и область, и сам текст: автор правит его вслепую, если
// показывать только по наведению, которого в редакторе нет.

const LINE = 1.3     // высота строки в долях размера шрифта
const PAD = 14

const linesOf = (data) => String(data.text ?? '').split('\n')

// Размер щита. Меряем по числу знаков: точных обводов текста без измерения не
// получить, а нам нужна рамка, а не типографика.
function panelSize(data) {
  const lines = linesOf(data)
  const size = data.size || 22
  return {
    w: Math.max(80, Math.max(...lines.map((l) => l.length), 1) * size * 0.54) + PAD * 2,
    h: lines.length * size * LINE + PAD * 2,
    size,
    lines,
  }
}

export default defineEntity({
  type: 'sign',
  title: 'Signpost',
  z: LAYERS.overlay - 5,
  icon: '<svg viewBox="0 0 24 24"><path d="M4 4h13l3 3.5L17 11H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 11v9M6 20h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',

  defaults: () => ({
    x: 0, y: 0,
    r: 90,              // на каком расстоянии раскрывается
    text: 'Sign',
    size: 22,
    color: '#f2ead8',
    panel: '#241f18',
    edge: '#8a7a5c',
    depth: LAYERS.overlay - 5,
  }),

  shapes(data, rt, ctx) {
    const [x, y] = ctx ? ctx.place(data.x, data.y) : [data.x, data.y]
    const editing = !rt          // в редакторе рантайма нет — контракт это обещает
    const p = ctx?.pointer
    const near = !!p && Math.hypot(p.x - x, p.y - y) <= data.r

    if (!editing && !near) return []

    const { w, h, size, lines } = panelSize(data)
    // Щит встаёт над табличкой и не вылезает за уровень: текст, наполовину
    // ушедший за край, читается хуже, чем сдвинутый.
    const b = ctx?.bounds
    let px = x - w / 2
    let py = y - data.r - h - 10
    if (b) {
      px = Math.max(b.x + 8, Math.min(b.x + b.w - w - 8, px))
      py = Math.max(b.y + 8, py)
    }

    const layer = data.depth ?? (LAYERS.overlay - 5)
    const out = [
      {
        k: 'rect', layer,
        x: px, y: py, w, h,
        fill: data.panel, opacity: editing ? 0.6 : 0.94,
        stroke: data.edge, sw: 2,
      },
    ]
    lines.forEach((line, i) => {
      out.push({
        k: 'text', layer,
        x: px + PAD, y: py + PAD + size * (i + 0.8),
        text: line, size,
        anchor: 'start',
        fill: data.color,
      })
    })
    // Область раскрытия — только для автора: в игре её видеть незачем, там
    // подсказка — сама картинка указателя.
    if (editing) {
      out.push({
        k: 'circle', layer,
        x, y, r: data.r,
        fill: 'none', stroke: data.edge, sw: 1.5, dash: '7 7', opacity: 0.7,
      })
    }
    return out
  },

  editor: {
    create: {
      start: () => ({ x: 0, y: 0, ready: false }),
      click(draft, pt) { draft.x = pt.x; draft.y = pt.y; draft.ready = true; return 'done' },
      move(draft, pt) { draft.x = pt.x; draft.y = pt.y },
      shapes: (draft) => [{
        k: 'circle', x: draft.x, y: draft.y, r: 90,
        fill: 'none', stroke: '#8a7a5c', sw: 2, dash: '6 6',
      }],
      finish: (draft) => (draft.ready ? { ...blank(), x: draft.x, y: draft.y } : null),
    },

    // Ловим за область раскрытия, а не за щит: щит в редакторе может уехать к
    // краю уровня и оказаться далеко от самой таблички.
    bounds: (data) => ({ x: data.x - data.r, y: data.y - data.r, w: data.r * 2, h: data.r * 2 }),
    hit: (data, pt) => Math.hypot(pt.x - data.x, pt.y - data.y) <= data.r,
    move(data, dx, dy) { data.x += dx; data.y += dy },
    handles: (data) => [{ id: 0, x: data.x, y: data.y }],
    moveHandles(data, ids, dx, dy) { if (ids.length) { data.x += dx; data.y += dy } },
    deleteHandles: () => false,

    props: () => [
      { key: 'text', label: 'Text (one line per row)', type: 'text' },
      { key: 'r', label: 'Opens within', type: 'range', min: 20, max: 600, step: 5 },
      { key: 'size', label: 'Size', type: 'range', min: 8, max: 80, step: 1 },
      { key: 'color', label: 'Text', type: 'color' },
      { key: 'panel', label: 'Board', type: 'color' },
      { key: 'edge', label: 'Border', type: 'color' },
      {
        key: 'depth',
        label: 'Depth (behind ← 0 → in front)',
        type: 'range',
        min: LAYERS.background - 20,
        max: LAYERS.overlay,
        step: 1,
      },
    ],
  },
})

const blank = () => ({
  x: 0, y: 0, r: 90, text: 'Sign', size: 22,
  color: '#f2ead8', panel: '#241f18', edge: '#8a7a5c', depth: LAYERS.overlay - 5,
})
