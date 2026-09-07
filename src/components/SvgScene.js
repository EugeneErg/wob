import { h } from 'vue'

// Entities hand back a description of shapes rather than Vue components, so
// they can be serialised and one day fetched from the server.

const ptsStr = (pts) => pts.map((p) => `${p[0]},${p[1]}`).join(' ')

// Поворот и отражение картинки. Держим это здесь, а не в общем common(), потому
// что остальные фигуры поворачиваются собственными координатами: у окружности
// поворот не значит ничего, а многоугольник и так приходит уже повёрнутым — его
// точки считает сущность. У растра выбора нет, он всегда прямоугольник в своих
// осях, поэтому поворот ему приходится давать матрицей.
//
// Отражение — тоже матрица, а не отдельная картинка: в исходниках, ради которых
// это затевалось, зеркальная копия декорации встречается на каждом шагу, и
// заводить под неё второй файл значило бы удваивать половину набора.
function imageTransform(s) {
  const cx = s.x + s.w / 2
  const cy = s.y + s.h / 2
  const out = []
  if (s.rot) out.push(`rotate(${s.rot} ${cx} ${cy})`)
  if (s.flipX || s.flipY) {
    const sx = s.flipX ? -1 : 1
    const sy = s.flipY ? -1 : 1
    out.push(`translate(${cx} ${cy}) scale(${sx} ${sy}) translate(${-cx} ${-cy})`)
  }
  return out.length ? out.join(' ') : undefined
}

const common = (s) => ({
  fill: s.fill ?? 'none',
  stroke: s.stroke ?? undefined,
  'stroke-width': s.sw ?? undefined,
  'stroke-linecap': s.cap ?? undefined,
  'stroke-linejoin': s.join ?? undefined,
  'stroke-dasharray': s.dash ?? undefined,
  'fill-rule': s.fillRule ?? undefined,
  opacity: s.opacity ?? undefined,
  class: s.class || undefined,
})

function draw(s, i) {
  if (!s) return null
  switch (s.k) {
    case 'circle':
      return h('circle', { key: i, cx: s.x, cy: s.y, r: s.r, ...common(s) })
    case 'ellipse':
      return h('ellipse', { key: i, cx: s.x, cy: s.y, rx: s.rx, ry: s.ry, ...common(s) })
    case 'poly':
      return h(s.closed ? 'polygon' : 'polyline', { key: i, points: ptsStr(s.pts), ...common(s) })
    case 'line':
      return h('line', { key: i, x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2, ...common(s) })
    case 'rect':
      return h('rect', { key: i, x: s.x, y: s.y, width: s.w, height: s.h, rx: s.rx, ...common(s) })
    case 'path':
      return h('path', { key: i, d: s.d, ...common(s) })
    // Растр. Без src не рисуем ничего: пустой <image> в разных браузерах даёт
    // разное — где рамку, где значок битой картинки, — а показывать поломку
    // вместо картинки должна сущность, и по-своему.
    case 'image':
      if (!s.src) return null
      return h('image', {
        key: i,
        href: s.src,
        x: s.x, y: s.y, width: s.w, height: s.h,
        // 'none' по умолчанию: ширина и высота заданы автором и обязаны
        // соблюдаться. Сохранять исходные пропорции — это отдельное решение,
        // и принимать его молча за автора неправильно.
        preserveAspectRatio: s.fit || 'none',
        transform: imageTransform(s),
        opacity: s.opacity ?? undefined,
        // Подкраска — чистая яркость: в наборах, ради которых это сделано, все
        // 143 значения одинаковы по каналам, от 0 (силуэт) до 192. Множитель по
        // каналу и есть brightness, отдельной матрицы цвета не требуется.
        style: s.tint !== undefined && s.tint !== 1 ? { filter: `brightness(${s.tint})` } : undefined,
        class: s.class || undefined,
      })
    case 'text':
      return h('text', {
        key: i, x: s.x, y: s.y,
        'font-size': s.size ?? 16,
        'font-weight': s.weight || undefined,
        'text-anchor': s.anchor ?? 'middle',
        fill: s.fill ?? '#fff',
        // Обводка нужна не для красоты: подпись почти всегда лежит поверх
        // картинки, и без неё она читается через раз — где светлое, где нет.
        stroke: s.stroke || undefined,
        'stroke-width': s.stroke ? (s.sw ?? 3) : undefined,
        'paint-order': s.stroke ? 'stroke' : undefined,
        opacity: s.opacity ?? undefined,
        // Поворот — матрицей вокруг точки привязки, как у растра: у буквы нет
        // своих координат, которые можно было бы повернуть.
        transform: s.rot ? `rotate(${s.rot} ${s.x} ${s.y})` : undefined,
        class: s.class,
      }, s.text)
    case 'g':
      return h('g', { key: i, ...common(s) }, (s.items || []).map(draw))
    default:
      return null
  }
}

export default {
  name: 'SvgScene',
  props: { shapes: { type: Array, default: () => [] } },
  render() {
    return this.shapes.map(draw)
  },
}
