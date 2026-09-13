import { defineEntity } from '../../core/registry.js'
import { LAYERS } from '../../core/globals.js'

// Насколько близко должны стоять оси двух тел, чтобы считаться одной. Допуск
// нужен: автор ставит их мышью, а импорт — расчётом, и совпадения до знака не
// будет ни там, ни там.
const AXIS_SNAP = 6

// Ищет у соседа своего вида уже созданную ось в этом месте.
//
// Сначала я соединял две оси связью нулевой длины. Так делать нельзя: у такой
// связи нет направления — расстояние ноль, нормаль вырождена, — и вместо
// свободного поворота получается вязкая каша. Замерил: сустав отдавал 21°
// вместо полного оборота.
//
// Ось — это не «две точки рядом», а ОДНА точка, принадлежащая обоим телам.
// Второе тело берёт точку первого и включает её в своё тело. Тогда поворот
// свободен точно, а расхождения нет вовсе, потому что расходиться нечему.
function peerAxisAt(ctx, x, y) {
  for (const peer of ctx.peers()) {
    if (peer.id === ctx.id || !peer.rt?.axes) continue
    const list = peer.data?.pivots || []
    for (let j = 0; j < list.length; j++) {
      const [px, py] = list[j]
      if (Math.hypot(px - x, py - y) <= AXIS_SNAP && peer.rt.axes[j]) return peer.rt.axes[j]
    }
  }
  return null
}
import { bboxOfPoints, pointInPoly, nearestEdgeIndex } from '../../core/geom.js'

// Физический объект: полигон с весом, который живёт по законам мира —
// падает, вращается, на него можно встать. Игрок его не трогает.
// Вершины держит жёсткая форма (ctx.addBody), геометрия коллайдера живая,
// поэтому шары и другие объекты сталкиваются с ним по его настоящему контуру.

