import { defineEntity } from '../../core/registry.js'
import { LAYERS } from '../../core/globals.js'
import { sample, phase, tracksOf } from '../../core/anim.js'

// Картинка — декорация и ничего больше. Тел не заводит, ни с чем не
// сталкивается, на прогон не влияет.
//
// ЗАЧЕМ ОТДЕЛЬНАЯ СУЩНОСТЬ, А НЕ ПОЛЕ У ОСТАЛЬНЫХ
//
// Соблазн был приделать `sprite` к рельефу и объекту: у них уже есть форма, на
// которую картинку логично натянуть. Но в наборах, ради которых это затевалось,
// подавляющее большинство картинок ни к какому телу не привязано вовсе — это
// задники, кусты, трубы на стене, у которых нет и не должно быть физики. Поле у
// тела покрывает меньшую часть случаев и требует, чтобы под каждую декорацию
// заводили невидимое тело; отдельная сущность покрывает большую и не требует
// ничего.
//
// Обратный случай — картинка НА теле — этим не закрыт и закрывается родством:
// картинку привязывают к объекту, и она едет и крутится вместе с ним. Ради
// этого shapes() и считает всё через ctx.place и ctx.angle.
//
// ПОЧЕМУ СРАЗУ ЕСТЬ depth
//
// Слой у декорации — не украшение, а её главное свойство: задник обязан быть за
// конструкцией, а трава перед ней. Сущность с одним общим z годилась бы только
// для чего-то одного из двух.

const RAD = Math.PI / 180
const MIN = 8               // меньше этого картинку не ужать: пропадёт из-под курсора

const centerOf = (d) => [d.x + d.w / 2, d.y + d.h / 2]

// Поворот вектора на угол сущности. Пользуемся им в обе стороны: наружу — чтобы
// узнать, где углы лежат на самом деле, внутрь — чтобы понять, куда потащили.
function turn(dx, dy, deg) {
  if (!deg) return [dx, dy]
  const a = deg * RAD
  const c = Math.cos(a), s = Math.sin(a)
  return [dx * c - dy * s, dx * s + dy * c]
}

// Углы в мировых координатах, по часовой от левого верхнего.
function corners(d) {
  const [cx, cy] = centerOf(d)
  const hw = d.w / 2, hh = d.h / 2
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([lx, ly]) => {
    const [rx, ry] = turn(lx, ly, d.rot || 0)
    return [cx + rx, cy + ry]
  })
}

// Что анимация делает с картинкой в этот момент.
//
// ЗДЕСЬ ОСТАЛАСЬ ТОЛЬКО ОТРИСОВКА
//
// Переноса и поворота тут нет намеренно. Это движение, а движение в этом движке
// уже умеют трое — мотор, рельсы и дорожка, — и оно проходит через родство, то
// есть одинаково годится и телу, и рисунку. Четвёртый способ двигать, доступный
// одной лишь картинке, был бы способом сделать то же самое иначе.
//
// Масштаб и прозрачность через родство не провезти: кадр несёт положение и
// больше ничего. Они и остались — как свойства отрисовки, рядом с яркостью.
//
// Кадры хранятся строками «момент и все значения сразу» — так же, как у
// дорожки, и по той же причине: строку автор правит в инспекторе, а набор
// отдельных дорожек «по свойству» правится только редактором дорожек, которого
// нет. Раскладка строк в дорожки лежит в core/anim.js.
const DRAWN = ['sx', 'sy', 'alpha']

function animate(data, t) {
  if (!data.anim?.length) return null
  const at = phase(t, data.animDur, data.animLoop)
  const tr = tracksOf(data.anim, DRAWN)
  return {
    sx: sample(tr.sx, at) ?? 1,
    sy: sample(tr.sy, at) ?? 1,
    alpha: sample(tr.alpha, at),
  }
}

