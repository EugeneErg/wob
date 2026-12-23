import { Physics } from './solver.js'
import { getEntity } from './registry.js'
import { EVENTS } from './globals.js'
import { closestOnSegment, bboxOfPoints } from './geom.js'
import { regionHas } from './grid.js'
import { composeShapes } from './scene.js'
import { Rng, DEFAULT_SEED } from './rng.js'
import { TICK_DT } from './clock.js'

// Имя сущности, которую автор поставил в редакторе. Здесь случайность
// безвредна и даже нужна: имя попадает в сохранённый уровень, то есть у всех,
// кто потом его играет и смотрит записи, оно одно и то же. А счётчик без
// случайного хвоста после перезагрузки страницы начнётся заново и выдаст имя,
// которое в этом уровне уже занято.
//
// Рантаймовые имена — другое дело: их выдаёт мир во время игры (спавн из
// эмиттера), в контент они не попадают, и вот там случайность ломает повтор.
// Их считает счётчик внутри World, у каждой попытки свой.
let UID = 1
export const newId = (prefix = 'e') => `${prefix}${UID++}${Math.random().toString(36).slice(2, 6)}`

// Всё, что меняет мир: в редакторе этого нет, отрисовка обязана быть чистой.
export const CONTEXT_MUTATORS = [
  'setSignal', 'keyOf', 'shared',
  'addPoint', 'addLink', 'addCollider', 'addBody', 'addWell', 'addMedium',
  'removeLink', 'removePoint', 'removeCollider', 'removeWell',
  'setRegion', 'applyAccel', 'setMass', 'setSpin', 'setHeat',
  'setVelocity', 'addImpulse', 'placeAt', 'setPinned',
  'emit', 'despawnSelf', 'release', 'shockwave', 'destroy', 'suggestView', 'sound',
]

// Фасад мира для сущности. Сущность видит только глобальные свойства чужих тел:
// radius / mass / restitution / smoothness / collision / attachable / suction / heat.
// Тип и данные чужой сущности отсюда недоступны.
export class EntityContext {
  constructor(world, inst) {
    this.world = world
    this.id = inst.id
    this._inst = inst
    this._points = []
    this._links = []
    this._colliders = []
    this._bodies = []
    this._mediums = []
    this._wells = []
  }

  // Однородная составляющая поля — та, что задана уровню одним вектором
  get gravity() { return this.world.physics.gravity }
  // Полное ускорение свободного падения в этом месте: однородная составляющая
  // плюс все источники притяжения. Кто их поставил — не видно, как и положено.
  gravityAt(x, y) { return this.world.physics.gravityAt(x, y, { x: 0, y: 0 }) }

  get time() { return this.world.time }
  get bounds() { return this.world.bounds }
  get pointer() { return this.world.pointer }

  // Случайность сущности обязана идти отсюда, а не из Math.random(): это
  // общий на весь мир детерминированный поток, зависящий только от seed
  // уровня и от того, сколько раз его уже спрашивали — то есть от истории
  // тиков, а не от времени на часах. Тот же ввод в тот же тик — тот же
  // результат, сколько бы раз уровень ни переигрывали.
  get rng() { return this.world.rng }

  // Шина сигналов: одна сущность пишет значение по имени, другая читает.
  // Имя придумывает автор уровня в редакторе, поэтому сущности по-прежнему
  // ничего не знают друг о друге — только про строку, которую им написали.
  setSignal(name, value) { this.world.setSignal(name, value) }

  /**
   * Номер слова-ключа. Одно слово — один номер на весь мир.
   *
   * Замок ждёт слово, тело его носит, и ни одна сторона не знает другую —
   * ровно как поле и выключатель знают друг о друге только имя сигнала.
   * Хранилище точек числовое, поэтому слово сворачивается здесь, а не там.
   */
  keyOf(word) {
    if (!word) return 0

    const known = this.world._keys.get(word)
    if (known) return known

    const made = this.world._keys.size + 1
    this.world._keys.set(word, made)

    return made
  }
  signal(name) { return this.world.signals.get(name) }

  // Куда стоило бы смотреть в этом кадре.
  //
  // Это ПРЕДЛОЖЕНИЕ, а не приказ: камерой распоряжается зритель, и отнимать у
  // него мышь посреди игры нельзя. Слушают его, только пока он сам не взялся
  // за камеру, — так же, как дорожка камеры в повторе уступает, едва зритель
  // тронул вид.
  //
  // Мир при этом не знает, кто предложил: предложить может любая сущность, и
  // ничего о типах отсюда не видно.
  // Объявить звук, который должен быть слышен сейчас. Не «сыграть»: сущность не
  // знает ни про звуковую подсистему, ни про то, играет ли уже что-то. Она
  // говорит, что должно звучать, а сверяет это с действительностью проигрыватель.
  sound(s) {
    if (s?.src) this.world.sounds.push({ id: `${this.id}:${s.id || 0}`, ...s })
  }