export default defineEntity({
  type: 'object',
  title: 'Object',
  z: LAYERS.body - 1,
  icon: '<svg viewBox="0 0 24 24"><path d="M4 8l8-4 8 4v8l-8 4-8-4z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>',

  defaults: () => ({
    points: [],
    mass: 6,
    smoothness: 0.4,
    restitution: 0.1,
    static: false,
    walkable: true,   // можно ли по нему ходить
    deadly: false,    // губит живое при касании
    // Щадит ли крепких. Разница та же, что у неподвижной поверхности: смертельная
    // губит всё, что коснулось, щадящая — всё, кроме помеченного крепким.
    sparesTough: false,
    detaching: false, // отцепляет коснувшееся от конструкции
    // Лопает коснувшийся шар, если тот из лопающихся. Не смертельность:
    // смертельная губит всякого, а эта разбирает на части того, у кого есть
    // что выпустить наружу.
    bursting: false,
    // Слово-ключ: замок с таким же словом открывается от этого тела. Пусто —
    // безымянное, замками не ловится.
    key: '',
    // Липкость поверхности: с какой силой она держит коснувшееся, px/с².
    // Мерится в тех же единицах, что тяготение уровня, и это не совпадение —
    // удержать шар на потолке значит перебить именно его. Ноль — не липкая.
    sticky: 0,
    // Порог разрушения: с какой силой взрыв должен прийти в середину тела,
    // чтобы оно разлетелось. Ноль — не разрушается вовсе.
    //
    // Мерится в тех же единицах, что сила взрыва у шара, и сравнивается с ней
    // напрямую: в чужом наборе порог у ящиков стоит 1 и 2, а сила взрыва у
    // разных шаров от сотой доли до тысячи, так что мелкая искра ящик не
    // возьмёт, а бомба возьмёт.
    breakForce: 0,
    stopsign: false,  // разворачивает идущего по ней
    // Твёрдая ли: толкает ли то, что в неё зашло. Нетвёрдая по-прежнему губит,
    // отцепляет и лопает — так делаются датчики и зоны, которых не должно быть
    // видно как стены.
    solid: true,
    // Сталкиваются ли с ней тела. Шары сталкиваются всегда. Выключают там, где
    // механизм заходит в неподвижное: голова на шее, рука в гнезде.
    touchesBodies: true,
    // Не пускает связь сквозь себя. Выключенная — сквозь неё строят.
    blocksLinks: true,
    // Оси, вокруг которых тело может поворачиваться. Каждая — точка в мировых
    // координатах, входящая в тело.
    //
    // Ось, которую больше никто не делит, закреплена в мире: тело висит на ней
    // и качается. Ось, стоящую в том же месте, что у другого тела, они делят —
    // и поворачиваются друг относительно друга.
    //
    // Так это и устроено в наборах, ради которых сделано: шарнир там задан
    // точкой и вторым телом, причём второе тело есть у половины. Различать их
    // по месту, а не по ссылке, короче и не требует ссылок в данных, которые
    // пришлось бы чинить при удалении соседа.
    pivots: [],
    fill: '#5c5346',
    edge: '#8d7f68',
  }),

  spawn(ctx, data) {
    const pts = data.points
    if (pts.length < 3) return {}
    const per = Math.max(0.05, Math.abs(data.mass) / pts.length) * Math.sign(data.mass || 1)
    const verts = pts.map(([x, y]) => ctx.addPoint({
      x, y,
      // Ключ носит каждая вершина: замок смотрит на точки, а тело для него —
      // это его вершины и есть.
      key: ctx.keyOf(data.key),
      radius: 3,
      mass: per,
      pinned: data.static,
      restitution: data.restitution,
      smoothness: data.smoothness,
      // Вершины тела толкаются о геометрию, только если тело твёрдое и само
      // сталкивается с геометрией. Нетвёрдое проходит сквозь всё; несталкивающееся
      // проходит сквозь неподвижное, но шары его по-прежнему толкают — их
      // касание считается по контуру, а не по вершинам.
      collision: { world: data.solid !== false && data.touchesBodies !== false, points: false },
      attachable: false,
    }))
    // Оси входят в тело, но не в контур: по ним не сталкиваются и их не видно
    // в очертании. Тело, у которого одна точка закреплена, а остальные держат
    // форму, поворачивается вокруг неё — отдельного понятия для этого не нужно.
    const axes = (data.pivots || []).map(([x, y]) => {
      // Тело, пришедшее вторым, берёт готовую ось соседа и снимает с неё
      // закрепление: пока ось была одна, она держалась за мир, а теперь держит
      // два тела друг за друга.
      const shared = peerAxisAt(ctx, x, y)
      if (shared) { ctx.setPinned(shared, false); return shared }
      return ctx.addPoint({
        x, y,
        radius: 2,
        mass: per,
        pinned: true,          // одинокая ось закреплена в мире
        collision: { world: false, points: false },
        attachable: false,
      })
    })
    const body = data.static ? null : ctx.addBody({ points: [...verts, ...axes], stiffness: 1 })
    const col = ctx.addCollider({
      verts,
      smoothness: data.smoothness,
      restitution: data.restitution,
      walkable: data.walkable !== false,
      deadly: !!data.deadly,
      sparesTough: !!data.sparesTough,
      detaching: !!data.detaching,
      bursting: !!data.bursting,
      sticky: data.sticky || 0,
      stopsign: !!data.stopsign,
      solid: data.solid !== false,
      bodies: data.touchesBodies !== false,
      blocksLinks: data.blocksLinks !== false,
    })
    return { verts, axes, body, col }
  },

  shapes(data, rt) {
    const pts = rt?.verts ? rt.verts.map((p) => [p.x, p.y]) : data.points
    if (pts.length < 3) return []
    const out = [data.solid === false
      ? { k: 'poly', pts, closed: true, fill: data.fill, stroke: data.edge, sw: 2, join: 'round', dash: '6 6', opacity: 0.35 }
      : { k: 'poly', pts, closed: true, fill: data.fill, stroke: data.edge, sw: 3, join: 'round' }]
    // насечка, чтобы вращение было видно
    const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0])
    out.push({ k: 'line', x1: c[0], y1: c[1], x2: pts[0][0], y2: pts[0][1], stroke: data.edge, sw: 1.5, opacity: 0.45 })
    if (data.static) out.push({ k: 'circle', x: c[0], y: c[1], r: 4, fill: data.edge, opacity: 0.7 })
    // Ось видна: тело, висящее непонятно на чём, читается как ошибка.
    for (const [px, py] of data.pivots || []) {
      out.push({ k: 'circle', x: px, y: py, r: 5, fill: 'none', stroke: data.edge, sw: 2 })
      out.push({ k: 'circle', x: px, y: py, r: 1.6, fill: data.edge })
    }
    // То же, что у рельефа: опасность обязана быть видна.
    if (data.deadly) {
      out.push({ k: 'poly', pts, closed: true, fill: 'none', stroke: '#d1495b', sw: 3, dash: '10 7', join: 'round' })
    }
    return out
  },

  // Середина тела — среднее по вершинам. Для порога разрушения этого хватает:
  // честный центр тяжести многоугольника дал бы разницу, незаметную рядом с
  // охватом взрыва в сотни пикселей.
  /**
   * Взрыв поблизости. Разлетается тело, а не отлетает: порог свой, и до него
   * взрыв на него не действует никак — кроме обычного толчка, который приходит
   * силами и мимо этого крючка.
   *
   * Сила падает к краю охвата так же, как и толчок: у самой середины взрыва
   * она полная, на границе — ноль. Иначе ящик на дальнем краю разлетался бы от
   * того же взрыва, что и ящик под ним.
   *
   * Уходит с поводом «погиб», а не «просто ушёл», — из разрушенного выходит
   * то, что в нём было, если к нему прицеплено рождение.
   */
  blasted(rt, ctx, data, wave) {
    const limit = data.breakForce || 0
    if (limit <= 0) return

    const vs = rt?.verts
    if (!vs?.length) return

    let mx = 0, my = 0
    for (const v of vs) { mx += v.x; my += v.y }
    const at = { x: mx / vs.length, y: my / vs.length }

    const d = Math.hypot(at.x - wave.x, at.y - wave.y)
    if (d > wave.radius) return

    if ((1 - d / wave.radius) * wave.force >= limit) ctx.despawnSelf('death')
  },

  editor: {
    create: {
      start: () => ({ points: [], cursor: null }),
      click(draft, pt) { draft.points.push([pt.x, pt.y]) },
      move(draft, pt) { draft.cursor = pt },
      shapes(draft) {
        const pts = draft.cursor ? [...draft.points, [draft.cursor.x, draft.cursor.y]] : draft.points
        if (!pts.length) return []
        const out = [{ k: 'poly', pts, closed: pts.length > 2, fill: 'rgba(141,127,104,.3)', stroke: '#8d7f68', sw: 2, dash: '6 6' }]
        for (const [x, y] of draft.points) out.push({ k: 'circle', x, y, r: 5, fill: '#8d7f68' })
        return out
      },
      finish: (draft) => (draft.points.length >= 3
        ? { points: draft.points, mass: 6, smoothness: 0.4, restitution: 0.1, static: false, fill: '#5c5346', edge: '#8d7f68' }
        : null),
    },

    bounds: (data) => bboxOfPoints(data.points),
    hit: (data, pt) => pointInPoly(pt.x, pt.y, data.points),
    move(data, dx, dy) { for (const p of data.points) { p[0] += dx; p[1] += dy } },

    handles: (data) => data.points.map(([x, y], i) => ({ id: i, x, y })),
    moveHandles(data, ids, dx, dy) {
      for (const i of ids) { data.points[i][0] += dx; data.points[i][1] += dy }
    },
    deleteHandles(data, ids) {
      const keep = data.points.filter((_, i) => !ids.includes(i))
      if (keep.length < 3) return false
      data.points = keep
      return true
    },
    addHandle(data, pt) {
      const i = nearestEdgeIndex(pt.x, pt.y, data.points, true)
      data.points.splice(i + 1, 0, [pt.x, pt.y])
    },

    props: () => [
      { key: 'mass', label: 'Weight', type: 'range', min: -20, max: 40, step: 0.5, global: true },
      { key: 'smoothness', label: 'Smoothness', type: 'range', min: 0, max: 1, step: 0.05, global: true },
      { key: 'restitution', label: 'Bounciness', type: 'range', min: 0, max: 1, step: 0.05, global: true },
      { key: 'static', label: 'Fixed in place', type: 'bool' },
      {
        key: 'pivots', type: 'list', grow: true, label: 'Pivots',
        note: 'A pivot nobody else shares is fixed to the world; two bodies sharing one turn against each other',
        fields: [
          { key: 0, label: 'x', min: -20000, max: 20000, step: 1 },
          { key: 1, label: 'y', min: -20000, max: 20000, step: 1 },
        ],
      },
      { key: 'walkable', label: 'Balls can walk on it', type: 'bool', global: true },
      { key: 'deadly', label: 'Deadly to touch', type: 'bool', global: true },
      { key: 'breakForce', label: 'Blows apart at this blast force (0 — never)', type: 'number', min: 0, max: 2000, step: 1, global: true },
      { key: 'sparesTough', label: 'But spares the tough', type: 'bool', global: true },
      { key: 'detaching', label: 'Knocks balls out of structures', type: 'bool', global: true },
      { key: 'bursting', label: 'Bursts poppable balls', type: 'bool', global: true },
      { key: 'key', label: 'Key word (a lock with the same word opens)', type: 'text' },
      { key: 'sticky', label: 'Holds what touches it (px/s², beats gravity above it)', type: 'range', min: 0, max: 4000, step: 50, global: true },
      { key: 'stopsign', label: 'Walkers turn back here', type: 'bool', global: true },
      { key: 'solid', label: 'Solid (off — a zone: still kills, detaches, bursts)', type: 'bool', global: true },
      { key: 'touchesBodies', label: 'Bodies collide with it', type: 'bool', global: true },
      { key: 'blocksLinks', label: 'Links cannot be built through it', type: 'bool', global: true },
      { key: 'fill', label: 'Fill', type: 'color' },
      { key: 'edge', label: 'Edge', type: 'color' },
    ],
  },
})