export default defineEntity({
  type: 'picture',
  title: 'Picture',
  z: LAYERS.background + 10,
  icon: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8.5" cy="10" r="1.8" fill="currentColor"/><path d="M4 17l5-5 4 4 3-2 4 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',

  defaults: () => ({
    x: 0, y: 0,
    w: 320, h: 200,
    rot: 0,           // градусы, вокруг середины
    opacity: 1,
    depth: LAYERS.background + 10,
    src: '',          // ссылка на загруженный файл
    // Несколько картинок на выбор: какая появится, решается при появлении.
    //
    // Нужно там, где одинаковых картинок много и одинаковость бросается в
    // глаза: след гибели в чужом наборе взят из двух-трёх пятен, и сорок
    // одинаковых клякс на полу выглядели бы штампом, а не побоищем.
    //
    // Пусто — картинка одна, та, что в `src`. Список не заменяет `src`, а
    // дополняет его: в редакторе видно определённое, а не «одну из».
    srcs: [],
    fit: 'none',      // 'none' — растянуть точно по рамке; иначе см. preserveAspectRatio
    // Размер одной плитки, если картинка замощает рамку, а не растягивается по
    // ней. Ноль — не замощает; тогда рамка и есть картинка.
    //
    // Замощение задано размером плитки, а не их числом, потому что по краю
    // рамки плитка почти всегда обрезана: в чужом наборе полоса помех — это
    // одна узкая картинка, повторённая пятьдесят раз, и последняя влезает
    // наполовину. Числом такое не выразишь, не соврав про ширину.
    tileW: 0, tileH: 0,
    tint: 1,          // яркость: 1 — как есть, 0 — силуэт
    flipX: false,
    flipY: false,
    // Покадровая анимация отрисовки: строка на момент. Пустой список — картинка
    // просто стоит. Двигать и крутить её умеет дорожка, к которой её привязали.
    anim: [],
    animDur: 2,
    animLoop: true,
  }),

  // Тел нет; spawn нужен только ради выбора картинки из нескольких.
  spawn(ctx, data) {
    // Случайное число берётся, ТОЛЬКО если выбирать есть из чего: поток
    // случайности общий на мир, и лишний вызов сдвинул бы всё, что тянут
    // после, — у соседнего шара поехала бы походка.
    const many = Array.isArray(data.srcs) && data.srcs.length > 1

    return { pick: many ? data.srcs[Math.floor(ctx.rng.range(0, data.srcs.length)) % data.srcs.length] : '' }
  },

  shapes(data, rt, ctx) {
    const a = animate(data, ctx?.time || 0)
    // Масштаб тянет картинку от середины: иначе она уползала бы вправо-вниз,
    // и качающийся лист уходил бы с ветки.
    const w = data.w * (a?.sx ?? 1)
    const h = data.h * (a?.sy ?? 1)
    // Возим середину, а не угол. Разницы нет, пока родитель только двигает, но
    // как только он ещё и крутит, угол уезжает по своей окружности, а картинка
    // всё равно поворачивается вокруг своей середины — и уползает с места.
    // Середина же остаётся там, куда её привёл поворот.
    const [cx, cy] = ctx
      ? ctx.place(data.x + data.w / 2, data.y + data.h / 2)
      : [data.x + data.w / 2, data.y + data.h / 2]
    const x = cx - w / 2
    const y = cy - h / 2
    const rot = (data.rot || 0) + (ctx?.angle || 0) / RAD
    const layer = data.depth ?? (LAYERS.background + 10)

    // Картинки ещё нет. Молча не рисовать нельзя: в редакторе сущность станет
    // невидимой и неубираемой — её не найти, чтобы удалить или задать файл.
    // В игре рамка тоже честнее пустоты: автор увидит, что забыл, а не будет
    // гадать, почему задник не появился.
    if (!data.src && !rt?.pick) {
      return [{
        k: 'rect', layer,
        x, y, w, h,
        fill: 'rgba(120,140,160,.10)', stroke: '#6d8496', sw: 2, dash: '8 6',
      }]
    }

    return [{
      k: 'image', layer,
      src: rt?.pick || data.src,
      x, y, w, h,
      rot,
      fit: data.fit || 'none',
      tileW: data.tileW || 0,
      tileH: data.tileH || 0,
      flipX: !!data.flipX,
      flipY: !!data.flipY,
      opacity: (data.opacity ?? 1) * (a?.alpha ?? 1),
      tint: data.tint ?? 1,
    }]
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
        return [{
          k: 'rect', x: r.x, y: r.y, w: r.w, h: r.h,
          fill: 'rgba(120,140,160,.15)', stroke: '#8fb0c6', sw: 2, dash: '6 6',
        }]
      },
      finish(draft) {
        if (!draft.a || !draft.b) return null
        const r = rectOf(draft)
        // Рамка в один клик — это не рамка, а промах. Даём разумный размер по
        // умолчанию вместо того, чтобы создавать невидимую полоску.
        if (r.w < MIN || r.h < MIN) {
          return { ...blank(), x: draft.a.x, y: draft.a.y }
        }
        return { ...blank(), x: r.x, y: r.y, w: r.w, h: r.h }
      },
    },

    bounds(data) {
      const pts = corners(data)
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
      const x = Math.min(...xs), y = Math.min(...ys)
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
    },

    hit(data, pt) {
      const [cx, cy] = centerOf(data)
      // Точку заводим в оси картинки — тогда проверка снова про обычный
      // прямоугольник, а не про повёрнутый.
      const [lx, ly] = turn(pt.x - cx, pt.y - cy, -(data.rot || 0))
      return Math.abs(lx) <= data.w / 2 && Math.abs(ly) <= data.h / 2
    },

    move(data, dx, dy) { data.x += dx; data.y += dy },

    handles: (data) => corners(data).map(([x, y], i) => ({ id: i, x, y })),

    // Тянем за угол — противоположный обязан остаться на месте. Наивная правка
    // x/w сдвигает середину, а середина у нас ось поворота, поэтому у
    // повёрнутой картинки прямоугольник уезжал бы из-под руки.
    //
    // Считаем в осях картинки: сдвиг стороны на ldx меняет ширину на ±ldx и
    // всегда двигает середину ровно на ldx/2. Эту половинку и возвращаем в
    // мировые оси поворотом.
    moveHandles(data, ids, dx, dy) {
      if (!ids.length) return
      const [ldx, ldy] = turn(dx, dy, -(data.rot || 0))
      const left = ids.some((i) => i === 0 || i === 3)
      const right = ids.some((i) => i === 1 || i === 2)
      const top = ids.some((i) => i === 0 || i === 1)
      const bottom = ids.some((i) => i === 2 || i === 3)

      let w = data.w, h = data.h
      let sx = 0, sy = 0
      if (left && !right) { w = data.w - ldx; sx = ldx / 2 }
      else if (right && !left) { w = data.w + ldx; sx = ldx / 2 }
      if (top && !bottom) { h = data.h - ldy; sy = ldy / 2 }
      else if (bottom && !top) { h = data.h + ldy; sy = ldy / 2 }

      // Выделены оба края разом (или углы по диагонали) — это перенос целиком.
      if ((left && right) || (top && bottom)) { data.x += dx; data.y += dy; return }
      if (w < MIN || h < MIN) return

      const [cx, cy] = centerOf(data)
      const [wx, wy] = turn(sx, sy, data.rot || 0)
      data.w = w
      data.h = h
      data.x = cx + wx - w / 2
      data.y = cy + wy - h / 2
    },

    // Углов ровно четыре и меньше быть не может: удаление угла означает
    // удаление картинки.
    deleteHandles: () => false,

    props: () => [
      { key: 'src', label: 'Picture', type: 'media' },
      { key: 'srcs', label: 'Pick one of these when it appears', type: 'media-list' },
      { key: 'w', label: 'Width', type: 'number', min: MIN, max: 8000, step: 1 },
      { key: 'h', label: 'Height', type: 'number', min: MIN, max: 8000, step: 1 },
      { key: 'tileW', label: 'Tile width (0 — stretch instead)', type: 'number', min: 0, max: 4000, step: 1 },
      { key: 'tileH', label: 'Tile height', type: 'number', min: 0, max: 4000, step: 1 },
      { key: 'rot', label: 'Rotation, °', type: 'range', min: -180, max: 180, step: 1 },
      { key: 'opacity', label: 'Opacity', type: 'range', min: 0, max: 1, step: 0.05 },
      { key: 'tint', label: 'Brightness (0 = silhouette)', type: 'range', min: 0, max: 2, step: 0.05 },
      {
        key: 'depth',
        label: 'Depth (behind ← 0 → in front)',
        type: 'range',
        min: LAYERS.background - 20,
        max: LAYERS.overlay,
        step: 1,
      },
      { key: 'flipX', label: 'Mirror horizontally', type: 'bool' },
      { key: 'flipY', label: 'Mirror vertically', type: 'bool' },
      {
        key: 'anim', type: 'list', grow: true, label: 'Animation',
        note: 'One row per moment: the size multipliers and the opacity at that second. '
          + 'To move or spin it, attach it to a track instead.',
        fields: [
          { key: 't', label: 'sec', min: 0, max: 120, step: 0.1 },
          { key: 'sx', label: 'w×', min: 0, max: 8, step: 0.05, def: 1 },
          { key: 'sy', label: 'h×', min: 0, max: 8, step: 0.05, def: 1 },
          { key: 'alpha', label: 'opacity', min: 0, max: 1, step: 0.05, def: 1 },
        ],
      },
      { key: 'animDur', label: 'Animation loop, seconds', type: 'range', min: 0, max: 120, step: 0.1 },
      { key: 'animLoop', label: 'Repeat the animation', type: 'bool' },
      {
        key: 'fit',
        label: 'Fitting',
        type: 'select',
        options: [
          { value: 'none', label: 'Stretch to the frame' },
          { value: 'xMidYMid meet', label: 'Fit inside, keep proportions' },
          { value: 'xMidYMid slice', label: 'Fill the frame, keep proportions' },
        ],
      },
    ],
  },
})

const blank = () => ({
  x: 0, y: 0, w: 320, h: 200, rot: 0, opacity: 1,
  depth: LAYERS.background + 10, src: '', fit: 'none', tint: 1, flipX: false, flipY: false,
  anim: [], animDur: 2, animLoop: true,
})

function rectOf(draft) {
  const { a, b } = draft
  return {
    x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y),
  }
}