  suggestView(view) {
    if (view) this.world.view = { x: view.x, y: view.y, w: view.w, h: view.h }
  }

  // Общая среда по имени: воздух — то, что не принадлежит никому
  // и живёт, пока есть хоть один пользователь. Имя — такая же строка-договор,
  // как у сигналов, поэтому типы сущностей друг другу по-прежнему не видны.
  shared(name, factory) { return this.world.shared(name, factory, this.id) }
  get frame() { return this.world.frame }

  // Координаты из data — в координатах родителя. Эти три метода переводят их
  // в мировые; у сущности без родителя они ничего не меняют.
  place(x, y) {
    const m = this._inst.xform
    return [m.c * x - m.s * y + m.x, m.s * x + m.c * y + m.y]
  }
  dir(x, y) {
    const m = this._inst.xform
    return [m.c * x - m.s * y, m.s * x + m.c * y]
  }
  placePoints(pts) { return pts.map(([x, y]) => this.place(x, y)) }
  get angle() { const m = this._inst.xform; return Math.atan2(m.s, m.c) }
  get points() { return this.world.physics.points }
  get links() { return this.world.physics.links }

  addPoint(o) {
    const p = this.world.physics.addPoint({ ...o, owner: this.id })
    this._points.push(p)
    return p
  }
  addLink(a, b, o) {
    const l = this.world.physics.addLink(a, b, { ...o, owner: this.id })
    if (this._links.length > 64) this._links = this._links.filter((x) => !x.removed)
    this._links.push(l)
    return l
  }
  addCollider(o) {
    const c = this.world.physics.addCollider({ ...o, owner: this.id })
    this._colliders.push(c)
    return c
  }
  // Жёсткая форма: вершины держат взаимное расположение и вращаются как одно целое
  addBody(o) {
    const b = this.world.physics.addBody(o)
    this._bodies.push(b)
    return b
  }
  // Среда: частицы держат взаимную плотность и текут. Ровно такое же
  // ограничение, как жёсткая форма, только про несжимаемость, а не про форму.
  addMedium(o) {
    const m = this.world.physics.addMedium(o)
    this._mediums.push(m)
    return m
  }
  // Источник притяжения: тело, вокруг которого искривляется «низ».
  // Их вклады складываются — поле считает мир, а не сущность.
  addWell(o) {
    const w = this.world.physics.addWell({ ...o, owner: this.id })
    this._wells.push(w)
    return w
  }
  removeWell(w) {
    this.world.physics.removeWell(w)
    const i = this._wells.indexOf(w)
    if (i >= 0) this._wells.splice(i, 1)
  }
  removeCollider(c) { this.world.physics.removeCollider(c) }
  // Заменить область коллайдера — так копают песок и рушат стены
  setRegion(c, polys, dirty) { return this.world.physics.setRegion(c, polys, dirty) }
  removeLink(l) { this.world.physics.removeLink(l) }
  // Убрать свою точку. Симметрично addPoint — как removeLink к addLink.
  removePoint(p) {
    const i = this._points.indexOf(p)
    if (i >= 0) this._points.splice(i, 1)
    this.world.physics.removePoint(p)
  }
  applyAccel(p, ax, ay) { this.world.physics.applyAccel(p, ax, ay) }
  // Скорость — обычное состояние тела, и задавать её можно прямо. Раньше для
  // этого приходилось двигать «прошлое положение»: телепорт был неотличим от
  // разгона, и всякая перестановка тела молча превращалась в удар.
  setVelocity(p, vx, vy) { this.world.physics.setVelocity(p, vx, vy) }
  addImpulse(p, ix, iy) { this.world.physics.addImpulse(p, ix, iy) }
  // Переставить тело, не разгоняя его
  placeAt(p, x, y, keepVelocity = false) { this.world.physics.place(p, x, y, keepVelocity) }
  setPinned(p, on) { this.world.physics.setPinned(p, on) }
  setHeat(p, v) { if (p) p.heat = v }

  setMass(p, m) { this.world.physics.setMass(p, m) }
  // угловая скорость точки, рад/с: живое тело может держать себя от вращения
  setSpin(p, w) { this.world.physics.setSpin(p, w) }

