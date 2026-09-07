import { defineEntity } from '../../core/registry.js'
import { LAYERS } from '../../core/globals.js'

// Подпись: текст прямо в уровне. Табличка у входа, стрелка «сюда», подсказка на
// стене, ворчание строителя.
//
// Ни во что не вмешивается: тел не заводит, ни с чем не сталкивается, на прогон
// не влияет. Уровень без неё пройдётся так же — но пройдётся вслепую.
//
// ПОЧЕМУ ОБВОДКА ВКЛЮЧЕНА ПО УМОЛЧАНИЮ
//
// Подпись почти всегда лежит поверх картинки, а картинка бывает какой угодно.
// Текст без обводки на ней читается через раз: где фон светлый — пропадает.
// Автор может её выключить, но начинать надо с читаемого.
//
// ПОЧЕМУ СТРОКИ РАЗДЕЛЯЕТ САМА СУЩНОСТЬ
//
// В SVG перенос строки не работает: <text> рисует всё в одну линию, сколько бы
// переводов строки в нём ни было. Поэтому каждая строка — своя фигура, а высота
// строки считается от размера шрифта.

const LINE = 1.25   // высота строки в долях размера шрифта

export default defineEntity({
  type: 'label',
  title: 'Label',
  z: LAYERS.midground + 5,
  icon: '<svg viewBox="0 0 24 24"><path d="M5 4h14M12 4v16M9 20h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',

  defaults: () => ({
    x: 0, y: 0,
    text: 'Text',
    size: 28,
    align: 'middle',      // start | middle | end
    rot: 0,
    color: '#f2ead8',
    outline: '#1b1710',   // пустая строка — без обводки
    depth: LAYERS.midground + 5,
  }),

  shapes(data, rt, ctx) {
    const [x, y] = ctx ? ctx.place(data.x, data.y) : [data.x, data.y]
    const rot = (data.rot || 0) + (ctx?.angle || 0) * 180 / Math.PI
    const size = data.size || 28
    const lines = String(data.text ?? '').split('\n')
    // Первая строка сдвинута вверх на половину блока: точка привязки — середина
    // подписи, а не её верх. Иначе многострочная табличка уезжает вниз от места,
    // куда её поставили.
    const top = y - ((lines.length - 1) * size * LINE) / 2

    return lines.map((line, i) => ({
      k: 'text',
      x, y: top + i * size * LINE,
      text: line,
      size,
      anchor: data.align || 'middle',
      fill: data.color,
      stroke: data.outline || undefined,
      sw: Math.max(2, size * 0.12),
      rot,
      layer: data.depth ?? (LAYERS.midground + 5),
    }))
  },

  editor: {
    create: {
      start: () => ({ x: 0, y: 0, ready: false }),
      click(draft, pt) { draft.x = pt.x; draft.y = pt.y; draft.ready = true; return 'done' },
      move(draft, pt) { draft.x = pt.x; draft.y = pt.y },
      shapes: (draft) => [{
        k: 'text', x: draft.x, y: draft.y, text: 'Text', size: 28,
        anchor: 'middle', fill: '#f2ead8', stroke: '#1b1710', sw: 3,
      }],
      finish: (draft) => (draft.ready ? { ...blank(), x: draft.x, y: draft.y } : null),
    },

    // Размер подписи считаем от шрифта и длины строк: точных обводов текста без
    // измерения не получить, а рамка нужна лишь чтобы её было чем выделить.
    bounds(data) {
      const size = data.size || 28
      const lines = String(data.text ?? '').split('\n')
      const w = Math.max(1, ...lines.map((l) => l.length)) * size * 0.55
      const h = lines.length * size * LINE
      const dx = data.align === 'start' ? 0 : data.align === 'end' ? -w : -w / 2
      return { x: data.x + dx, y: data.y - h / 2, w, h }
    },

    hit(data, pt) {
      const b = this.bounds(data)
      return pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h
    },

    move(data, dx, dy) { data.x += dx; data.y += dy },
    handles: (data) => [{ id: 0, x: data.x, y: data.y }],
    moveHandles(data, ids, dx, dy) { if (ids.length) { data.x += dx; data.y += dy } },
    deleteHandles: () => false,

    props: () => [
      { key: 'text', label: 'Text (one line per row)', type: 'text' },
      { key: 'size', label: 'Size', type: 'range', min: 8, max: 200, step: 1 },
      {
        key: 'align', label: 'Alignment', type: 'select',
        options: [
          { value: 'start', label: 'Left of the point' },
          { value: 'middle', label: 'Centred on it' },
          { value: 'end', label: 'Right of the point' },
        ],
      },
      { key: 'rot', label: 'Rotation, °', type: 'range', min: -180, max: 180, step: 1 },
      {
        key: 'depth',
        label: 'Depth (behind ← 0 → in front)',
        type: 'range',
        min: LAYERS.background - 20,
        max: LAYERS.overlay,
        step: 1,
      },
      { key: 'color', label: 'Text', type: 'color' },
      { key: 'outline', label: 'Outline', type: 'color' },
    ],
  },
})

const blank = () => ({
  x: 0, y: 0, text: 'Text', size: 28, align: 'middle', rot: 0,
  color: '#f2ead8', outline: '#1b1710', depth: LAYERS.midground + 5,
})
