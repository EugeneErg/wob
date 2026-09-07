#!/usr/bin/env node
//
// Импорт уровней из набора ресурсов World of Goo.
//
// ЗАЧЕМ ОН НАПИСАН РАНЬШЕ, ЧЕМ ДВИЖОК ГОТОВ
//
// Список недостающего можно составить чтением исходников — я так и сделал, — но
// это оценка, а не измерение. Импортёр превращает её в машинный отчёт: не «мне
// кажется, шарниры нужны примерно в трети уровней», а «уровень Tumbler не собрался,
// потому что вот эти пять элементов некуда положить». Дальше порядок работ
// назначает себя сам, и спорить не о чем.
//
// Поэтому он с самого начала устроен как «переведи что можешь, а про остальное
// напиши честно». Молча пропускать нельзя: уровень, потерявший половину, выглядит
// как уровень, а не как поломка, и это худший вид ошибки.
//
// ПОЧЕМУ НЕ php artisan
//
// Сервер сущностей не понимает и понимать не должен — это его центральное правило.
// Конвертер, знающий, что такое game-ball, там был бы ровно тем, что стоит между
// игрой и новым содержимым. Здесь же он берёт настоящие defaults() из реестра, так
// что переименование поля сущности он унаследует, а не переживёт молча.
//
// Запуск:
//   node tools/import-wog.mjs <путь к res> [--out каталог] [--check]
//                              [--upload http://localhost:8000] [--email ...] [--cookie ...]
//                              [--media-base URL]
//
// Без --upload получается набор файлов, который нечем открыть. С ним картинки
// уезжают в медиатеку, их адреса подставляются в уровни, а пакет отправляется
// в библиотеку — то есть уровни становятся играбельными.
//
// --check прогоняет собранные уровни в настоящем движке три секунды и пишет,
// сколько из них живут. «Сконвертировалось» и «работает» — разные вещи, и
// отчёт, который называет только первое, вводит в заблуждение: уровень,
// у которого готовая постройка осыпалась на первой секунде, выглядит собранным.
//
// На выходе: bundle.json (библиотека), media.json (какие файлы залить) и
// report.txt (что не перенеслось).

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { signIn, useCookie, uploadMedia, sendBundle } from './wob-api.mjs'
import { readAnim, toTracks } from './wog-anim.mjs'
import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { LAYERS } from '../src/core/globals.js'

// --- расшифровка ------------------------------------------------------------
// Ключ опубликован пятнадцать лет назад и на нём стоит весь модостроительный
// инструментарий. Хвост добивается байтами 0xFD и нулями до кратности 16.
const KEY = Buffer.from('0D0607070C01080506090904060D030F03060E010E02070B', 'hex')
const IV = Buffer.alloc(16)

function decrypt(buf) {
  const d = crypto.createDecipheriv('aes-192-cbc', KEY, IV)
  d.setAutoPadding(false)
  const out = Buffer.concat([d.update(buf), d.final()])
  const cut = out.indexOf(0xfd, Math.max(0, out.length - 16))
  return (cut === -1 ? out : out.subarray(0, cut)).toString('utf8')
}

// --- разбор XML -------------------------------------------------------------
// Свой разбор вместо зависимости: здесь очень узкий поддиалект — элементы с
// атрибутами, вложенность, комментарии. Ни текста внутри узлов, ни CDATA.
// Тянуть ради этого пакет в проект, где их полтора десятка на всё, незачем.
const UNESC = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" }
const unesc = (s) => s.replace(/&(amp|lt|gt|quot|apos);/g, (m) => UNESC[m])

function attrsOf(text) {
  const out = {}
  const re = /([\w.:-]+)\s*=\s*"([^"]*)"/g
  let m
  while ((m = re.exec(text))) out[m[1]] = unesc(m[2])
  return out
}

function parseXml(src) {
  const clean = src.replace(/<\?[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '')
  const re = /<(\/?)([\w.:-]+)((?:\s+[\w.:-]+\s*=\s*"[^"]*")*)\s*(\/?)>/g
  const root = { tag: '#root', attrs: {}, children: [] }
  const stack = [root]
  let m
  while ((m = re.exec(clean))) {
    const [, close, tag, attrText, self] = m
    if (close) { if (stack.length > 1) stack.pop(); continue }
    const node = { tag, attrs: attrsOf(attrText), children: [] }
    stack[stack.length - 1].children.push(node)
    if (!self) stack.push(node)
  }
  return root.children[0] || root
}

const kids = (n, tag) => (n?.children || []).filter((c) => c.tag === tag)
const num = (v, d = 0) => (v === undefined || v === '' || Number.isNaN(+v) ? d : +v)
const pair = (v, d = [0, 0]) => (v ? v.split(',').map(Number) : d)
const bool = (v, d = false) => (v === undefined ? d : v === 'true')
// Подкраска в исходнике — три множителя по каналам, 0…255. Все значения в
// наборе одинаковы по каналам, поэтому берём один из них как яркость. Если
// когда-нибудь попадётся разноцветная, отчёт про это скажет.
function tintOf(v) {
  if (!v) return 1
  const p = String(v).split(',').map(Number)
  if (p.length < 3 || p.some((x) => !Number.isFinite(x))) return 1
  return +(p[0] / 255).toFixed(3)
}

// Диапазон «мин,макс» — или одно число, тогда границы совпадают.
function span(v, d) {
  if (v === undefined || v === '') return [d, d]
  const p = String(v).split(',').map(Number)
  return p.length > 1 ? [p[0], p[1]] : [p[0], p[0]]
}

// --- чтение файлов ----------------------------------------------------------
const readXml = (file) => parseXml(
  file.endsWith('.bin') ? decrypt(fs.readFileSync(file)) : fs.readFileSync(file, 'utf8'),
)

// Размер PNG берём из заголовка: ширина и высота нужны, чтобы масштаб слоя
// превратился в настоящую рамку картинки. Без этого scalex=8.126 не значит ничего.
function pngSize(file) {
  const fd = fs.openSync(file, 'r')
  const head = Buffer.alloc(24)
  fs.readSync(fd, head, 0, 24, 0)
  fs.closeSync(fd)
  if (head.toString('ascii', 1, 4) !== 'PNG') return null
  return { w: head.readUInt32BE(16), h: head.readUInt32BE(20) }
}

// --- отчёт ------------------------------------------------------------------
class Report {
  constructor() { this.items = new Map() }
  miss(reason, level, n = 1) {
    const e = this.items.get(reason) || { count: 0, levels: new Set() }
    e.count += n
    e.levels.add(level)
    this.items.set(reason, e)
  }
  lines(total) {
    const rows = [...this.items].sort((a, b) => b[1].levels.size - a[1].levels.size || b[1].count - a[1].count)
    return rows.map(([reason, e]) =>
      `  ${String(e.levels.size).padStart(3)} ур. (${String(Math.round(e.levels.size / total * 100)).padStart(3)}%)  ` +
      `${String(e.count).padStart(5)} шт  ${reason}`)
  }
}

// --- эффекты ----------------------------------------------------------------
// Определения частиц лежат отдельно от уровней, уровень ссылается на них по
// имени. Позиционные (particleeffect) бьют из точки, окружающие
// (ambientparticleeffect) сыплются по всему экрану.
function effects(root) {
  const map = new Map()
  for (const e of kids(readXml(path.join(root, 'properties/fx.xml.bin')), 'particleeffect')
    .concat(kids(readXml(path.join(root, 'properties/fx.xml.bin')), 'ambientparticleeffect'))) {
    map.set(e.attrs.name, { attrs: e.attrs, ambient: false, parts: kids(e, 'particle') })
  }
  for (const e of kids(readXml(path.join(root, 'properties/fx.xml.bin')), 'ambientparticleeffect')) {
    const got = map.get(e.attrs.name)
    if (got) got.ambient = true
  }
  return map
}

// --- материалы --------------------------------------------------------------
// friction 0…100 и bounce из общей таблицы WoG переводим в две ручки wob.
// Гладкость обратна трению: у льда трение 0.5, у травы 100.
function materials(root) {
  const map = new Map()
  for (const m of kids(readXml(path.join(root, 'properties/materials.xml.bin')), 'material')) {
    map.set(m.attrs.id, {
      smoothness: +(1 / (1 + num(m.attrs.friction) / 2)).toFixed(3),
      restitution: +num(m.attrs.bounce).toFixed(3),
      stickiness: num(m.attrs.stickiness),
    })
  }
  return map
}

// --- строки -----------------------------------------------------------------
// Текст лежит отдельно от уровней и адресуется ключами. Файл не зашифрован.
// Основной язык — тот, что в атрибуте text; в этом наборе он русский.
// Переводы строк записаны вертикальной чертой.
function textCatalogue(root) {
  const file = path.join(root, 'properties/Text.xml')
  const map = new Map()
  if (!fs.existsSync(file)) return map
  const src = fs.readFileSync(file, 'utf8')
  const re = /<string\s+id="([^"]+)"([\s\S]*?)\/>/g
  let m
  while ((m = re.exec(src))) {
    const text = /\stext="([^"]*)"/.exec(m[2])
    if (text) map.set(m[1], unesc(text[1]).split('|').join('\n'))
  }
  return map
}

