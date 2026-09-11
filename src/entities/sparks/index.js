import { defineEntity } from '../../core/registry.js'
import { LAYERS } from '../../core/globals.js'

// Частицы: искры, дым, пузыри, падающие листья.
//
// Ни во что не вмешиваются. Тел не заводят, ни с чем не сталкиваются, на прогон
// не влияют — это украшение, и хорошо, что украшение.
//
// СЧИТАЮТСЯ ИЗ ВРЕМЕНИ, А НЕ НАКАПЛИВАЮТСЯ
//
// Обычно частицы — это состояние: список живых, у каждой скорость, каждый кадр
// всех сдвинуть, отжившие убрать, новые родить. Здесь иначе: положение частицы
// номер i в момент t считается формулой. Состояния нет вовсе.
//
// Это даёт три вещи, каждая из которых дороже сэкономленных строк.
//
// Отрисовка остаётся ЧИСТОЙ. shapes() обязана быть чистой — она зовётся и в
// игре, и в редакторе, где мира нет. Накапливаемым частицам понадобился бы шаг
// в update, то есть они стали бы частью прогона.
//
// Поток случайности мира не трогается. Случайность у частицы своя, выведенная
// из её номера: одна и та же частица всегда получает одни и те же числа. Возьми
// они числа из общего потока — сдвинули бы всё, что берёт их после, и картинка
// начала бы влиять на игру.
//
// И перемотка бесплатна. Повтор прыгает во времени назад и вперёд; накопленным
// частицам пришлось бы досчитывать историю, а формуле — нет.