  // --- запросы к миру -------------------------------------------------------
  query(pred) { return this.world.physics.points.filter(pred) }

  nearest(pos, pred, maxDist = Infinity) {
    let best = null, bestD = maxDist
    for (const p of this.world.physics.points) {
      if (!pred(p)) continue
      const d = Math.hypot(p.x - pos.x, p.y - pos.y)
      if (d < bestD) { bestD = d; best = p }
    }
    return best
  }

  neighbors(p) { return p.links.map((l) => (l.a === p ? l.b : l.a)) }

  // Сущности одного типа видят друг друга — это всё ещё «знать только себя».
  // Чужие типы отсюда недоступны.
  peers() {
    return this.world.instances
      .filter((i) => i.type === this._inst.type && i !== this._inst)
      .map((i) => ({ id: i.id, data: i.data, rt: i.rt }))
  }
  peer(id) {
    const i = this.world.instances.find((x) => x.id === id && x.type === this._inst.type)
    return i ? { id: i.id, data: i.data, rt: i.rt } : null
  }

  // Есть ли в этой точке твёрдая статика — сущности этим щупают землю
  solidAt(x, y) {
    return this.surfaceAt(x, y) !== null
  }

  // Что за поверхность в этой точке. Отдаёт только глобальные свойства — те
  // же, что видны про чужое тело: чья это геометрия и какая сущность её
  // положила, по-прежнему не видно.
  //
  // Раньше здесь был один solidAt с ответом «да/нет», и его хватало, пока все
  // поверхности были одинаковы. Как только у поверхности появились свойства —
  // по ней идут или не идут, на ней гибнут или нет, — «да/нет» стало терять
  // ровно то, ради чего спрашивают.
  surfaceAt(x, y) {
    for (const c of this.world.physics.colliders) {
      // Нетвёрдая — не опора и не преграда: по ней не ходят и сквозь неё
      // дует. Губить и отцеплять она при этом не перестаёт — это спрашивают
      // отдельными дверями ниже.
      if (!c.solid) continue
      const b = c.bbox
      if (b && (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h)) continue
      if (regionHas(c, x, y)) {
        return {
          smoothness: c.smoothness,
          restitution: c.restitution,
          walkable: c.walkable,
          deadly: c.deadly,
          detaching: c.detaching,
          stopsign: c.stopsign,
        }
      }
    }
    return null
  }

  // Смертельна ли поверхность в этой точке. Отдельно от surfaceAt, потому что
  // спрашивают её иначе: не «что тут», а «не убьёт ли», каждый кадр и каждым
  // живым телом. На уровне без опасных поверхностей это одна проверка числа.
  //
  // Спрашивающий говорит о себе одно: крепок он или нет. Поверхность может
  // щадить крепких — в чужом наборе такая помечена отдельно, и разница видна:
  // шипы губят всех подряд, а мясорубка перемалывает обычных и не берёт
  // черепа. Без этого различия неуязвимый шар гибнет там, где по замыслу
  // должен пройти, и уровень становится непроходимым.
  deadlyAt(x, y, tough = false) {
    if (!this.world.physics.deadly) return false
    for (const c of this.world.physics.colliders) {
      if (!c.deadly) continue
      if (tough && c.sparesTough) continue
      const b = c.bbox
      if (b && (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h)) continue
      if (regionHas(c, x, y)) return true
    }
    return false
  }

  // Отцепляет ли поверхность в этой точке. Отдельно от surfaceAt по той же
  // причине, что и смертельность: спрашивают её каждый кадр каждым встроенным
  // телом, а уровень без таких поверхностей платит одной проверкой числа.
  detachingAt(x, y) {
    if (!this.world.physics.detaching) return false
    for (const c of this.world.physics.colliders) {
      if (!c.detaching) continue
      const b = c.bbox
      if (b && (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h)) continue
      if (regionHas(c, x, y)) return true
    }
    return false
  }

  // Лопает ли поверхность в этой точке. Отдельно и с тем же счётчиком, что
  // смертельность и отцепление: спрашивают её каждый кадр, а уровень без таких
  // поверхностей платит одной проверкой числа.
  burstingAt(x, y) {
    if (!this.world.physics.bursting) return false
    for (const c of this.world.physics.colliders) {
      if (!c.bursting) continue
      const b = c.bbox
      if (b && (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h)) continue
      if (regionHas(c, x, y)) return true
    }
    return false
  }