// --- ресурсы ----------------------------------------------------------------
// SetDefaults задаёт префикс пути и идентификатора для последующих записей.
function resourceMap(root) {
  const map = new Map()
  const sounds = new Map()
  map.sounds = sounds
  const files = []
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (e.name.endsWith('.resrc.bin') || e.name === 'resources.xml.bin') files.push(p)
    }
  }
  walk(root)
  for (const f of files) {
    for (const group of kids(readXml(f), 'Resources')) {
      let prefixPath = '', prefixId = ''
      for (const c of group.children) {
        if (c.tag === 'SetDefaults') {
          prefixPath = c.attrs.path === './' ? '' : (c.attrs.path || '')
          prefixId = c.attrs.idprefix || ''
        } else if (c.tag === 'Image') {
          const rel = (c.attrs.path.startsWith('res/') ? c.attrs.path : prefixPath + c.attrs.path)
            .replace(/^res\//, '')
          map.set(prefixId + c.attrs.id, rel)
        }
      }
    }
  }
  return map
}

// --- преобразование уровня --------------------------------------------------
const G = 180              // WoG «сила 10» = 1800 px/с² в wob
const BALL = getEntity('game-ball').defaults()
const PIC = getEntity('picture').defaults()
const TERRAIN = getEntity('terrain').defaults()
const OBJECT = getEntity('object').defaults()
const PIPE = getEntity('pipe').defaults()
const FIELD = getEntity('field').defaults()
const LABEL = getEntity('label').defaults()
const CAMERA = getEntity('camera').defaults()
const SPARKS = getEntity('sparks').defaults()
const SIGN = getEntity('sign').defaults()
const FIRE = getEntity('fire').defaults()
const SOUND = getEntity('sound').defaults()
const POOL = getEntity('pool').defaults()

function ballLibrary(root) {
  const out = new Map()
  const dir = path.join(root, 'balls')
  for (const name of fs.readdirSync(dir)) {
    const f = path.join(dir, name, 'balls.xml.bin')
    if (fs.existsSync(f)) out.set(name, readXml(f))
  }
  return out
}