// Случайность из номера: тот же номер — те же числа. Обычный целочисленный
// перемешиватель, важна не его качественность, а повторяемость.
function rand(i, salt) {
  let h = (i * 374761393 + salt * 668265263) | 0
  h = (h ^ (h >>> 13)) * 1274126177 | 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
const lerp = (a, b, k) => a + (b - a) * k

// Где частица со скоростью v и ускорением a через время t, если среда её
// тормозит с коэффициентом k. Без затухания это обычная баллистика; с ним —
// то же самое, но скорость экспоненциально сходится к предельной.
function travel(v, a, k, t) {
  if (!k) return v * t + (a * t * t) / 2
  const term = a / k
  return (v - term) * (1 - Math.exp(-k * t)) / k + term * t
}

// Скорость в тот же момент — производная пути, а не разность двух положений.
// Разностью было бы проще, но она врёт на концах жизни и шумит при малом шаге,
// а нужна она для поворота картинки: дрожащий угол виден сразу.
function speedAt(v, a, k, t) {
  if (!k) return v + a * t
  const term = a / k
  return (v - term) * Math.exp(-k * t) + term
}

export default defineEntity({
  type: 'sparks',
  title: 'Particles',
  z: LAYERS.midground + 2,
  icon: '<svg viewBox="0 0 24 24"><circle cx="7" cy="15" r="2" fill="currentColor"/><circle cx="14" cy="9" r="2.5" fill="currentColor" opacity=".7"/><circle cx="18" cy="17" r="1.5" fill="currentColor" opacity=".5"/><circle cx="11" cy="4" r="1.2" fill="currentColor" opacity=".4"/></svg>',

  defaults: () => ({
    x: 0, y: 0,          // середина области рождения
    w: 0, h: 0,          // её размер; нули — все частицы из одной точки
    srcs: [],            // картинки; частица берёт одну по своему номеру
    size: 32,            // размер картинки в пикселях, на который умножается масштаб
    count: 12,           // сколько живёт одновременно
    lifeMin: 2, lifeMax: 3,
    speedMin: 40, speedMax: 90,
    dir: -90, spread: 20,   // куда лететь и насколько вразнобой, градусы
    ax: 0, ay: 0,        // ускорение, px/с²
    drag: 0,             // сопротивление, 1/с
    scaleMin: 0.5, scaleMax: 1,
    finalScale: -1,      // размер к концу жизни; отрицательный — не меняется
    rotMin: 0, rotMax: 0,
    // Повернуть картинку по движению. Тогда rotMin/rotMax становятся поправкой
    // к этому углу, а не самим углом: у капли, летящей вбок, картинка нарисована
    // остриём вверх, и её надо довернуть.
    directed: false,
    // Складывающее наложение: цвета не заменяют фон, а прибавляются к нему.
    // Так рисуют свечение — искры, огонь, «зззз» у спящих.
    additive: false,
    spinMin: 0, spinMax: 0,  // оборотов в секунду
    fade: true,          // угасать к концу жизни
    opacity: 1,
    depth: LAYERS.midground + 2,
  }),

  shapes(data, rt, ctx) {
    const srcs = data.srcs || []
    const count = Math.max(0, Math.min(400, data.count | 0))
    if (!srcs.length || !count) return []

    const t = ctx?.time || 0
    const [cx, cy] = ctx ? ctx.place(data.x, data.y) : [data.x, data.y]
    const layer = data.depth ?? (LAYERS.midground + 2)
    const out = []

    for (let i = 0; i < count; i++) {
      const life = lerp(data.lifeMin, data.lifeMax, rand(i, 1)) || 1
      // Рождения разнесены по кругу жизни: иначе все частицы вспыхнули бы и
      // погасли разом, и вместо струи вышло бы мигание.
      const age = (t + (life * i) / count) % life
      const k = age / life

      const dir = (data.dir + (rand(i, 2) * 2 - 1) * data.spread) * Math.PI / 180
      const speed = lerp(data.speedMin, data.speedMax, rand(i, 3))
      const drag = data.drag || 0
      const x = cx + (rand(i, 4) - 0.5) * (data.w || 0)
        + travel(Math.cos(dir) * speed, data.ax || 0, drag, age)
      const y = cy + (rand(i, 5) - 0.5) * (data.h || 0)
        + travel(Math.sin(dir) * speed, data.ay || 0, drag, age)

      const base = lerp(data.scaleMin, data.scaleMax, rand(i, 6))
      const scale = data.finalScale >= 0 ? lerp(base, data.finalScale, k) : base
      const size = (data.size || 32) * scale
      if (size < 0.5) continue

      const spin = lerp(data.spinMin, data.spinMax, rand(i, 7))
      let rot = lerp(data.rotMin, data.rotMax, rand(i, 8)) + spin * 360 * age
      if (data.directed) {
        const vx = speedAt(Math.cos(dir) * speed, data.ax || 0, drag, age)
        const vy = speedAt(Math.sin(dir) * speed, data.ay || 0, drag, age)
        // Стоящая частица направления не имеет, и брать угол от нулей значило
        // бы разворачивать её в ноль на ровном месте.
        if (vx || vy) rot += Math.atan2(vy, vx) * 180 / Math.PI
      }

      out.push({
        k: 'image',
        layer,
        src: srcs[Math.floor(rand(i, 9) * srcs.length) % srcs.length],
        x: x - size / 2, y: y - size / 2, w: size, h: size,
        rot,
        blend: data.additive ? 'plus-lighter' : undefined,
        opacity: (data.opacity ?? 1) * (data.fade ? Math.max(0, 1 - k) : 1),
      })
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
        return [{ k: 'rect', ...r, fill: 'rgba(232,196,106,.12)', stroke: '#e8c46a', sw: 2, dash: '5 6' }]
      },
      finish(draft) {
        if (!draft.a || !draft.b) return null
        const r = rectOf(draft)
        return { ...blank(), x: r.x + r.w / 2, y: r.y + r.h / 2, w: r.w, h: r.h }
      },
    },

    // Область рождения бывает точкой, поэтому у рамки есть наименьший размер:
    // иначе излучатель нечем было бы взять.
    bounds: (data) => ({
      x: data.x - Math.max(20, Math.abs(data.w) / 2),
      y: data.y - Math.max(20, Math.abs(data.h) / 2),
      w: Math.max(40, Math.abs(data.w)),
      h: Math.max(40, Math.abs(data.h)),
    }),
    hit(data, pt) {
      const b = this.bounds(data)
      return pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h
    },
    move(data, dx, dy) { data.x += dx; data.y += dy },
    handles: (data) => [{ id: 0, x: data.x, y: data.y }],
    moveHandles(data, ids, dx, dy) { if (ids.length) { data.x += dx; data.y += dy } },
    deleteHandles: () => false,

    props: () => [
      { key: 'srcs', label: 'Pictures', type: 'media-list' },
      { key: 'directed', label: 'Turn along the motion', type: 'bool', global: true },
      { key: 'additive', label: 'Add to what is behind (glow)', type: 'bool', global: true },
      { key: 'count', label: 'How many at once', type: 'range', min: 0, max: 200, step: 1 },
      { key: 'size', label: 'Picture size, px', type: 'number', min: 1, max: 2000, step: 1 },
      { key: 'lifeMin', label: 'Life, shortest', type: 'range', min: 0.1, max: 30, step: 0.1 },
      { key: 'lifeMax', label: 'Life, longest', type: 'range', min: 0.1, max: 30, step: 0.1 },
      { key: 'dir', label: 'Direction, °', type: 'range', min: -180, max: 180, step: 1 },
      { key: 'spread', label: 'Spread, °', type: 'range', min: 0, max: 180, step: 1 },
      { key: 'speedMin', label: 'Speed, slowest', type: 'range', min: 0, max: 1200, step: 5 },
      { key: 'speedMax', label: 'Speed, fastest', type: 'range', min: 0, max: 1200, step: 5 },
      { key: 'ax', label: 'Drift sideways', type: 'range', min: -2000, max: 2000, step: 10 },
      { key: 'ay', label: 'Drift up / down', type: 'range', min: -2000, max: 2000, step: 10 },
      { key: 'drag', label: 'Drag, 1/s', type: 'range', min: 0, max: 10, step: 0.1 },
      { key: 'scaleMin', label: 'Size, smallest', type: 'range', min: 0.05, max: 8, step: 0.05 },
      { key: 'scaleMax', label: 'Size, largest', type: 'range', min: 0.05, max: 8, step: 0.05 },
      { key: 'finalScale', label: 'Size at the end (−1 = unchanged)', type: 'range', min: -1, max: 8, step: 0.05 },
      { key: 'rotMin', label: 'Initial turn, from °', type: 'range', min: -180, max: 180, step: 5 },
      { key: 'rotMax', label: 'Initial turn, to °', type: 'range', min: -180, max: 180, step: 5 },
      { key: 'spinMin', label: 'Spin, slowest (turns/s)', type: 'range', min: -8, max: 8, step: 0.1 },
      { key: 'spinMax', label: 'Spin, fastest', type: 'range', min: -8, max: 8, step: 0.1 },
      { key: 'fade', label: 'Fade out', type: 'bool' },
      { key: 'opacity', label: 'Opacity', type: 'range', min: 0, max: 1, step: 0.05 },
      { key: 'w', label: 'Birth area width', type: 'number', min: 0, max: 20000, step: 10 },
      { key: 'h', label: 'Birth area height', type: 'number', min: 0, max: 20000, step: 10 },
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
  x: 0, y: 0, w: 0, h: 0, srcs: [], size: 32, count: 12,
  lifeMin: 2, lifeMax: 3, speedMin: 40, speedMax: 90,
  dir: -90, spread: 20, ax: 0, ay: 0, drag: 0,
  scaleMin: 0.5, scaleMax: 1, finalScale: -1,
  rotMin: 0, rotMax: 0, spinMin: 0, spinMax: 0,
  fade: true, opacity: 1, depth: LAYERS.midground + 2,
})

function rectOf(draft) {
  const { a, b } = draft
  return {
    x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y),
  }
}