  // Занято ли место жидкостью — та же дверь, что solidAt, только про среду.
  // Спрашивают её те, для кого лужа такая же преграда, как камень: поток
  // воздуха не должен идти сквозь воду, будто её нет. Кто именно налил эту
  // воду и что она за вещество — по-прежнему не видно.
  liquidAt(x, y) {
    const f = this.world.physics.fluid
    return f.count ? f.occupiedAt(x, y) : false
  }

  // Кратчайший путь по графу связей до точки, удовлетворяющей pred.
  // via ограничивает, через какие узлы вообще можно идти.
  pathFrom(start, pred, via = null) {
    if (pred(start)) return [start]
    const prev = new Map([[start, null]])
    const queue = [start]
    while (queue.length) {
      const cur = queue.shift()
      for (const l of cur.links) {
        const nx = l.a === cur ? l.b : l.a
        if (prev.has(nx)) continue
        if (via && !via(nx) && !pred(nx)) continue
        prev.set(nx, cur)
        if (pred(nx)) {
          const path = [nx]
          let c = cur
          while (c) { path.unshift(c); c = prev.get(c) }
          return path
        }
        queue.push(nx)
      }
    }
    return null
  }

  // Мешает ли статическая геометрия отрезку a—b
  isBlocked(a, b, samples = 10) {
    for (const c of this.world.physics.colliders) {
      if (!c.blocksLinks) continue
      for (let i = 1; i < samples; i++) {
        const t = i / samples
        const x = a.x + (b.x - a.x) * t
        const y = a.y + (b.y - a.y) * t
        if (regionHas(c, x, y)) return true
      }
    }
    return false
  }

  // Ближайшая точка на любой связи (кроме исключённых) — общий примитив
  closestOnLinks(pos, filter = () => true) {
    let best = null, bestD = Infinity
    for (const l of this.world.physics.links) {
      if (!filter(l)) continue
      const q = closestOnSegment(pos.x, pos.y, l.a.x, l.a.y, l.b.x, l.b.y)
      const d = Math.hypot(pos.x - q.x, pos.y - q.y)
      if (d < bestD) { bestD = d; best = { link: l, x: q.x, y: q.y, t: q.t, dist: d } }
    }
    return best
  }

  emit(name, payload) { this.world.emit(name, { ...payload, from: this.id }) }
  /**
   * Уйти из мира. Повод передаётся дальше — детям, которые его ждут.
   *
   * Поводов ровно два, и разница между ними видна игроку: «погиб» — это шипы,
   * огонь, всё, от чего лопаются; «просто ушёл» — уехал в трубу или улетел за
   * край. Засосанный трубой шар не должен вываливать начинку, улетевший за
   * край — тем более.
   */
  despawnSelf(why = 'gone') { this.world.despawn(this._inst, why) }

  /**
   * Сказать миру, что здесь рвануло.
   *
   * Толчок телам взрывающийся раздаёт сам — это обычные силы, и мир для них не
   * нужен. Сюда приходит другое: сам факт взрыва, с местом, охватом и силой.
   * Есть то, что от взрыва не отлетает, а разрушается, и порог у него свой; кто
   * именно рванул, ему при этом безразлично.
   *
   * Мир и здесь не знает типов: он разносит известие всем, кто завёл `blasted`,
   * ровно как разносит сиротство детям исчезнувшего.
   */
  shockwave(x, y, radius, force) {
    if (!(radius > 0) || !force) return

    for (const inst of [...this.world.instances]) {
      inst.def.blasted?.(inst.rt, inst.ctx, inst.data, { x, y, radius, force })
    }
  }