export function convertLevel({ name, scene, level, res, mats, fx, balls, strings, anims, rep }) {
  const S = scene.attrs
  // Границы: у трёх уровней их нет — считаем по содержимому.
  let minx = num(S.minx, NaN), maxx = num(S.maxx, NaN)
  let miny = num(S.miny, 0), maxy = num(S.maxy, NaN)
  if (![minx, maxx, maxy].every(Number.isFinite)) {
    const xs = [], ys = []
    for (const c of scene.children) {
      if (c.attrs.x !== undefined) { xs.push(num(c.attrs.x)); ys.push(num(c.attrs.y)) }
    }
    minx = Math.min(...xs, 0); maxx = Math.max(...xs, 0)
    miny = Math.min(...ys, 0); maxy = Math.max(...ys, 0)
    rep.miss('границы сцены не заданы — посчитаны по содержимому', name)
  }
  const W = maxx - minx, H = maxy - miny
  // Ось Y в WoG направлена вверх, в wob — вниз.
  const X = (x) => +(x - minx).toFixed(2)
  const Y = (y) => +(maxy - y).toFixed(2)
  const P = (x, y) => [X(x), Y(y)]

  const entities = []
  const media = new Map()
  // Шарниры ссылаются на тела по их именам в исходнике, а свои id мы раздаём
  // заново. Составное тело к тому же становится несколькими сущностями —
  // шарнир должен попасть на владельца сборки, иначе повиснет на одной детали.
  const byGeomId = new Map()
  let n = 0
  const id = (p) => `${p}${++n}`

  // --- гравитация: в WoG это поле на весь уровень, а не свойство сцены -------
  let gravity = { x: 0, y: 1800 }
  for (const f of kids(scene, 'linearforcefield')) {
    if (f.attrs.center !== undefined) continue
    const [fx, fy] = pair(f.attrs.force)
    gravity = { x: +(fx * G).toFixed(1), y: +(-fy * G).toFixed(1) }
    if (num(f.attrs.dampeningfactor) > 0) {
      rep.miss('сопротивление среды на весь уровень (dampeningfactor)', name)
    }
  }

  // --- геометрия ------------------------------------------------------------
  const mat = (m) => mats.get(m) || { smoothness: 0.35, restitution: 0.1 }
  // Часть тегов теперь выражается свойствами поверхности, остальные попадают
  // в отчёт. Перечисляем оба списка явно: тег, о котором мы не знаем, обязан
  // всплыть, а не потеряться в ветке «иначе ничего».
  const surfaceOf = (t) => {
    const tags = (t || '').split(',').map((x) => x.trim()).filter(Boolean)
    const out = {}
    for (const tag of tags) {
      if (tag === 'unwalkable') out.walkable = false
      else if (tag === 'walkable') out.walkable = true
      else if (tag === 'detaching') out.detaching = true
      else if (tag === 'stopsign') out.stopsign = true
      else if (tag === 'deadly' || tag === 'geomkiller') out.deadly = true
      else if (tag === 'mostlydeadly') {
        // «Почти смертельная» — не то же самое, что смертельная: в исходнике
        // она губит не всех. Ставим смертельность, но говорим об этом вслух,
        // иначе разница исчезнет молча.
        out.deadly = true
        rep.miss('«почти смертельная» поверхность стала полностью смертельной', name)
      }
      else rep.miss(`тег геометрии «${tag}»`, name)
    }
    return out
  }

  // Спрайт, натянутый на тело. У статичного он просто стоит на месте, у
  // подвижного — привязывается родством и едет вместе с телом. Координаты
  // абсолютные: система координат родителя накапливает смещение от нуля.
  const bodySprite = (attrs, parentId) => {
    if (!attrs.image) return
    const rel = res.get(attrs.image)
    const size = rel && pngSize(path.join(res.root, rel + '.png'))
    if (!size) { rep.miss('спрайт тела: файл не найден', name); return }
    const [sx, sy] = pair(attrs.imagescale, [1, 1])
    const [px, py] = pair(attrs.imagepos)
    const w = size.w * sx, h = size.h * sy
    media.set(attrs.image, rel + '.png')
    const e = { id: id('bpic'), type: 'picture', data: {
      ...PIC,
      x: +(X(px) - w / 2).toFixed(2), y: +(Y(py) - h / 2).toFixed(2),
      w: +w.toFixed(2), h: +h.toFixed(2),
      rot: +(-num(attrs.imagerot) * 180 / Math.PI).toFixed(2),
      depth: LAYERS.midground, tint: tintOf(attrs.colorize), src: rel + '.png',
    } }
    if (parentId) e.parent = parentId
    entities.push(e)
  }

  const solid = (pts, attrs, tagNote) => {
    const m = mat(attrs.material)
    const isStatic = bool(attrs.static, true)
    const surf = surfaceOf(attrs.tag)
    if (attrs.rotspeed) rep.miss('собственное вращение тела (rotspeed)', name)
    let own
    const paint = attrs.invisible ? { fill: 'transparent', edge: 'transparent' } : {}
    if (isStatic) {
      own = id('t')
      entities.push({ id: own, type: 'terrain', data: { ...TERRAIN, points: pts, smoothness: m.smoothness, ...surf, ...paint } })
    } else {
      own = id('o')
      entities.push({ id: own, type: 'object', data: {
        ...OBJECT, points: pts, static: false,
        mass: num(attrs.mass, OBJECT.mass), smoothness: m.smoothness, restitution: m.restitution,
        ...surf, ...paint,
      } })
    }
    if (tagNote) rep.miss(tagNote, name)
    const made = { id: own, isStatic, entity: entities[entities.length - 1] }
    if (attrs.id && !byGeomId.has(attrs.id)) byGeomId.set(attrs.id, made)
    return made
  }

  // Прямая — это полуплоскость: тело лежит с обратной стороны нормали. Ими
  // огорожена комната, в которой лежит уровень.
  //
  // Две вещи, которые я сначала сделал неверно.
  //
  // Ни одна из 140 прямых в примерах не имеет картинки: это НЕВИДИМЫЕ стены.
  // Рельеф с цветами по умолчанию рисовал их зелёным — то есть показывал то,
  // чего игрок видеть не должен.
  //
  // И глубина. Полуплоскость я разворачивал на две диагонали уровня, получая
  // полотнище на пол-экрана. Для преграды хватает полосы: шар за подшаг
  // проходит единицы пикселей, так что двести с запасом, а холст остаётся
  // свободным — иначе в редакторе щелчок по пустому месту попадал бы в стену.
  const WALL = 200
  for (const l of kids(scene, 'line')) {
    const [ax, ay] = pair(l.attrs.anchor)
    let [nx, ny] = pair(l.attrs.normal, [0, 1])
    const len = Math.hypot(nx, ny) || 1
    nx /= len; ny /= len
    const along = Math.abs(W) + Math.abs(H)
    const tx = -ny, ty = nx
    const pts = [
      P(ax + tx * along, ay + ty * along),
      P(ax - tx * along, ay - ty * along),
      P(ax - tx * along - nx * WALL, ay - ty * along - ny * WALL),
      P(ax + tx * along - nx * WALL, ay + ty * along - ny * WALL),
    ]
    // Стена остаётся твёрдой и сохраняет свои теги — нижняя граница во многих
    // уровнях помечена смертельной, — но не рисуется.
    solid(pts, { ...l.attrs, invisible: true })
  }

  const rectPoints = (x, y, w, h, rot) => {
    const c = Math.cos(rot), s = Math.sin(rot)
    return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
      .map(([dx, dy]) => P(x + dx * c - dy * s, y + dx * s + dy * c))
  }
  const circlePoints = (x, y, r) => {
    const seg = Math.max(12, Math.min(48, Math.round(r / 4)))
    return Array.from({ length: seg }, (_, i) => {
      const a = (i / seg) * Math.PI * 2
      return P(x + Math.cos(a) * r, y + Math.sin(a) * r)
    })
  }

  for (const r of kids(scene, 'rectangle')) {
    const s = solid(rectPoints(num(r.attrs.x), num(r.attrs.y), num(r.attrs.width),
      num(r.attrs.height), num(r.attrs.rotation)), r.attrs)
    bodySprite(r.attrs, s.isStatic ? null : s.id)
  }
  for (const c of kids(scene, 'circle')) {
    const s = solid(circlePoints(num(c.attrs.x), num(c.attrs.y), num(c.attrs.radius)), c.attrs)
    bodySprite(c.attrs, s.isStatic ? null : s.id)
  }
  // Составное тело — жёсткая сборка. Разбираем на части: части встанут на свои
  // места, но перестанут быть одним телом.
  // Составное тело — жёсткая сборка из нескольких кусков.
  //
  // Сначала я раскладывал его на отдельные тела и записывал в отчёт, что сборка
  // потеряна. Средство для неё было с самого начала: у сущности есть родитель, и
  // если у родителя жёсткое тело, точки ребёнка входят в него. Проверил на
  // Г-образной сборке, падающей на склон, — привязанная держит расстояние между
  // частями до знака, раздельная разъезжается втрое.
  //
  // Первая часть становится владельцем, остальные привязываются к ней.
  for (const g of kids(scene, 'compositegeom')) {
    const gx = num(g.attrs.x), gy = num(g.attrs.y)
    let owner = null
    for (const c of g.children) {
      let made = null
      if (c.tag === 'rectangle') {
        made = solid(rectPoints(gx + num(c.attrs.x), gy + num(c.attrs.y),
          num(c.attrs.width), num(c.attrs.height), num(c.attrs.rotation)), g.attrs)
      } else if (c.tag === 'circle') {
        made = solid(circlePoints(gx + num(c.attrs.x), gy + num(c.attrs.y), num(c.attrs.radius)), g.attrs)
      }
      if (!made) continue
      // Статичным сборка не нужна: они и так не двигаются, а лишнее родство
      // только запутало бы дерево.
      if (made.isStatic) continue
      if (!owner) owner = made.id
      else entities.find((e) => e.id === made.id).parent = owner
    }
    bodySprite(g.attrs, owner)
  }

  // --- картинки -------------------------------------------------------------
  // Глубину раскладываем по порядку, а не по абсолютной величине: шкалы у WoG и
  // wob разные, но взаимный порядок слоёв — это ровно то, что должно уцелеть.
  const layers = kids(scene, 'SceneLayer')
  const signs = kids(level, 'signpost')
  const depths = [...new Set([...layers, ...signs].map((l) => num(l.attrs.depth)))].sort((a, b) => a - b)
  const layerOf = (d) => {
    if (depths.length < 2) return LAYERS.background
    const i = depths.indexOf(num(d))
    return Math.round(LAYERS.background - 10 + (i / (depths.length - 1)) * 120)
  }

  const drawLayer = (l) => {
    const rel = res.get(l.attrs.image)
    if (!rel) { rep.miss('картинка не найдена в манифесте ресурсов', name); return }
    const size = pngSize(path.join(res.root, rel + '.png'))
    if (!size) { rep.miss('файл картинки отсутствует', name); return }
    const w = size.w * num(l.attrs.scalex, 1)
    const h = size.h * num(l.attrs.scaley, 1)
    media.set(l.attrs.image, rel + '.png')
    entities.push({ id: id('pic'), type: 'picture', data: {
      ...PIC,
      // В WoG x,y — середина картинки, у нас — левый верхний угол.
      x: +(X(num(l.attrs.x)) - w / 2).toFixed(2),
      y: +(Y(num(l.attrs.y)) - h / 2).toFixed(2),
      w: +w.toFixed(2), h: +h.toFixed(2),
      rot: +(-num(l.attrs.rotation)).toFixed(2),   // ось Y перевёрнута — знак тоже
      opacity: +num(l.attrs.alpha, 1).toFixed(3),
      depth: layerOf(l.attrs.depth),
      // Подкраска: множитель по каналу. Все значения в наборе одинаковы по
      // каналам, то есть это яркость и ничего больше.
      tint: tintOf(l.attrs.colorize),
      src: rel + '.png',
    } })
    // Покадровая анимация. Скорость — множитель времени, задержка — сдвиг
    // начала; и то и другое пересчитываем прямо в дорожки, чтобы сущности не
    // пришлось знать про чужие способы задавать время.
    if (l.attrs.anim) {
      const a = anims.get(l.attrs.anim)
      if (!a) rep.miss(`анимация «${l.attrs.anim}» не найдена`, name)
      else if (!Object.keys(a.tracks).length) rep.miss(`анимация «${l.attrs.anim}» ничего не двигает`, name)
      else {
        // Скорость бывает отрицательной — так задают ход назад, и таких
        // почти треть. Делить времена на отрицательное нельзя: дорожка
        // выворачивается наизнанку и получается отрицательная длительность.
        // Разворачиваем порядок точек, а на длительность берём модуль.
        const raw = num(l.attrs.animspeed, 1) || 1
        const speed = Math.abs(raw)
        const back = raw < 0
        const delay = num(l.attrs.animdelay, 0)
        const dur = +(a.dur / speed).toFixed(4)
        const scaled = {}
        for (const [k, pts] of Object.entries(a.tracks)) {
          const moved = pts.map(([t, v]) => [+(t / speed).toFixed(4), v])
          const dir = back
            ? moved.map(([t, v]) => [+(dur - t).toFixed(4), v]).reverse()
            : moved
          // Задержка сдвигает начало: первую точку держим на нуле, чтобы до
          // старта картинка стояла там, где её поставили.
          scaled[k] = delay
            ? [[0, dir[0][1]], ...dir.map(([t, v]) => [+(t + delay).toFixed(4), v])]
            : dir
        }
        entities[entities.length - 1].data.anim = {
          dur: +(dur + delay).toFixed(4),
          loop: true,
          ...scaled,
        }
      }
    }
    if (l.attrs.tilex || l.attrs.tiley) rep.miss('замощение картинкой (tilex/tiley)', name)
    // Разноцветная подкраска выразилась бы матрицей, а не яркостью. В этом
    // наборе таких нет, но если появятся — мы об этом узнаем.
    const cz = (l.attrs.colorize || '').split(',').map(Number)
    if (cz.length === 3 && !(cz[0] === cz[1] && cz[1] === cz[2])) {
      rep.miss('подкраска разная по каналам — яркостью не выразить', name)
    }
  }
  for (const l of layers) drawLayer(l)

  // Таблички. Сама доска рисуется так же, как любой слой, — до сих пор её не
  // было вовсе, и в сорока девяти уровнях указатели просто отсутствовали.
  //
  // А вот текст с неё не переносим. В исходнике он показывается всплывающим
  // окном по подходу игрока, и по размеру это видно: пять строк по шестьдесят
  // знаков в среднем, до двадцати трёх в пределе. Написать такое прямо в
  // уровне — не перенести содержимое, а завалить экран стеной текста.
  for (const sp of signs) {
    drawLayer(sp)
    const text = strings.get(sp.attrs.text)
    if (text === undefined) { rep.miss('текст таблички не найден в строках', name); continue }
    // Расстояние раскрытия отмеряем от размера самой доски: у большого щита
    // подходить надо ближе, чем к маленькому указателю, было бы странно.
    const rel = res.get(sp.attrs.image)
    const dim = rel && pngSize(path.join(res.root, rel + '.png'))
    const w0 = dim ? dim.w * num(sp.attrs.scalex, 1) : 120
    const h0 = dim ? dim.h * num(sp.attrs.scaley, 1) : 120
    entities.push({ id: id('sign'), type: 'sign', data: {
      ...SIGN,
      x: X(num(sp.attrs.x)), y: Y(num(sp.attrs.y)),
      r: Math.round(Math.max(70, Math.max(w0, h0) * 0.7)),
      text,
    } })
  }

  // Подписи прямо в уровне — короткие, их переносим целиком.
  for (const l of kids(scene, 'label')) {
    const text = strings.get(l.attrs.text)
    if (text === undefined) { rep.miss('подпись не найдена в строках', name); continue }
    if (/\{\d\}/.test(text)) { rep.miss('подпись с подстановкой значения', name); continue }
    entities.push({ id: id('lbl'), type: 'label', data: {
      ...LABEL,
      x: X(num(l.attrs.x)), y: Y(num(l.attrs.y)),
      text,
      size: +(24 * num(l.attrs.scale, 1)).toFixed(1),
      align: { left: 'start', right: 'end' }[l.attrs.align] || 'middle',
      rot: +(-num(l.attrs.rotation)).toFixed(2),
      depth: layerOf(l.attrs.depth),
    } })
    if (l.attrs.screenspace === 'true') rep.miss('подпись, привязанная к экрану, а не к миру', name)
  }

  // --- частицы --------------------------------------------------------------
  // Скорость и ускорение в исходнике заданы на кадр, а не на секунду: значения
  // вроде 0.2 или 12 иначе не имеют смысла. Умножаем на 60 и 3600. Ошибиться
  // здесь можно только в скорости мельтешения — на игру частицы не влияют.
  const V = 60, A = 3600
  for (const em of kids(scene, 'particles')) {
    const eff = fx.get(em.attrs.effect)
    if (!eff) { rep.miss(`эффект «${em.attrs.effect}» не найден`, name); continue }
    const [px, py] = em.attrs.pos ? pair(em.attrs.pos) : [0, 0]
    const spot = em.attrs.pos
      ? { x: X(px), y: Y(py), w: 0, h: 0 }
      // Окружающий эффект сыплется по всему уровню.
      : { x: W / 2, y: H / 2, w: W, h: H }
    const maxParts = num(eff.attrs.maxparticles, 10)
    const rate = num(eff.attrs.rate, 0)

    for (const part of eff.parts) {
      const imgs = (part.attrs.image || '').split(',').map((s2) => s2.trim()).filter(Boolean)
      const srcs = []
      let size = 32
      for (const key of imgs) {
        const rel = res.get(key)
        const dim = rel && pngSize(path.join(res.root, rel + '.png'))
        if (!dim) continue
        media.set(key, rel + '.png')
        srcs.push(rel + '.png')
        size = Math.max(size, Math.max(dim.w, dim.h))
      }
      if (!srcs.length) { rep.miss('картинка частицы не найдена', name); continue }

      const [lifeMin, lifeMax] = span(part.attrs.lifespan, 3)
      const [spMin, spMax] = span(part.attrs.speed, 1)
      const [scMin, scMax] = span(part.attrs.scale, 1)
      const [rotMin, rotMax] = span(part.attrs.rotation, 0)
      const [spinMin, spinMax] = span(part.attrs.rotspeed, 0)
      const [aax, aay] = pair(part.attrs.acceleration)
      // Живых одновременно не больше, чем успевает родиться за одну жизнь.
      const alive = rate > 0 ? Math.min(maxParts, Math.ceil(lifeMax / rate)) : maxParts

      entities.push({ id: id('fx'), type: 'sparks', data: {
        ...SPARKS, ...spot,
        srcs, size,
        count: Math.max(1, alive),
        lifeMin, lifeMax,
        speedMin: +(spMin * V).toFixed(1), speedMax: +(spMax * V).toFixed(1),
        // Ось Y перевёрнута, значит и направление тоже.
        dir: +(-num(part.attrs.movedir, 0)).toFixed(1),
        spread: Math.abs(num(part.attrs.movedirvar, 0)),
        ax: +(aax * A).toFixed(1), ay: +(-aay * A).toFixed(1),
        drag: 0,
        scaleMin: scMin, scaleMax: scMax,
        finalScale: part.attrs.finalscale === undefined ? -1 : num(part.attrs.finalscale),
        rotMin, rotMax, spinMin, spinMax,
        fade: part.attrs.fade === 'true',
        depth: layerOf(em.attrs.depth),
      } })

      if (part.attrs.dampening) rep.miss('затухание частиц (шкала не сверена)', name)
      if (part.attrs.additive === 'true') rep.miss('складывающее наложение частиц', name)
      if (part.attrs.directed === 'true') rep.miss('частица, повёрнутая по движению', name)
    }
  }

  // --- шары -----------------------------------------------------------------
  // Связи в level.xml названы по id экземпляров, а свои id мы раздаём заново,
  // поэтому сначала запоминаем соответствие, а список связей заполняем после —
  // когда все шары уже разложены и на любой из них можно сослаться.
  const byWogId = new Map()
  for (const b of kids(level, 'BallInstance')) {
    const def = balls.get(b.attrs.type)
    if (!def) { rep.miss(`определение шара отсутствует (${b.attrs.type})`, name); continue }
    const a = def.attrs
    const [kind, s1, s2] = (a.shape || 'circle,30').split(',')
    // shape задаёт диаметр: у common это 30, а его спрайт рисуется в 35 px.
    const r = kind === 'circle' ? num(s1, 30) / 2 : Math.max(num(s1, 30), num(s2, 30)) / 2
    if (kind !== 'circle') rep.miss('прямоугольный шар', name)

    // Пересчёт единиц привязан к common: обычный шар в WoG и значения wob по
    // умолчанию описывают одно и то же тело, поэтому его числа и есть опора.
    // common: mass 30, climbspeed 2.0, walkforce 500, springconstmax 9,
    // maxforce 600; в wob соответственно 1, 95, 1400, 1600, 26000.
    //
    // Массу забыть нельзя: она задаёт нагрузку, под которой работает связь.
    // Без пересчёта конструкция выходит в тридцать раз тяжелее той, на которую
    // жёсткость рассчитана, и осыпается — что и показал прогон.
    const SM = 1 / 30
    const SC = 95 / 2.0, SF = 1400 / 500, SK = 1600 / 9, SB = 26000 / 600
    const mass = +(num(a.mass, 20) * SM).toFixed(3)
    const tower = (a.towermass === undefined ? num(a.mass, 20) : num(a.towermass)) * SM
    // antigrav — множитель подъёма; знаковый вес выражает его целиком, и wob это
    // уже умеет: инерция остаётся, переворачивается только тяжесть.
    const anti = num(a.antigrav, 0)
    const built = +(tower * (1 - anti)).toFixed(3)
    const strand = kids(def, 'strand')[0]
    const pos = { x: X(num(b.attrs.x)), y: Y(num(b.attrs.y)) }


    // Якорь в WoG — такой же шар, описанный тем же balls.xml, просто
    // закреплённый. Разводить его в отдельный вид было бы выдумкой, и именно
    // она рвала связи: список ищет соседа своего типа.
    const own = { id: id('b'), type: 'game-ball', data: {
      ...BALL, ...pos,
      static: bool(a.static, false),
      r, builtR: r, sleepR: r,
      mass, builtMass: built, sleepMass: mass,
      minLinks: Math.min(2, num(a.strands, 2)),
      maxLinks: Math.max(1, num(a.strands, 2)),
      // Дальность сцепки берётся из maxlen2, а не maxlen1. По описанию формата
      // maxlen1 — предел между двумя УЖЕ прицепленными шарами, а дальность для
      // шара в руке игрока задаёт maxlen2. У обычного шара это 140 против 200,
      // и до сих пор игрок дотягивался дальше, чем должен.
      range: strand ? num(strand.attrs.maxlen2, BALL.range) : BALL.range,
      anchorable: !bool(a.grumpy, false),
      speed: +(num(a.walkspeed, 0) * 950).toFixed(1),
      climbSpeed: +(num(a.climbspeed, 2) * SC).toFixed(1),
      walkForce: +(num(a.walkforce, 500) * SF).toFixed(0),
      jump: +(pair(a.jump, [0, 0])[1] * 950).toFixed(1),
      linkRope: strand ? strand.attrs.type === 'rope' : false,
      linkSpring: strand
        ? Math.min(6000, Math.max(100, Math.round(num(strand.attrs.springconstmax, 9) * SK)))
        : BALL.linkSpring,
      linkBreak: strand
        ? Math.round(num(strand.attrs.maxforce, 600) * SB)
        : BALL.linkBreak,
      // Длина покоя переносится как есть: это длина в тех же пикселях, что и
      // координаты, никакого пересчёта не требует.
      linkRest: strand ? num(strand.attrs.minlen) : BALL.linkRest,
      wakeDist: num(a.wakedist, 0),
      // Огонь. Сила взрыва берётся как есть: сопоставлять её не с чем, а
      // толчок в пикселях в секунду — та же величина, что и всё остальное.
      burnTime: num(a.burntime, 0),
      fireLinks: !!(strand && strand.attrs.fireparticles),
      blastRadius: num(a.detonateradius, 0),
      blastForce: num(a.detonateforce, 0),
      links: [],
    } }
    byWogId.set(b.attrs.id, own)
    entities.push(own)

    for (const [attr, note] of [
      ['sticky', 'липкость шара'], ['stickyattached', 'липкость шара'],
      ['stickyunattached', 'липкость шара'], ['stuckattachment', 'липкость шара'],
      ['contains', 'шар с начинкой (contains)'], ['spawn', 'шар, порождающий другой'],
      ['material', 'материал шара'],
    ]) if (a[attr] !== undefined && a[attr] !== '0') rep.miss(note, name)
    // Гашение связи не переносим намеренно: шкалы не сопоставимы (у WoG dampfac
    // доходит до 1.9, у wob это доля от 0 до 1), а выдуманный коэффициент здесь
    // был бы хуже честного пропуска — он молча поменял бы ход конструкции.
    if (strand && strand.attrs.dampfac) rep.miss('гашение связи (шкалы не сопоставимы)', name)
    // maxlen2 в исходнике — третья длина рядом с длиной покоя и дальностью
    // сцепки. Чему она соответствует, из данных не видно, а гадать о числе,
    // которое влияет на прочность постройки, не стоит.
    // maxlen1 — предел между двумя уже прицепленными шарами. У wob дальность
    // одна, и она отдана игроку; этот второй предел выразить нечем.
    if (strand && strand.attrs.maxlen1) rep.miss('вторая дальность связи (между прицепленными)', name)
  }

  // Готовая конструкция, с которой уровень начинается.
  for (const st of kids(level, 'Strand')) {
    const a = byWogId.get(st.attrs.gb1), b = byWogId.get(st.attrs.gb2)
    if (!a || !b) { rep.miss('связь ссылается на несуществующий шар', name); continue }
    // Системный шар и игровой связать нечем: список ищет соседа своего типа.
    if (a.type !== b.type) { rep.miss('связь между шарами разных видов', name); continue }
    a.data.links.push(b.id)
    b.data.links.push(a.id)
  }

  // --- звук --------------------------------------------------------------------
  // Музыка и фоновый гул объявлены в уровне ключом, а сам файл лежит в
  // ресурсах. В этом наборе их нет ни одного: каталогов res/music и res/sounds
  // в нём просто не оказалось. Сущность звука в движке есть и работает — кормить
  // её тут нечем, и отчёт говорит об этом прямо, а не «музыка не перенесена».
  for (const [tag, label] of [['music', 'музыка'], ['loopsound', 'фоновый звук']]) {
    for (const m of kids(level, tag)) {
      const rel = res.sounds.get(m.attrs.id)
      if (!rel || !fs.existsSync(path.join(res.root, rel + '.ogg'))) {
        rep.miss(`${label}: файла нет в наборе`, name)
        continue
      }
      entities.push({ id: id('snd'), type: 'sound', data: {
        ...SOUND,
        x: W / 2, y: 40,
        src: rel + '.ogg',
        volume: tag === 'music' ? 0.6 : 0.4,
        show: false,
      } })
      rep.miss('звук нельзя залить: медиатека принимает только картинки и видео', name)
    }
  }

  // --- очаги ------------------------------------------------------------------
  for (const f of kids(level, 'fire')) {
    entities.push({ id: id('fire'), type: 'fire', data: {
      ...FIRE,
      x: X(num(f.attrs.x)), y: Y(num(f.attrs.y)),
      r: Math.max(10, num(f.attrs.radius, 60)),
    } })
  }

  // --- труба ----------------------------------------------------------------
  //
  // Выход уровня отдельной сущностью не нужен, и это выяснилось замером, а не
  // рассуждением. В исходнике он записан отдельно, и я держал его в отчёте как
  // непереносимое — сорок три штуки в трёх четвертях уровней. На деле его
  // положение во всех сорока трёх случаях совпадает с ПЕРВОЙ вершиной трубы,
  // то есть с её устьем, а радиус у всех один и тот же (75) и потому не несёт
  // об уровне никаких сведений. Труба и есть выход.
  //
  // Осталось от него только одно настоящее свойство — отбор по виду шара.
  for (const p of kids(level, 'pipe')) {
    const pts = kids(p, 'Vertex').map((v) => P(num(v.attrs.x), num(v.attrs.y)))
    if (pts.length >= 2) entities.push({ id: id('pipe'), type: 'pipe', data: { ...PIPE, points: pts } })
  }
  for (const e of kids(level, 'levelexit')) {
    // Отбор перечисляет виды шаров, которым можно выйти. Выразить его нечем:
    // вид шара в wob не назван — экземпляр везёт свои свойства сам, имени у
    // набора свойств нет, и сослаться на него из трубы не на что.
    if (e.attrs.filter) rep.miss("выход пускает только некоторые виды шаров", name)
    const [ex, ey] = pair(e.attrs.pos)
    const mouths = entities.filter((x) => x.type === 'pipe').map((x) => x.data.points[0])
    const far = mouths.length
      ? Math.min(...mouths.map(([mx, my]) => Math.hypot(mx - X(ex), my - Y(ey))))
      : Infinity
    // Если вдруг попадётся набор, где выход стоит не на устье, мы об этом
    // узнаем, а не унесём тихую ошибку.
    if (far > 5) rep.miss('выход уровня стоит не на устье трубы', name)
  }

  // --- что не поместилось ---------------------------------------------------
  // Шарниры.
  //
  // Ось задаётся точкой. Если её никто не делит, тело висит на ней и качается;
  // если два тела указали одну точку, они поворачиваются друг относительно
  // друга. Второе тело есть у половины шарниров, и различать эти случаи по
  // ссылке не нужно — достаточно места.
  for (const h of kids(scene, 'hinge')) {
    const [axw, ayw] = pair(h.attrs.anchor)
    const anchor = P(axw, ayw)
    const a = byGeomId.get(h.attrs.body1)
    const b = h.attrs.body2 ? byGeomId.get(h.attrs.body2) : null
    if (!a || (h.attrs.body2 && !b)) { rep.miss('шарнир ссылается на неизвестное тело', name); continue }

    // Предел поворота, у которого верх и низ совпадают, — это запрет поворота,
    // то есть жёсткая сварка, а не шарнир. Для неё есть родство.
    const lo = num(h.attrs.lostop, NaN), hi = num(h.attrs.histop, NaN)
    if (Number.isFinite(lo) && Number.isFinite(hi) && lo === hi) {
      if (b && !a.isStatic && !b.isStatic) b.entity.parent = a.id
      continue
    }
    if (Number.isFinite(lo) && Number.isFinite(hi)) rep.miss('пределы поворота шарнира', name)
    if (h.attrs.bounce) rep.miss('отскок шарнира на упоре', name)

    for (const side of [a, b]) {
      if (!side || side.isStatic) continue
      side.entity.data.pivots = [...(side.entity.data.pivots || []), anchor]
    }
    if (a.isStatic || (b && b.isStatic)) rep.miss('шарнир на неподвижном теле', name)
  }

  for (const [tag, note] of [
    ['button', 'кнопка'], ['buttongroup', 'группа кнопок'],
    ['motor', 'мотор сцены'],
    ['radialforcefield', 'радиальное поле (есть аналог, но не перенесено)'],
  ]) {
    const c = kids(scene, tag).length
    if (c) rep.miss(note, name, c)
  }
  // Ограниченные области. Поле на весь уровень — это гравитация, оно уже учтено
  // выше; здесь только то, что действует в своих границах.
  for (const f of kids(scene, 'linearforcefield')) {
    if (f.attrs.center === undefined) continue
    const [cxw, cyw] = pair(f.attrs.center)
    const w0 = num(f.attrs.width), h0 = num(f.attrs.height)
    const cx = X(cxw), cy = Y(cyw)

    if (f.attrs.geomonly === 'true') rep.miss('поле, действующее только на геометрию (geomonly)', name)
    if (f.attrs.enabled === 'false') rep.miss('поле, выключенное на старте (enabled=false)', name)

    // Вода в исходнике — статичный прямоугольник с постоянной выталкивающей
    // силой и сопротивлением. Ни течения, ни изменения формы: частицы ей не
    // нужны вовсе.
    //
    // Сначала я отправлял её в настоящую жидкость, обобщив с одного образца, у
    // которого сила случайно была нулевой. По всем двадцати восьми видно, что
    // это не так: сила есть у двадцати одного.
    if (f.attrs.water === 'true') {
      const [, upw] = pair(f.attrs.force)
      // Плотность — во сколько раз выталкивание сильнее тяжести. Отношение
      // безразмерно, поэтому берётся из исходника без всякого пересчёта:
      // сила 20 при тяжести 10 значит двойку, то есть тело плавает наполовину.
      const gy = Math.abs(gravity.y) || 1800
      const density = +((upw * G) / gy).toFixed(2)
      if (density <= 0) rep.miss('вода без выталкивающей силы — в ней тонут', name)
      const damp = num(f.attrs.dampeningfactor)
      if (!damp) rep.miss('вода без затухания — взято значение по умолчанию', name)
      entities.push({ id: id('pool'), type: 'pool', data: {
        ...POOL,
        x: cx, y: cy, w: Math.abs(w0), h: Math.abs(h0),
        density: Math.max(0, density),
        drag: damp || POOL.drag,
      } })
      continue
    }

    const [fx, fy] = pair(f.attrs.force)
    entities.push({ id: id('ff'), type: 'field', data: {
      ...FIELD,
      x: cx, y: cy, w: Math.abs(w0), h: Math.abs(h0),
      ax: +(fx * G).toFixed(1),
      ay: +(-fy * G).toFixed(1),
      // antigrav в исходнике означает «не разбирает веса», то есть ускорение.
      // Без него это сила, и тяжёлое сопротивляется сильнее.
      byMass: f.attrs.antigrav !== 'true',
      damping: num(f.attrs.dampeningfactor),
      show: false,
    } })
    if (num(f.attrs.dampeningfactor)) {
      rep.miss('затухание поля взято в исходных единицах — шкала не сверена', name)
    }
  }
  for (const [tag, note] of [
    ['endoncollision', 'конец по столкновению'],
    ['endonmessage', 'конец по сообщению'], ['targetheight', 'целевая высота'],
  ]) {
    const c = kids(level, tag).length
    if (c) rep.miss(note, name, c)
  }

  // --- камера ---------------------------------------------------------------
  // В исходнике камер две — под 4:3 и под широкий экран. Берём широкую: окно
  // wob по умолчанию 1600x900, то есть тоже широкое.
  //
  // Приближение задаёт не размер окна, а во сколько раз мир увеличен, поэтому
  // видимая часть равна расчётному экрану, делённому на приближение. Проверил
  // по десятку уровней: 1280 делить на endzoom совпадает с шириной сцены с
  // точностью до процента — значит расчётный экран именно такой.
  const WIDE_W = 1280, WIDE_H = 720
  for (const c of kids(level, 'camera')) {
    if (c.attrs.aspect !== 'widescreen') continue
    const zoom = num(c.attrs.endzoom)
    if (!zoom) { rep.miss('камера без конечного вида — окно встанет по умолчанию', name); continue }
    const [ex, ey] = pair(c.attrs.endpos)
    const pois = kids(c, 'poi')

    // У точки в исходнике записано время перелёта ДО неё. У нас — время от неё
    // до следующей, поэтому список съезжает на одну: последняя точка исходника
    // и есть конечный вид, а её время перелёта достаётся предпоследней.
    const shots = pois.slice(0, -1).map((poi, i) => {
      const [px, py] = pair(poi.attrs.pos)
      const pz = num(poi.attrs.zoom) || zoom
      return {
        x: X(px), y: Y(py),
        w: Math.round(WIDE_W / pz),
        pause: num(poi.attrs.pause),
        travel: num(pois[i + 1].attrs.traveltime),
      }
    })

    entities.push({ id: id('cam'), type: 'camera', data: {
      ...CAMERA,
      x: X(ex), y: Y(ey),
      w: Math.round(WIDE_W / zoom),
      h: Math.round(WIDE_H / zoom),
      shots,
      show: false,
    } })
  }

  const goal = num(level.attrs.ballsrequired, 1)
  return {
    level: {
      id: `wog-${name.toLowerCase()}`,
      name,
      width: Math.round(W), height: Math.round(H),
      gravity, goal,
      hot: [],
      entities,
    },
    media,
  }
}

