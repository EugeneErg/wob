import { defineEntity } from '../../core/registry.js'
import { LAYERS, EVENTS } from '../../core/globals.js'

// Замок: область, которая держит сигнал, пока в ней находится её ключ.
//
// ПОЧЕМУ СЛОВО, А НЕ ССЫЛКА
//
// Замок ждёт не «вот это тело», а слово. Родством связать их нельзя по смыслу:
// родство значит «я вожу тебя за собой», а замок ключ не возит — прицепи
// ракету к замку, и она поедет за ним; прицепи замок к ракете, и он улетит
// вместе с ней.
//
// Слово даёт «любой из» даром: три ракеты с одним словом откроют один замок, и
// перечислять их не надо. Это уже язык проекта — сигнал соединяет поле с
// выключателем именно словом, и ни одна сторона не знает другую. Замок с
// ключом та же пара, только в обратную сторону.
//
// ПУСТОЙ КЛЮЧ
//
// Ждёт любой прицепленный шар. Этим одна и та же сущность закрывает и целевую
// высоту чужого формата — там замок просто широкий, тонкий и невидимый, — и
// касание названного тела.
//
// ЗАДЕРЖКА
//
// Часть условия, а не украшение: в чужом наборе ракете дают две секунды
// улететь из вида, прежде чем уровень закончится.

const blank = () => ({
  x: 0, y: 0, w: 200, h: 60,
  key: '',        // чьё слово ждём; пусто — любой прицепленный шар
  invert: false,  // наоборот: держит, пока ключа внутри НЕТ
  delay: 0,       // сколько держаться, прежде чем поднять сигнал
  signal: '',
  counts: false,  // засчитывать ли шаг к цели уровня
  show: false,    // видно ли в игре
  color: '#c9a227',
})

const box = (data) => ({
  x: data.x - Math.abs(data.w) / 2,
  y: data.y - Math.abs(data.h) / 2,
  w: Math.abs(data.w),
  h: Math.abs(data.h),
})

export default defineEntity({
  type: 'lock',
  title: 'Lock',
  z: LAYERS.overlay - 20,
  icon: '<svg viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg>',

  defaults: blank,

  spawn: () => ({ held: 0, open: false }),

  update(rt, ctx, dt, data) {
    const b = box(data)
    const [bx, by] = ctx.place(b.x, b.y)
    const want = ctx.keyOf(data.key)

    // Ключ внутри? Безымянный замок ждёт любого прицепленного: прицепленность
    // и есть признак «это часть постройки», а не пролетающий мимо шар.
    const found = ctx.query((p) => {
      if (want ? p.key !== want : !p.attachable) return false

      return p.x >= bx && p.x <= bx + b.w && p.y >= by && p.y <= by + b.h
    }).length > 0

    // Наоборот: замок держит, пока ключа НЕТ. Тем же полем выражается
    // «пока здесь ничего не осталось» — условие, которое иначе потребовало бы
    // своей сущности, а по сути это тот же замок, прочитанный с другой
    // стороны.
    const ok = data.invert ? !found : found

    rt.held = ok ? rt.held + dt : 0
    const open = ok && rt.held >= (data.delay || 0)

    // Сигнал выставляется каждый тик: он состояние, а не событие, и тот, кто
    // его читает, должен видеть «заперт» с первого кадра, а не с первой
    // перемены.
    if (data.signal) ctx.setSignal(data.signal, open)

    if (open === rt.open) return

    rt.open = open

    // Засчитать шаг к цели — тот же путь, которым это делает лунка. Ничего
    // отдельного «уровень кончился» не нужно: цель считается шагами, и уровень
    // с целью в один шаг кончается, когда замок открылся.
    //
    // Шаг снимается обратно, если ключ ушёл: замок держит условие, а не
    // отмечает событие. Иначе один и тот же ключ, поёрзав, насчитал бы
    // сколько угодно.
    if (data.counts) ctx.emit(EVENTS.progress, { delta: open ? 1 : -1 })
  },

  shapes: (data, rt) => (data.show ? frame(data, rt?.open) : []),

  editor: {
    create: {
      start: () => ({ x: 0, y: 0, w: 0, h: 0, ready: false }),
      down(draft, pt) { draft.x = pt.x; draft.y = pt.y },
      move(draft, pt) { draft.w = pt.x - draft.x; draft.h = pt.y - draft.y; draft.ready = true },
      up: () => 'done',
      shapes: (draft) => frame({ ...blank(), x: draft.x + draft.w / 2, y: draft.y + draft.h / 2, w: draft.w, h: draft.h }, false),
      finish: (draft) => (draft.ready && Math.abs(draft.w) > 8 && Math.abs(draft.h) > 8
        ? { ...blank(), x: draft.x + draft.w / 2, y: draft.y + draft.h / 2, w: Math.abs(draft.w), h: Math.abs(draft.h) }
        : null),
    },
    shapes: (data) => frame(data, false),
    bounds: box,
    hit: (data, pt) => {
      const b = box(data)

      return pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h
    },
    move(data, dx, dy) { data.x += dx; data.y += dy },
    handles: (data) => [{ id: 0, x: data.x, y: data.y }],
    moveHandles(data, ids, dx, dy) { if (ids.length) { data.x += dx; data.y += dy } },
    deleteHandles: () => false,
    props: () => [
      { key: 'key', label: 'Key word (empty — any built ball)', type: 'text' },
      { key: 'invert', label: 'The other way round: open while the key is NOT inside', type: 'bool' },
      { key: 'delay', label: 'Hold for, s', type: 'number', min: 0, max: 60, step: 0.1 },
      { key: 'signal', label: 'Raises signal', type: 'text' },
      { key: 'counts', label: 'Counts towards the level goal', type: 'bool' },
      { key: 'w', label: 'Width', type: 'number', min: 8, max: 8000, step: 1 },
      { key: 'h', label: 'Height', type: 'number', min: 8, max: 8000, step: 1 },
      { key: 'show', label: 'Visible in play', type: 'bool' },
      { key: 'color', label: 'Color', type: 'color' },
    ],
    note: 'Holds its signal while its key is inside. Empty key waits for any ball that is part of a structure.',
  },
})

const frame = (data, open) => {
  const b = box(data)

  return [{
    k: 'rect', x: b.x, y: b.y, w: b.w, h: b.h,
    fill: open ? 'rgba(200,170,90,.18)' : 'none',
    stroke: data.color, sw: 2, dash: '8 6',
  }]
}