  /**
   * Выпустить придержанное — то, что до сих пор ждало своего часа.
   *
   * Мир не поднимал этих сущностей при загрузке: их держал тот, кто сказал про
   * себя `holdsChildren`. Здесь они наконец рождаются, каждый со своим
   * родством и на своём месте относительно держащего, — то есть ровно так, как
   * их поставил автор, только там, куда держащий успел доехать.
   *
   * Имена выдаются заново: лопнуть может и второй такой же шар, а по именам
   * ссылаются связи.
   */
  release(dx = 0, dy = 0, keep = false) {
    const held = this.world._held.get(this.id) || []
    const renamed = new Map()

    for (const e of held) {
      const under = renamed.get(e.parent) || e.parent
      const born = this.world.spawn(e.type, e.data, newId('born'), under)

      if (!born) continue

      renamed.set(e.id, born.id)

      // Сдвиг на путь, который держащий проехал с начала уровня. Автор ставил
      // содержимое рядом с лопающимся, а лопнул тот совсем в другом месте —
      // без сдвига начинка вывалилась бы там, где её нарисовали в редакторе.
      //
      // Сдвиг считает тот, кто держит: он знает и где стоял, и где стоит.
      // Здесь только перенос точек и вершин — мир по-прежнему не знает, что за
      // сущности он двигает.
      if (dx || dy) {
        for (const q of born.ctx.owned.points) { q.x += dx; q.y += dy; q.sx += dx; q.sy += dy }
        for (const c of born.ctx.owned.colliders) {
          this.world.physics.setRegion(c, [[c.points.map(([qx, qy]) => [qx + dx, qy + dy])]], true)
        }
        for (const w of born.ctx.owned.wells) { w.x += dx; w.y += dy }
        born.frame = frameOf(born)
      }

      // Придержанное бывает вложенным: у рождения внутри может стоять другое.
      // Его список переезжает на новое имя, иначе оно родилось бы пустым.
      const inner = this.world._held.get(e.id)
      if (inner) this.world._held.set(born.id, inner)
    }

    // Раздатчик оставляет придержанное себе: у него внутри не начинка, а
    // образец, и по нему делают копию за копией. Рождение — наоборот, отдало и
    // забыло.
    if (!keep) this.world._held.delete(this.id)

    return held.length
  }

  // Что сущность создала. Мир пользуется этим сам (перенос, сборки, уборка),
  // сущностям поле не нужно.
  get owned() { return { points: this._points, links: this._links, colliders: this._colliders, bodies: this._bodies, wells: this._wells } }

  destroy() {
    this.world.releaseShared(this.id)
    for (const w of this._wells) this.world.physics.removeWell(w)
    this._wells = []
    for (const m of this._mediums) this.world.physics.removeMedium(m, this._points)
    for (const b of this._bodies) this.world.physics.removeBody(b)
    for (const l of this._links) this.world.physics.removeLink(l)
    for (const p of this._points) this.world.physics.removePoint(p)
    for (const c of this._colliders) this.world.physics.removeCollider(c)
    this._links = []; this._points = []; this._colliders = []; this._bodies = []; this._mediums = []
  }
}

// Накопленная система координат сущности: world = R·local + t.
// У дочерней она равна произведению переносов всех предков, поэтому данные
// сущности всегда читаются как координаты «от родителя».
const IDENT = { c: 1, s: 0, x: 0, y: 0 }
const composeX = (m2, m1) => ({
  c: m2.c * m1.c - m2.s * m1.s,
  s: m2.s * m1.c + m2.c * m1.s,
  x: m2.c * m1.x - m2.s * m1.y + m2.x,
  y: m2.s * m1.x + m2.c * m1.y + m2.y,
})
const asMatrix = (t) => ({
  c: t.co, s: t.si,
  x: t.bx - (t.co * t.ax - t.si * t.ay),
  y: t.by - (t.si * t.ax + t.co * t.ay),
})

// набор опорных координат сущности: точки + вершины её коллайдеров
function frameOf(inst) {
  const out = []
  for (const p of inst.ctx.owned.points) out.push(p.x, p.y)
  for (const c of inst.ctx.owned.colliders) for (const q of c.points) out.push(q[0], q[1])
  // источник притяжения — тоже геометрия сущности: иначе у сущности без точек
  // и коллайдеров не было бы своей системы координат и её нельзя было бы возить
  for (const w of inst.ctx.owned.wells) out.push(w.x, w.y)
  return out
}

// оптимальные поворот и сдвиг между двумя наборами координат
function transformOf(prev, cur) {
  const n = prev.length / 2
  if (!n || prev.length !== cur.length) return null
  let ax = 0, ay = 0, bx = 0, by = 0
  for (let i = 0; i < n; i++) { ax += prev[i * 2]; ay += prev[i * 2 + 1]; bx += cur[i * 2]; by += cur[i * 2 + 1] }
  ax /= n; ay /= n; bx /= n; by /= n
  let num = 0, den = 0
  for (let i = 0; i < n; i++) {
    const px = prev[i * 2] - ax, py = prev[i * 2 + 1] - ay
    const qx = cur[i * 2] - bx, qy = cur[i * 2 + 1] - by
    num += px * qy - py * qx
    den += px * qx + py * qy
  }
  const th = n > 1 ? Math.atan2(num, den) : 0
  if (Math.abs(bx - ax) < 1e-9 && Math.abs(by - ay) < 1e-9 && Math.abs(th) < 1e-9) return null
  return { ax, ay, bx, by, co: Math.cos(th), si: Math.sin(th) }
}

