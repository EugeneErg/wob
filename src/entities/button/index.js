import { defineEntity } from '../../core/registry.js'
import { LAYERS, EVENTS } from '../../core/globals.js'

// Кнопка: картинка, по которой игрок щёлкает.
//
// ПОЧЕМУ ОНА ВСЁ-ТАКИ НУЖНА
//
// Однажды она уже была сделана и убрана: из пятнадцати кнопок чужого набора
// четырнадцать оказались устройством его меню, а меню у нас своё. Осталась
// одна — иконка MOM внутри уровня, — и вот она не меню, а прохождение:
// строишь башню из блоков, дотягиваешься до иконки, щёлкаешь, уровень пройден.
//
// Того, ради чего её вернули, у прежней не было: она включается сигналом. Пока
// башня не дотянулась, щёлкать нечего.
//
// КАК СОБИРАЕТСЯ УСЛОВИЕ
//
// Из двух готовых частей, и ни одна не знает другую:
//
//   замок у иконки, ключ «блок»  — держит сигнал, пока блок рядом;
//   кнопка, включённая тем сигналом — по нажатию засчитывает шаг к цели.
//
// «Дотянулся И щёлкнул» получается само, потому что это два разных вопроса, и
// задаёт их каждый своей сущности. Сводить их в одно поле «И/ИЛИ» было бы тем
// же, от чего мы ушли с начинкой.

const blank = () => ({
  x: 0, y: 0, w: 120, h: 120,
  up: '',           // картинка в покое
  over: '',         // картинка под курсором; пусто — та же
  enabledBy: '',    // сигнал, включающий кнопку; пусто — нажимается всегда
  signal: '',       // что поднимать при нажатии
  latch: false,     // защёлка: щёлкает вместо того чтобы держать
  counts: false,    // нажатие засчитывает шаг к цели уровня
  depth: LAYERS.overlay - 10,
})

const box = (data) => ({
  x: data.x - Math.abs(data.w) / 2,
  y: data.y - Math.abs(data.h) / 2,
  w: Math.abs(data.w),
  h: Math.abs(data.h),
})

const inside = (data, pt) => {
  const b = box(data)

  return pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h
}

const live = (ctx, data) => !data.enabledBy || !!ctx.signal(data.enabledBy)

export default defineEntity({
  type: 'button',
  title: 'Button',
  z: LAYERS.overlay,
  icon: '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="10" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2" fill="currentColor"/></svg>',

  defaults: blank,

  spawn: () => ({ down: false, on: false, hover: false, ready: false, counted: false }),

  update(rt, ctx, dt, data) {
    rt.ready = live(ctx, data)
    rt.hover = rt.ready && !!ctx.pointer && inside(data, ctx.pointer)

    // Выключили, пока была нажата, — значит отпустили: держать сигнал от
    // кнопки, которой нет, было бы обещанием, что её ещё можно нажать.
    if (!rt.ready && rt.down) rt.down = false

    if (data.signal) ctx.setSignal(data.signal, data.latch ? rt.on : rt.down)

    // Шаг к цели — тем же путём, что у лунки и замка. Отдельного «уровень
    // кончился» не нужно: цель считается шагами.
    //
    // Один раз за нажатие и обратно не снимается: щелчок это событие, а не
    // удерживаемое условие. Разговор начался — назад его не забрать.
    if (data.counts && rt.on && !rt.counted) {
      rt.counted = true
      ctx.emit(EVENTS.progress, { delta: 1 })
    }
  },

  // Кнопка ловит нажатие раньше шаров: она нарисована поверх всего, и щелчок
  // по ней — щелчок по ней, а не попытка взять шар, который под ней оказался.
  pointer: {
    priority: 10,
    hit: (rt, ctx, pt, data) => (!!data.signal || !!data.counts) && live(ctx, data) && inside(data, pt),
    down(rt) { rt.down = true; rt.on = !rt.on },
    up(rt) { rt.down = false },
  },

  shapes(data, rt) {
    const src = (rt?.hover && data.over) || data.up
    if (!src) return []
    const b = box(data)

    return [{
      k: 'image', layer: data.depth, src, x: b.x, y: b.y, w: b.w, h: b.h, fit: 'none',
      // Выключенная кнопка бледнее: игрок должен видеть, что она есть и что
      // сейчас её нажать нельзя, — иначе он будет щёлкать и не понимать.
      opacity: rt && !rt.ready ? 0.4 : 1,
    }]
  },

  editor: {
    create: {
      start: () => ({ x: 0, y: 0, ready: false }),
      click(draft, pt) { draft.x = pt.x; draft.y = pt.y; draft.ready = true; return 'done' },
      move(draft, pt) { draft.x = pt.x; draft.y = pt.y },
      shapes: (draft) => outline(blank(), draft.x, draft.y),
      finish: (draft) => (draft.ready ? { ...blank(), x: draft.x, y: draft.y } : null),
    },
    // В игре видна картинка, рамка — только здесь: без картинки кнопку иначе
    // нельзя было бы ни найти, ни подвинуть.
    shapes: (data) => outline(data, data.x, data.y),
    bounds: (data) => box(data),
    hit: (data, pt) => inside(data, pt),
    move(data, dx, dy) { data.x += dx; data.y += dy },
    handles: (data) => [{ id: 0, x: data.x, y: data.y }],
    moveHandles(data, ids, dx, dy) { if (ids.length) { data.x += dx; data.y += dy } },
    deleteHandles: () => false,
    props: () => [
      { key: 'up', label: 'Picture', type: 'media' },
      { key: 'over', label: 'Picture under the cursor', type: 'media' },
      { key: 'w', label: 'Width', type: 'number', min: 8, max: 4000, step: 1 },
      { key: 'h', label: 'Height', type: 'number', min: 8, max: 4000, step: 1 },
      { key: 'enabledBy', label: 'Only works while this signal is on', type: 'text' },
      { key: 'signal', label: 'Raises signal', type: 'text' },
      { key: 'latch', label: 'Stays on until pressed again', type: 'bool' },
      { key: 'counts', label: 'A press counts towards the level goal', type: 'bool' },
      { key: 'depth', label: 'Depth', type: 'number', min: -1000, max: 1000, step: 1 },
    ],
    note: 'A press raises its signal and, if asked, counts a step towards the goal. '
      + 'Leave "only works while" empty and it works always; fill it in and the button waits for that signal.',
  },
})

const outline = (data, x, y) => {
  const b = box({ ...data, x, y })

  return [{ k: 'rect', x: b.x, y: b.y, w: b.w, h: b.h, fill: 'rgba(200,170,90,.10)', stroke: '#c9a227', sw: 2, dash: '6 4' }]
}