// --- сборка -----------------------------------------------------------------
async function main() {
  const args = process.argv.slice(2)
  const root = args[0]
  if (!root) {
    console.error('нужен путь к каталогу res\n'
      + '  node tools/import-wog.mjs <res> [--out каталог] [--check]\n'
      + '                            [--upload http://localhost:8000] [--email ...] [--cookie ...]')
    process.exit(2)
  }
  const opt = (k, d) => { const i = args.indexOf(k); return i === -1 ? d : args[i + 1] }
  const out = opt('--out', 'wog-import')
  const doCheck = args.includes('--check')
  const upload = opt('--upload', null)
  const email = opt('--email', 'author@wob.local')
  const cookie = opt('--cookie', null)
  const mediaBase = opt('--media-base', '')

  const res = resourceMap(root)
  res.root = root
  const mats = materials(root)
  const fx = effects(root)
  const balls = ballLibrary(root)
  const strings = textCatalogue(root)
  // Анимации общие на весь набор: восемнадцать файлов на двести восемьдесят два
  // применения. Разбираем каждый по разу.
  const anims = new Map()
  const animDir = path.join(root, 'anim')
  if (fs.existsSync(animDir)) {
    for (const f of fs.readdirSync(animDir)) {
      if (!f.endsWith('.anim.binltl')) continue
      try {
        const a = readAnim(path.join(animDir, f))
        anims.set(f.replace('.anim.binltl', ''), { tracks: toTracks(a), dur: a.times.at(-1) || 0 })
      } catch { /* повреждённый файл — просто не будет анимации */ }
    }
  }
  const rep = new Report()

  const levelsDir = path.join(root, 'levels')
  const names = fs.readdirSync(levelsDir).filter((n) =>
    fs.existsSync(path.join(levelsDir, n, `${n}.level.bin`)))

  const levels = []
  const allMedia = new Map()
  for (const name of names) {
    const dir = path.join(levelsDir, name)
    try {
      const r = convertLevel({
        name,
        scene: readXml(path.join(dir, `${name}.scene.bin`)),
        level: readXml(path.join(dir, `${name}.level.bin`)),
        res, mats, fx, balls, strings, anims, rep,
      })
      levels.push(r.level)
      for (const [k, v] of r.media) allMedia.set(k, v)
    } catch (e) {
      rep.miss(`уровень не собрался целиком: ${e.message}`, name)
    }
  }

  // Форму пакета не выдумываем: её задаёт клиент в core/library.js, и сервер
  // отказывает всему, что не назвалось этим форматом. Собственная выдумка
  // «version: 1 и четыре списка» выглядела правдоподобно и не принималась.
  const bundle = {
    format: 'goo-bundle',
    version: 1,
    kind: 'library',
    stories: [{
      id: 'wog', title: 'World of Goo (импорт)', cover: '',
      chapters: ['wog-ch1'], hot: [], start: 'wog-ch1',
    }],
    chapters: [{
      id: 'wog-ch1', storyId: 'wog', title: 'Всё подряд', image: '', map: '',
      canvas: { w: 1600, h: 900 }, hot: [],
      nodes: levels.map((l, i) => ({
        id: `nd-${l.id}`, levelId: l.id,
        x: 6 + (i % 10) * 9, y: 10 + Math.floor(i / 10) * 14,
        next: i + 1 < levels.length ? [`nd-${levels[i + 1].id}`] : [],
      })),
    }],
    levels,
    assets: [],
  }

  // --- адреса картинок ------------------------------------------------------
  // Внутри уровня лежит относительный путь. Чем он станет — зависит от того,
  // куда мы едем: без отправки это просто префикс, с отправкой — адрес,
  // который вернула медиатека.
  const pictures = levels.flatMap((l) => l.entities.filter((e) => e.type === 'picture'))
  const sent = []

  if (upload) {
    const base = upload.replace(/\/$/, '')
    if (cookie) useCookie(cookie)
    else {
      const user = await signIn(base, email)
      console.log(`вошли как ${user.email}`)
    }

    const files = [...new Set(pictures.map((e) => e.data.src))]
    console.log(`картинок к заливке: ${files.length}`)
    let last = 0
    const { map, failed } = await uploadMedia(base, root, files, (done, total) => {
      // Заливка идёт минуту, и молчащая минута неотличима от зависания.
      if (done === total || done - last >= 50) { last = done; process.stdout.write(`  ${done}/${total}\r`) }
    })
    process.stdout.write('\n')

    for (const e of pictures) {
      const url = map.get(e.data.src)
      if (url) e.data.src = url
      // Не залилось — оставляем путь как есть: пустой src нарисует рамку, и
      // автор увидит, чего не хватает, вместо молчаливой дыры.
    }
    if (failed.length) {
      console.log(`не залилось: ${failed.length}`)
      for (const f of failed.slice(0, 5)) console.log('   ' + f)
    }

    const result = await sendBundle(base, bundle)
    sent.push(
      '',
      'ОТПРАВЛЕНО НА СЕРВЕР:',
      `  историй: ${result.stories?.length ?? 0}`,
      `  картинок залито: ${map.size} из ${files.length}`,
      ...(result.warnings || []).slice(0, 10).map((w) => `  ! ${w}`),
    )
    console.log(`отправлено: историй ${result.stories?.length ?? 0}, предупреждений ${(result.warnings || []).length}`)
  } else if (mediaBase) {
    for (const e of pictures) e.data.src = mediaBase + e.data.src
  }

  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(path.join(out, 'bundle.json'), JSON.stringify(bundle, null, 1))
  fs.writeFileSync(path.join(out, 'media.json'),
    JSON.stringify([...allMedia].map(([id, file]) => ({ id, file })), null, 1))

  // Прогон в движке: считаем не «упало ли», а сохранилось ли то, что собрали.
  const checks = []
  if (doCheck) {
    let alive = 0, held = 0, withStruct = 0, broke = 0, instantLoss = 0
    const instantLevels = []
    const slow = []
    for (const lv of levels) {
      const want = lv.entities
        .filter((e) => e.type === 'game-ball' && e.data.links?.length)
        .reduce((a, e) => a + e.data.links.length, 0) / 2
      const t0 = Date.now()
      try {
        const w = new World(lv)
        // Шар, погибший на первом же тике, не проиграл — он был поставлен туда,
        // где его убивает. Обычно это значит, что мы неверно перенесли
        // геометрию, и такое обязано быть на виду, а не растворяться в общем
        // числе потерь за прогон.
        let atOnce = 0
        w.on('ball:lost', () => { atOnce++ })
        w.step(1 / 60)
        if (atOnce) { instantLoss += atOnce; instantLevels.push(`${lv.name} (${atOnce})`) }
        const built = w.physics.links.length
        for (let i = 0; i < 180; i++) w.step(1 / 60)
        const ok = w.instances.every((i) => {
          const pts = i.rt?.verts || (i.rt?.p ? [i.rt.p] : [])
          return pts.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y))
        })
        if (ok) alive++
        if (want) {
          withStruct++
          if (built < want) broke++
          else if (w.physics.links.length >= want * 0.8) held++
        }
      } catch (e) {
        checks.push(`  ${lv.name}: ${e.message.slice(0, 80)}`)
      }
      // Уровень, который считается дольше, чем длится, в браузере будет
      // тормозить. Это не поломка преобразования, но знать об этом надо, и
      // узнавать лучше здесь, а не от игрока.
      const spent = Date.now() - t0
      if (spent > 3000) slow.push(`${lv.name} (${(spent / 1000).toFixed(1)} с на 3 с игры)`)
    }
    checks.unshift(
      '',
      'ПРОГОН В ДВИЖКЕ (3 секунды):',
      `  живыми досчитали: ${alive} из ${levels.length}`,
      `  уровней с готовой постройкой: ${withStruct}`,
      `  постройка устояла: ${held}`,
      `  постройка собралась не полностью: ${broke}`,
      `  шаров погибло на первом тике: ${instantLoss}` + (instantLevels.length ? ` — ${instantLevels.join(', ')}` : ''),
      `  считаются медленнее, чем идут: ${slow.length}` + (slow.length ? ` — ${slow.join(', ')}` : ''),
    )
  }

  const ents = levels.reduce((a, l) => a + l.entities.length, 0)
  const byType = {}
  for (const l of levels) for (const e of l.entities) byType[e.type] = (byType[e.type] || 0) + 1
  const lines = [
    `уровней собрано: ${levels.length} из ${names.length}`,
    `сущностей: ${ents}  (${Object.entries(byType).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')})`,
    `картинок к заливке: ${allMedia.size}`,
    '',
    'НЕ ПЕРЕНЕСЕНО (сколько уровней задето, сколько штук всего):',
    ...rep.lines(names.length),
    ...checks,
    ...sent,
  ]
  fs.writeFileSync(path.join(out, 'report.txt'), lines.join('\n') + '\n')
  console.log(lines.join('\n'))
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1 })
}