function applyTransform(inst, t, dt = 1 / 60) {
  const carryPoints = !inst.bound
  const map = (x, y) => {
    const dx = x - t.ax, dy = y - t.ay
    return [t.bx + dx * t.co - dy * t.si, t.by + dx * t.si + dy * t.co]
  }
  if (carryPoints) {
    for (const p of inst.ctx.owned.points) {
      const [x, y] = map(p.x, p.y)
      // Возить — значит переставлять, и скорость при этом надо сообщать, а не
      // получать побочно. Прежде для этого приходилось двигать «прошлое
      // положение» и заводить отдельное поле kx/ky, потому что у закреплённой
      // точки положений два, а скорости не было ни одной.
      p.vx = (x - p.x) / dt
      p.vy = (y - p.y) / dt
      p.x = x; p.y = y; p.sx = x; p.sy = y
    }
  }
  for (const c of inst.ctx.owned.colliders) {
    if (c.dynamic) continue // живая геометрия и так следует за своими точками
    for (const ring of c.rings || [c.points]) {
      for (const q of ring) { const [x, y] = map(q[0], q[1]); q[0] = x; q[1] = y }
    }
    c.bbox = bboxOfPoints(c.rings ? c.rings.flat() : c.points)
  }
  for (const w of inst.ctx.owned.wells) { const [x, y] = map(w.x, w.y); w.x = x; w.y = y }
}

function depth(inst, world, guard = 0) {
  if (!inst.parent || guard > 32) return 0
  const p = world.instances.find((i) => i.id === inst.parent)
  return p ? 1 + depth(p, world, guard + 1) : 0
}

export class World {
  // seed: явный сид ГСЧ. Передаётся при начале попытки (записывается в реплей)
  // и при воспроизведении реплея (берётся из записи) — иначе одна и та же
  // запись ввода приводила бы к разным мирам на разных прогонах.
  constructor(level, { seed = DEFAULT_SEED } = {}) {
    this.level = level
    this.bounds = { x: 0, y: 0, w: level.width || 1600, h: level.height || 900 }
    this.physics = new Physics({ gravity: level.gravity || { x: 0, y: 1800 }, bounds: this.bounds })
    this.instances = []
    this.time = 0
    this._listeners = {}
    this._drag = null
    this.pointer = null
    this.view = null
    this.sounds = []
    this.signals = new Map()
    // Слова-ключи: одно слово — один номер на весь мир.
    this._keys = new Map()
    this.sharedStore = new Map()
    this.frame = 0
    this.missing = []   // типы, которых нет в сборке — уровень их не потерял, но и не показал
    this.seed = seed
    this.rng = new Rng(seed)
    // Нумерация сущностей своя у каждого мира: две попытки одного уровня —
    // два одинаковых ряда имён, а открытый рядом предпросмотр редактора
    // не сдвигает нумерацию игровой попытки.
    this._uid = 1
    // Что-то поднимается не сразу.
    //
    // Сущность может сказать про себя `holdsChildren` — «дети мои, поднимать
    // их буду я». Так устроено рождение: содержимое лопающегося стоит в уровне
    // обычными сущностями, автор строит его обычными средствами, но до срока
    // его в мире нет.
    //
    // Мир при этом не знает ни одного типа: он читает признак определения, как
    // читает `z` или `title`, и держит поддеревья по имени держащего.
    this._held = new Map()
    const holders = new Set()

    for (const e of level.entities || []) {
      if (getEntity(e.type)?.holdsChildren) holders.add(e.id)
    }

    const byId = new Map((level.entities || []).map((e) => [e.id, e]))
    // Держит ближайший держащий предок, а не самый верхний: если внутри
    // рождения стоит другое рождение, внутреннее выпустит своё само, когда
    // придёт его черёд.
    const heldBy = (e) => {
      let up = e.parent
      for (let guard = 0; up && guard < 32; guard++) {
        if (holders.has(up)) return up
        up = byId.get(up)?.parent
      }

      return null
    }

    for (const e of level.entities || []) {
      const holder = heldBy(e)

      if (holder) {
        const list = this._held.get(holder) || []
        list.push(e)
        this._held.set(holder, list)

        continue
      }

      this.spawn(e.type, e.data, e.id, e.parent)
    }
  }

  shared(name, factory, ownerId) {
    let e = this.sharedStore.get(name)
    if (!e) { e = { value: factory(), owners: new Set() }; this.sharedStore.set(name, e) }
    e.owners.add(ownerId)
    return e.value
  }

