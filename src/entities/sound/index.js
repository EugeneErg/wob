import { defineEntity } from '../../core/registry.js'
import { LAYERS } from '../../core/globals.js'

// Звук: музыка уровня, гул машины, шум воды.
//
// Ни во что не вмешивается. Тел не заводит, на прогон не влияет, в отпечаток
// содержимого попадает как любая другая сущность — но заменить дорожку значит
// изменить уровень, и это честно.
//
// НЕ «СЫГРАТЬ», А «ДОЛЖНО ЗВУЧАТЬ»
//
// Сущность не запускает звук и не знает, играет ли он уже. Каждый кадр она
// объявляет, что должно быть слышно сейчас, а сверяет объявленное с
// действительностью проигрыватель (core/audio.js).
//
// Из этого бесплатно получается всё сложное. Пауза объявляет пустой список —
// тишина. Перемотка на середину объявляет то, что звучит в середине. Повтор на
// удвоенной скорости объявляет то же, что и обычный. Ни одного особого случая,
// хотя каждый из них по событиям пришлось бы разбирать отдельно.

export default defineEntity({
  type: 'sound',
  title: 'Sound',
  z: LAYERS.overlay,
  icon: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M17 8a6 6 0 0 1 0 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',

  defaults: () => ({
    x: 0, y: 0,
    src: '',            // ссылка на звуковой файл
    volume: 0.7,
    loop: true,
    signal: '',         // звучит по сигналу; пусто — звучит всегда
    invert: false,      // звучит, пока сигнала нет
    show: true,
    color: '#8fb36a',
  }),

  update(rt, ctx, dt, data) {
    if (!data.src) return
    const on = data.signal ? (!!ctx.signal(data.signal) !== !!data.invert) : true
    if (!on) return
    ctx.sound({ src: data.src, volume: data.volume ?? 1, loop: data.loop !== false })
  },

  // Значок нужен автору, а не игроку: звук не виден, и без метки его нечем
  // взять и негде увидеть, что он на уровне вообще есть.
  shapes(data, rt, ctx) {
    if (!data.show) return []
    const [x, y] = ctx ? ctx.place(data.x, data.y) : [data.x, data.y]
    const silent = !data.src
    const out = [
      { k: 'circle', layer: LAYERS.overlay, x, y, r: 16, fill: 'none', stroke: data.color, sw: 2, opacity: silent ? 0.4 : 0.9 },
      { k: 'poly', layer: LAYERS.overlay, closed: true, fill: data.color, opacity: silent ? 0.4 : 0.9,
        pts: [[x - 7, y - 4], [x - 3, y - 4], [x + 2, y - 9], [x + 2, y + 9], [x - 3, y + 4], [x - 7, y + 4]] },
    ]
    if (silent) {
      out.push({ k: 'line', layer: LAYERS.overlay, x1: x - 12, y1: y - 12, x2: x + 12, y2: y + 12, stroke: data.color, sw: 2, opacity: 0.7 })
    }
    return out
  },

  editor: {
    create: {
      start: () => ({ x: 0, y: 0, ready: false }),
      click(draft, pt) { draft.x = pt.x; draft.y = pt.y; draft.ready = true; return 'done' },
      move(draft, pt) { draft.x = pt.x; draft.y = pt.y },
      shapes: (draft) => [{ k: 'circle', x: draft.x, y: draft.y, r: 16, fill: 'none', stroke: '#8fb36a', sw: 2, dash: '5 5' }],
      finish: (draft) => (draft.ready ? { ...blank(), x: draft.x, y: draft.y } : null),
    },
    bounds: (data) => ({ x: data.x - 18, y: data.y - 18, w: 36, h: 36 }),
    hit: (data, pt) => Math.hypot(pt.x - data.x, pt.y - data.y) <= 20,
    move(data, dx, dy) { data.x += dx; data.y += dy },
    handles: (data) => [{ id: 0, x: data.x, y: data.y }],
    moveHandles(data, ids, dx, dy) { if (ids.length) { data.x += dx; data.y += dy } },
    deleteHandles: () => false,
    props: () => [
      { key: 'src', label: 'Sound', type: 'media' },
      { key: 'volume', label: 'Volume', type: 'range', min: 0, max: 1, step: 0.05 },
      { key: 'loop', label: 'Repeat', type: 'bool' },
      { key: 'signal', label: 'Sounds while this signal is on', type: 'text' },
      { key: 'invert', label: 'Sounds while it is off', type: 'bool' },
      { key: 'show', label: 'Show the marker', type: 'bool' },
      { key: 'color', label: 'Color', type: 'color' },
    ],
  },
})

const blank = () => ({
  x: 0, y: 0, src: '', volume: 0.7, loop: true,
  signal: '', invert: false, show: true, color: '#8fb36a',
})
