import { defineEntity } from '../../core/registry.js'
import { LAYERS } from '../../core/globals.js'
import { bboxOfPoints, pointInPoly, nearestEdgeIndex } from '../../core/geom.js'

// Статичный рельеф. Из глобальных свойств отдаёт миру только гладкость.

export default defineEntity({
  type: 'terrain',
  title: 'Terrain',
  z: LAYERS.ground,
  icon: '<svg viewBox="0 0 24 24"><path d="M2 19h20L15 7l-4 6-3-3z" fill="currentColor"/></svg>',

  defaults: () => ({
    points: [],
    smoothness: 0.35,
    // Упругость поверхности: 0 — гасит удар насухо, 1 — отскок без потерь.
    // Была зашита числом, и материал рельефа из чужого набора терял свою
    // отскакиваемость молча: конвертер её читал и клал в мусор, потому что поля
    // для неё не было. У подвижного тела оно было, у неподвижного нет — при
    // том, что материал у них общий.
    bounce: 0.05,
    walkable: true,   // можно ли по нему ходить
    deadly: false,    // губит живое при касании
    // Щадит ли крепких. У смертельной поверхности гибнет всё, что коснулось,
    // включая помеченное крепким; у щадящей — всё, кроме него.
    sparesTough: false,
    detaching: false, // отцепляет коснувшееся от конструкции
    // Лопает коснувшийся шар, если тот из лопающихся. Не смертельность:
    // смертельная губит всякого, а эта разбирает на части того, у кого есть
    // что выпустить наружу.
    bursting: false,
    // Липкость поверхности: с какой силой она держит коснувшееся, px/с².
    // Мерится в тех же единицах, что тяготение уровня, и это не совпадение —
    // удержать шар на потолке значит перебить именно его. Ноль — не липкая.
    sticky: 0,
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
    fill: '#2a3326',
    edge: '#66804f',
  }),

  spawn(ctx, data) {
    const c = ctx.addCollider({
      points: data.points,
      smoothness: data.smoothness,
      restitution: data.bounce ?? 0.05,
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
    return { c }
  },

  shapes(data, rt) {
    const pts = rt?.c ? rt.c.points : data.points
    if (pts.length < 2) return []
    // Нетвёрдая зона рисуется пунктиром и полупрозрачно: сплошная заливка
    // обещала бы стену там, где шар пройдёт насквозь.
    const zone = data.solid === false
    const out = [
      zone
        ? { k: 'poly', pts, closed: true, fill: data.fill, stroke: data.edge, sw: 2, join: 'round', dash: '6 6', opacity: 0.35 }
        : { k: 'poly', pts, closed: true, fill: data.fill, stroke: data.edge, sw: 4, join: 'round' },
    ]
    // Опасность видна, а не подразумевается: контур, о который гибнут, обязан
    // выглядеть иначе, иначе автор узнает о нём, только потеряв шар.
    if (data.deadly) {
      out.push({ k: 'poly', pts, closed: true, fill: 'none', stroke: '#d1495b', sw: 3, dash: '10 7', join: 'round' })
    }
    return out
  },

  editor: {
    create: {
      start: () => ({ points: [], cursor: null }),
      click(draft, pt) { draft.points.push([pt.x, pt.y]) },
      move(draft, pt) { draft.cursor = pt },
      shapes(draft) {
        const pts = draft.cursor ? [...draft.points, [draft.cursor.x, draft.cursor.y]] : draft.points
        if (!pts.length) return []
        const out = [{ k: 'poly', pts, closed: pts.length > 2, fill: 'rgba(102,128,79,.25)', stroke: '#8fb36a', sw: 2, dash: '6 6' }]
        for (const [x, y] of draft.points) out.push({ k: 'circle', x, y, r: 5, fill: '#8fb36a' })
        return out
      },
      finish(draft) {
        if (draft.points.length < 3) return null
        return { points: draft.points, smoothness: 0.35, bounce: 0.05, fill: '#2a3326', edge: '#66804f' }
      },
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
      if (keep.length < 3) return false // мир удалит сущность целиком
      data.points = keep
      return true
    },
    addHandle(data, pt) {
      const i = nearestEdgeIndex(pt.x, pt.y, data.points, true)
      data.points.splice(i + 1, 0, [pt.x, pt.y])
    },

    props: () => [
      { key: 'smoothness', label: 'Smoothness', type: 'range', min: 0, max: 1, step: 0.05, global: true },
      { key: 'bounce', label: 'Bounce', type: 'range', min: 0, max: 1, step: 0.05, global: true },
      { key: 'walkable', label: 'Balls can walk on it', type: 'bool', global: true },
      { key: 'deadly', label: 'Deadly to touch', type: 'bool', global: true },
      { key: 'sparesTough', label: 'But spares the tough', type: 'bool', global: true },
      { key: 'detaching', label: 'Knocks balls out of structures', type: 'bool', global: true },
      { key: 'bursting', label: 'Bursts poppable balls', type: 'bool', global: true },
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