  // Заглянуть в общую среду, не заводя её и не становясь владельцем. Нужно
  // тем, кто хочет учесть чужую среду, если она есть, но не обязан её
  // создавать: воздух спрашивает про воду, вода — про воздух, и ни один из
  // них не тянет за собой второго.
  sharedPeek(name) {
    const e = this.sharedStore.get(name)
    return e ? e.value : null
  }

  releaseShared(ownerId) {
    for (const [k, e] of this.sharedStore) {
      e.owners.delete(ownerId)
      if (!e.owners.size) this.sharedStore.delete(k)
    }
  }

  setSignal(name, value) {
    if (!name) return
    if (this.signals.get(name) === value) return
    this.signals.set(name, value)
    this.emit(EVENTS.signal, { name, value })
  }

  on(name, fn) {
    (this._listeners[name] ||= []).push(fn)
    return () => { this._listeners[name] = this._listeners[name].filter((f) => f !== fn) }
  }
  emit(name, payload) { for (const fn of this._listeners[name] || []) fn(payload) }

  spawn(type, data, id, parent = null) {
    const def = getEntity(type)
    if (!def) {
      // молча терять часть уровня нельзя: сообщаем наверх
      if (!this.missing.includes(type)) this.missing.push(type)
      this.emit(EVENTS.missing, { type, id })
      return null
    }
    const inst = {
      id: id || `${type}-${this._uid++}`,
      type, def, parent,
      data: structuredClone(data ?? def.defaults()),
      rt: null,
    }
    inst.xform = { ...IDENT }
    inst.ctx = new EntityContext(this, inst)
    inst.rt = (def.spawn ? def.spawn(inst.ctx, inst.data) : null) || {}
    inst.frame = frameOf(inst)
    this.instances.push(inst)
    this._bind(inst)
    // дети, созданные раньше родителя, прирастают только сейчас
    for (const child of this.instances) if (child.parent === inst.id && !child.bound) this._bind(child)
    return inst
  }

  despawn(inst, why = 'gone') {
    this._unbind(inst)
    // Дети остаются в мире, но осиротевшими. Тому, кто этого ждал, говорим об
    // этом до отвязки: рождению нужно знать, что родитель погиб, и где.
    const orphans = this.instances.filter((child) => child.parent === inst.id)
    // Где он был. Опорные координаты сущности — плоский список; первая пара и
    // есть её место: у шара это его точка, у геометрии — первая вершина.
    const frame = frameOf(inst)
    const at = frame.length >= 2 ? { x: frame[0], y: frame[1] } : null

    for (const child of orphans) {
      child.def.orphaned?.(child.rt, child.ctx, child.data, why, at)
    }

    // И в обратную сторону: родителю говорят, что ребёнок ушёл, и по какому
    // поводу. Симметрично сиротству, и нужно тому, кто следит за своими —
    // раздатчику, у которого предел на живые копии.
    if (inst.parent) {
      const up = this.instances.find((x) => x.id === inst.parent)
      up?.def.lost?.(up.rt, up.ctx, up.data, why, inst.id)
    }

    for (const child of this.instances) if (child.parent === inst.id) { this._unbind(child); child.parent = null }
    // Придержанное уходит вместе с тем, кто его держал: невыпущенное
    // содержимое больше некому выпустить.
    this._held.delete(inst.id)
    inst.ctx.destroy()
    const i = this.instances.indexOf(inst)
    if (i >= 0) this.instances.splice(i, 1)
    if (this._drag === inst) this._drag = null
  }

  // dt по умолчанию — TICK_DT (фиксированный тик игровой логики). World сам
  // не проверяет, что ему передают именно TICK_DT (тесты и редактор дёргают
  // step с произвольным dt напрямую), но для детерминированного повтора
  // вызывающая сторона обязана всегда передавать один и тот же TICK_DT,
  // целыми тиками — это гарантирует FixedClock в WorldCanvas.
  step(dt = TICK_DT) {
    // сначала сущности выставляют силы и своё состояние, потом мир их интегрирует
    this.time += dt
    this.frame++
    // Предложенный вид живёт один кадр. Никто не предложил — значит камерой
    // распоряжается зритель, и это обычное состояние, а не пропажа.
    this.view = null
    // Что должно звучать в этом кадре. Список, а не события: объявленное легко
    // сверить с тем, что уже играет, и от этого сами собой получаются пауза,
    // перемотка и ускорение — при них просто объявляется другое или ничего.
    this.sounds = []
    for (const inst of [...this.instances]) {
      inst.def.update?.(inst.rt, inst.ctx, dt, inst.data)
    }
    this.physics.step(dt)
    this._carry(dt)
  }

  // Дочерние сущности едут вместе с родительскими: берём сдвиг и поворот
  // родителя за кадр и применяем к геометрии ребёнка. Мир при этом не знает,
  // что за сущности он таскает — только их точки и коллайдеры.
  _carry(dt) {
    const order = [...this.instances].sort((a, b) => depth(a, this) - depth(b, this))
    const deltas = new Map()
    for (const inst of order) {
      const t = inst.parent ? deltas.get(inst.parent) : null
      if (t) {
        applyTransform(inst, t, dt)
        inst.xform = composeX(asMatrix(t), inst.xform)
      }
      // полное перемещение за кадр = собственное плюс унаследованное
      deltas.set(inst.id, transformOf(inst.frame, frameOf(inst)))
      inst.frame = frameOf(inst)
    }
  }

  // Сращивание с родителем. Если у родителя есть жёсткое тело, точки ребёнка
  // прирастают к нему: тогда усилие идёт в обе стороны — потянув за ребёнка,
  // можно поднять родителя. Если тела нет, ребёнка просто возит _carry().
  // Всё дерево привязок — одна сборка: её части не сталкиваются между собой,
  // поэтому шар, утопленный в объекте, не выстреливает.
  _regroup(inst) {
    let root = inst, guard = 0
    while (root.parent && guard++ < 32) {
      const up = this.instances.find((i) => i.id === root.parent)
      if (!up) break
      root = up
    }
    const g = root.id
    for (const p of inst.ctx.owned.points) p.group = g
    for (const c of inst.ctx.owned.colliders) c.group = g
  }

  _bind(inst) {
    this._regroup(inst)
    if (!inst.parent) return
    const parent = this.instances.find((i) => i.id === inst.parent)
    const body = parent?.ctx.owned.bodies[0]
    const points = inst.ctx.owned.points
    if (body && points.length) {
      this.physics.attachToBody(body, points)
      inst.bound = body
      return
    }
    // У родителя нет тела — значит ребёнка просто возят. Тогда он кинематический:
    // собственная физика его больше не двигает, иначе он «сползает» с траектории.
    for (const p of points) {
      if (p.carried) continue
      p.carried = true
      p.pinnedBefore = p.pinned
      p.pinned = true
      p.vx = 0; p.vy = 0   // закреплённая точка везёт свою скорость снаружи
    }
  }

  _unbind(inst) {
    if (inst.bound) { this.physics.detachFromBody(inst.bound, inst.ctx.owned.points); inst.bound = null }
    for (const p of inst.ctx.owned.points) {
      if (!p.carried) continue
      p.pinned = p.pinnedBefore
      p.carried = false
    }
    for (const p of inst.ctx.owned.points) p.group = inst.id
    for (const c of inst.ctx.owned.colliders) c.group = inst.id
  }

  setParent(inst, parentId) {
    this._unbind(inst)
    inst.parent = parentId || null
    inst.frame = frameOf(inst)
    this._bind(inst)
  }

  scene() {
    return composeShapes(this.instances)
  }

  // Ввод: мир не знает, кто как реагирует — просто спрашивает сущности.
  // Если попали в несколько, берём того, у кого выше pointer.priority,
  // затем выше слой отрисовки, затем кто создан позже.
  // Что здесь взялось бы, не берясь: важность самого важного или null. Тот же
  // вопрос, что задаёт pointerDown, но без последствий.
  importanceAt(pt) {
    let top = null
    for (const it of this.instances) {
      if (!it.def.pointer?.hit?.(it.rt, it.ctx, pt, it.data)) continue
      const p = it.def.pointer.priority ?? 0
      if (top === null || p > top) top = p
    }
    return top
  }
  pointerDown(pt) {
    let best = null, key = -Infinity
    for (let i = 0; i < this.instances.length; i++) {
      const it = this.instances[i]
      if (!it.def.pointer?.hit?.(it.rt, it.ctx, pt, it.data)) continue
      const k = (it.def.pointer.priority ?? 0) * 1e6 + (it.def.z || 0) * 1e3 + i
      if (k > key) { key = k; best = it }
    }
    if (!best) return false
    this._drag = best
    best.def.pointer.down?.(best.rt, best.ctx, pt, best.data)
    return true
  }
  pointerMove(pt) {
    this.pointer = pt
    const it = this._drag
    if (it) it.def.pointer?.move?.(it.rt, it.ctx, pt, it.data)
  }
  pointerHover(pt) { this.pointer = pt }
  pointerUp(pt) {
    const it = this._drag
    if (!it) return
    this._drag = null
    it.def.pointer?.up?.(it.rt, it.ctx, pt, it.data)
  }
}
