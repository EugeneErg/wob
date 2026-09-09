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
import { sample } from '../src/core/anim.js'
import '../src/entities/index.js'
import { World } from '../src/core/world.js'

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
        } else if (c.tag === 'Sound') {
          // Звуки читались... нет, не читались: этой ветки тут не было вовсе,
          // и `map.sounds` всегда оставалась пустой. Отчёт при этом честно
          // писал «файла нет в наборе» про файл, который никто не искал, — и
          // выглядело это как отсутствие материала, а не как пропуск в разборе.
          const rel = (c.attrs.path.startsWith('res/') ? c.attrs.path : prefixPath + c.attrs.path)
            .replace(/^res\//, '')
          sounds.set(prefixId + c.attrs.id, rel)
        }
      }
    }
  }
  return map
}

// --- преобразование уровня --------------------------------------------------
const G = 180              // WoG «сила 10» = 1800 px/с² в wob

// Слои. Названы здесь, а не взяты из globals.js, по той же причине, что и
// заготовки: конвертер не должен зависеть от клиента. Числа сверяет
// tests/importfields.mjs.
const LAYERS = { background: -60, ground: -20, midground: 0, structure: 5, body: 20, overlay: 70 }

// ЗАГОТОВКИ СУЩНОСТЕЙ
//
// Раньше они брались из реестра движка: `getEntity('picture').defaults()`. Это
// было удобно и неверно по двум причинам сразу.
//
// Первая: сохранённый уровень обязан быть полным. Если поле приезжает из
// умолчания, то правка умолчания меняет уже сохранённые уровни задним числом —
// поломка, которую никто не заметит, потому что данные при этом не менялись.
//
// Вторая: конвертер, спрашивающий реестр, привязан к клиенту. Ему это ни к
// чему — его дело чужой формат, а не устройство сущностей.
//
// Поэтому каждое поле названо здесь, числом и причиной. Совпадение набора
// полей с реестром — не соглашение, а проверка: tests/importfields.mjs сверяет
// собранный пакет с сущностями и падает, если у сущности появилось поле,
// которого конвертер не заполняет.

const BALL = {
  x: 0, y: 0,
  r: 13, builtR: 13, sleepR: 13,          // все три задаются из shape=""
  mass: 1, builtMass: 1, sleepMass: 1,    // из mass= и towermass=
  opacity: 1,             // в исходнике шар всегда непрозрачен
  anchorable: true, static: false,
  asleep: false,          // спящими шары становятся по ходу игры, а не в файле
  minLinks: 2, maxLinks: 3,
  links: [],
  range: 165, jump: 470, speed: 95, climbSpeed: 95, walkForce: 1400,
  dropMax: 190,           // предела падения в исходнике нет; берём как у wob
  linkSpring: 1600, linkRest: 0,
  linkDamping: 0.25,      // dampfac не переносим: шкалы не сопоставимы, см. отчёт
  linkBreak: 26000, linkRope: false,
  burnTime: 0, fireLinks: true,
  blastRadius: 0, blastForce: 0,
  fireColor: '#ff9a3c',   // огонь в исходнике рисуется частицами, цвета у него нет
  wakeDist: 0,
  // Цвет тела и связки — то, что достаётся виду, у которого нет картинок.
  color: '#e2704a', linkColor: '#f0b48c',
  // Части: слоёные спрайты вида шара. Заполняются из описания вида.
  parts: [],
  // Волны: синусная анимация частей по позам. Оттуда же.
  waves: [],
  // Размер шара в отдельных позах: в исходнике statescales.
  sizes: [],
  // Звуки на события: 369 записей в наборе.
  sounds: [],
  // Связка картинкой: в исходнике связь — всегда растр, а не линия.
  linkSrc: '', linkWidth: 0.6,
  // Засасывание. В исходнике это suckable, и у трети видов оно выключено.
  suckable: true,
}

const PIC = {
  x: 0, y: 0, w: 320, h: 200, rot: 0, opacity: 1, depth: 0, src: '',
  fit: 'none',            // рамка считается из размера файла — подгонять нечего
  tint: 1,
  // Зеркалят в исходнике отрицательным масштабом, а такого нет ни у одного слоя.
  flipX: false, flipY: false,
  anim: [], animDur: 0, animLoop: true,
}

const TERRAIN = {
  points: [], smoothness: 0.35,
  walkable: true, deadly: false, detaching: false, stopsign: false,
  fill: '#2a3326', edge: '#66804f',
}

const OBJECT = {
  points: [], mass: 6, smoothness: 0.4, restitution: 0.1, static: false,
  walkable: true, deadly: false, detaching: false, stopsign: false,
  pivots: [],
  fill: '#5c5346', edge: '#8d7f68',
}

const PIPE = {
  points: [],
  radius: 30,             // в исходнике труба нарисована картинками, радиуса нет
  power: 1,
  color: '#4c93c4', inner: '#0d1a24',
}

const FIELD = {
  x: 0, y: 0, w: 300, h: 200, ax: 0, ay: -900, byMass: false, damping: 0,
  signal: '', invert: false,   // включателей у поля в исходнике нет
  show: true, color: '#7fb6cc',
}

const LABEL = {
  x: 0, y: 0, text: 'Text', size: 28, align: 'middle', rot: 0,
  color: '#f2ead8', outline: '#1b1710',   // цвет подписи в исходнике не задан
  depth: 5,
}

const CAMERA = {
  x: 800, y: 450, w: 1600, h: 900, shots: [],
  signal: '',             // пролёт в исходнике всегда идёт с начала уровня
  show: true, color: '#e8c46a',
}

const SPARKS = {
  x: 0, y: 0, w: 0, h: 0, srcs: [], size: 32, count: 12,
  lifeMin: 2, lifeMax: 3, speedMin: 40, speedMax: 90,
  dir: -90, spread: 20, ax: 0, ay: 0, drag: 0,
  scaleMin: 0.5, scaleMax: 1, finalScale: -1,
  rotMin: 0, rotMax: 0, spinMin: 0, spinMax: 0,
  fade: true,
  opacity: 1,             // прозрачность частиц задаётся их картинками
  depth: 2,
}

const SIGN = {
  x: 0, y: 0, r: 90, text: 'Sign', size: 22,
  color: '#f2ead8', panel: '#241f18', edge: '#8a7a5c',   // табличка в исходнике — картинка
  depth: 65,
}

const FIRE = {
  x: 0, y: 0, r: 60,
  signal: '', invert: false,   // очаг в исходнике горит всегда
  show: true, color: '#ff9a3c',
}

const SOUND = {
  x: 0, y: 0, src: '', volume: 0.7, loop: true,
  signal: '', invert: false,   // музыка и гул в исходнике играют весь уровень
  show: true, color: '#8fb36a',
}

const POOL = {
  x: 0, y: 0, w: 600, h: 300, density: 2, drag: 4,
  waves: true,            // рябь — оформление, в исходнике её нечем задать
  color: '#2f6f8f', surface: '#9fd8ef',
}

const TRK = {
  x: 0, y: 0,
  keys: [{ t: 0, dx: 0, dy: 0, rot: 0 }],
  dur: 2, loop: true,
  signal: '', invert: false,   // дорожка идёт с начала уровня
  show: false,            // это перенесённое движение, а не чертёж для автора
  color: '#c8a2e0',
}

// Наружу — для сторожа. Он сверяет эти наборы с реестром движка и падает, если
// у сущности появилось поле, которого конвертер не заполняет, или исчезло то,
// которое он всё ещё кладёт.
export const BLANKS = {
  'game-ball': BALL, picture: PIC, terrain: TERRAIN, object: OBJECT, pipe: PIPE,
  field: FIELD, label: LABEL, camera: CAMERA, sparks: SPARKS, sign: SIGN,
  fire: FIRE, sound: SOUND, pool: POOL, track: TRK,
}
export const USED_LAYERS = LAYERS

// Взять из набора дорожек только названные и только непустые.
const pick = (tracks, names) => Object.fromEntries(
  names.filter((k) => tracks[k]?.length).map((k) => [k, tracks[k]]),
)

// Дорожки «по свойству» — в кадры «по моменту»: сущность хранит одну строку на
// момент со всеми значениями сразу, а в исходнике у каждого свойства свои
// времена. Сводим на объединение моментов и досчитываем недостающее выборкой —
// между точками всё равно линейно, так что новых точек это не выдумывает.
//
// Строка всегда полная: чего в исходнике не было, то берёт нейтральное значение
// из `base`. Дырка в строке показалась бы в инспекторе пустой клеткой, а
// пустая клетка читается как ноль — для масштаба это исчезнувшая картинка.
function keysOf(tracks, base) {
  const names = Object.keys(base)
  const times = [...new Set(names.flatMap((k) => (tracks[k] || []).map(([t]) => t)))].sort((a, b) => a - b)
  return times.map((t) => {
    const row = { t }
    for (const k of names) row[k] = tracks[k] ? +sample(tracks[k], t).toFixed(4) : base[k]
    return row
  })
}

// --- виды шаров -------------------------------------------------------------
//
// Вид собирается один раз на тип и кладётся ассетом; экземпляры ссылаются.
// Собранные виды копятся здесь и уезжают в пакет вместе с уровнями.
const BALL_KINDS = new Map()

export const assetIdOf = (type) => `wog-ball-${type.toLowerCase()}`

// Позы. В исходнике их тринадцать, у нас двенадцать: `tank` — экран сборного
// бака между уровнями, а не состояние шара в мире, и ни одна часть в наборе не
// видна только в нём.
const POSE_OF = {
  attached: 'built', climbing: 'climb', detaching: 'pull', dragging: 'drag',
  falling: 'fall', pipe: 'pipe', sleeping: 'asleep', standing: 'stand',
  stuck: 'stuck', stuck_attached: 'stuckBuilt', stuck_detaching: 'stuckPull',
  walking: 'walk',
}
const posesOf = (list) => (list || '').split(',')
  .map((s) => POSE_OF[s.trim()]).filter(Boolean)

// Первое из перечисленного через запятую. В исходнике игра берёт случайную на
// каждый шар; у нас это выражается несколькими частями с общим номером выбора,
// и номер раздаётся ниже.
const firstOf = (v) => (v || '').split(',')[0].trim()

function ballKind(type, def, m, res, media, rep, level) {
  if (BALL_KINDS.has(type)) return BALL_KINDS.get(type)

  const a = def.attrs
  const { r, mass, built, strand, SC, SF, SK, SB } = m

  // Картинка части. Путь в медиатеке тот же, что у картинок уровня: имя из
  // манифеста ресурсов, файл рядом с ним.
  const pic = (imageId) => {
    const rel = res.get(imageId)
    if (!rel) { rep.miss(`картинка шара отсутствует (${imageId})`, level); return '' }
    media.set(imageId, rel + '.png')
    return rel + '.png'
  }

  // Пропорция картинки: ширина к высоте. Без неё часть рисуется квадратом, и
  // тело блока — картинка 200×50 — становится кругом. Размер читается из
  // заголовка PNG, как и у картинок уровня.
  const aspectOf = (imageId) => {
    const rel = res.get(imageId)
    const size = rel && pngSize(path.join(res.root, rel + '.png'))
    return size && size.h ? +(size.w / size.h).toFixed(4) : 1
  }

  // Части. Смещение и размеры в исходнике — пиксели относительно середины шара;
  // у нас доли радиуса, потому что шар меняет размер между профилями и части
  // обязаны ехать с ним. Ось Y перевёрнута, как и везде.
  const parts = []
  const picks = new Map()
  for (const p of kids(def, 'part')) {
    const names = (p.attrs.image || '').split(',').map((x) => x.trim()).filter(Boolean)
    // Несколько картинок — несколько частей с общим номером выбора: игра берёт
    // одну на шар. Одна картинка — номер не нужен.
    const group = names.length > 1 ? (picks.get(p.attrs.name) ?? picks.set(p.attrs.name, picks.size + 1).get(p.attrs.name)) : 0
    const [sp, along, across] = (p.attrs.stretch || '').split(',').map(Number)
    const xr = (p.attrs.xrange || '').split(',').map(Number)
    const yr = (p.attrs.yrange || '').split(',').map(Number)
    // x и y бывают отрезком: тогда в исходнике место случайно у каждого шара.
    // Берём середину — разброс положения частей мы пока не переносим.
    const mid = (v) => {
      const n = (v || '0').split(',').map(Number)
      return n.length > 1 ? (n[0] + n[1]) / 2 : (n[0] || 0)
    }

    for (const imageId of names) {
      parts.push({
        name: p.attrs.name || 'part',
        src: pic(imageId),
        poses: posesOf(p.attrs.state),
        dx: +(mid(p.attrs.x) / r).toFixed(4),
        dy: +(-mid(p.attrs.y) / r).toFixed(4),
        scale: num(p.attrs.scale, 1),
        layer: num(p.attrs.layer, 0),
        rotate: bool(p.attrs.rotate, false),
        aspect: aspectOf(imageId),
        pick: group,
        pupil: p.attrs.pupil ? pic(firstOf(p.attrs.pupil)) : '',
        // pupilinset — расстояние от КРАЯ глаза до зрачка, в пикселях.
        pupilInset: +(num(p.attrs.pupilinset, 0) / r).toFixed(4),
        pupilSize: 0.3,
        // stretch = {скорость},{вдоль},{поперёк}: тянет ДВИЖЕНИЕ шара.
        speedRef: Number.isFinite(sp) ? sp : 0,
        stretchAlong: Number.isFinite(along) ? along : 1,
        stretchAcross: Number.isFinite(across) ? across : 1,
        // xrange/yrange — отрезок, в котором часть болтается при движении. Если
        // их нет, часть стоит: так сказано в описании формата.
        dxMin: xr.length > 1 ? +((xr[0] - mid(p.attrs.x)) / r).toFixed(4) : 0,
        dxMax: xr.length > 1 ? +((xr[1] - mid(p.attrs.x)) / r).toFixed(4) : 0,
        dyMin: yr.length > 1 ? +(-(yr[1] - mid(p.attrs.y)) / r).toFixed(4) : 0,
        dyMax: yr.length > 1 ? +(-(yr[0] - mid(p.attrs.y)) / r).toFixed(4) : 0,
      })
    }
  }

  // Волны. Разброс оборачивает группу синусов, и группу терять нельзя: у ходьбы
  // качаются тело и оба глаза, и если каждому достанется своя фаза, походка
  // развалится. Поэтому обёртке даётся номер, общий для всех её синусов.
  const waves = []
  let group = 0
  for (const v of kids(def, 'sinvariance')) {
    group += 1
    const vFreq = num(v.attrs.freq, 0)
    const vAmp = num(v.attrs.amp, 0)
    const vShift = num(v.attrs.shift, 0)

    for (const w of kids(v, 'sinanim')) {
      const scale = w.attrs.type === 'scale'
      const axis = w.attrs.axis === 'y' ? 'y' : 'x'
      const prop = scale ? (axis === 'y' ? 'sy' : 'sx') : (axis === 'y' ? 'dy' : 'dx')
      // Размах у переноса — пиксели, у масштаба — множитель. Перенос делим на
      // радиус: у нас он в долях. И переворачиваем по y вместе с осью.
      const amp = scale
        ? num(w.attrs.amp, 0)
        : +(num(w.attrs.amp, 0) / r * (axis === 'y' ? -1 : 1)).toFixed(4)

      for (const part of (w.attrs.part || '').split(',').map((x) => x.trim()).filter(Boolean)) {
        for (const pose of posesOf(w.attrs.state)) {
          waves.push({
            part, pose, prop,
            freq: num(w.attrs.freq, 0),
            amp,
            shift: num(w.attrs.shift, 0),
            group,
            vFreq, vAmp: scale ? vAmp : +(vAmp / r).toFixed(4), vShift,
          })
        }
      }
    }
  }

  // Размер по позе: statescales — пары «состояние, множитель».
  const sizes = []
  const ss = (a.statescales || '').split(',').map((x) => x.trim()).filter(Boolean)
  for (let i = 0; i + 1 < ss.length; i += 2) {
    const pose = POSE_OF[ss[i]]
    if (pose) sizes.push({ pose, scale: num(ss[i + 1], 1) })
  }

  // Звуки на события. У одного события в исходнике бывает несколько файлов —
  // игра берёт случайный; мы пока берём первый и отмечаем остальное в отчёте.
  const sounds = []
  for (const sn of kids(def, 'sound')) {
    const names = (sn.attrs.id || '').split(',').map((x) => x.trim()).filter(Boolean)
    if (!names.length || !sn.attrs.event) continue
    if (names.length > 1) rep.miss('несколько звуков на одно событие — берём первый', level, names.length - 1)
    const rel = res.sounds?.get(names[0])
    if (!rel) { rep.miss(`звук отсутствует (${names[0]})`, level); continue }
    media.set(names[0], rel + '.ogg')
    sounds.push({ event: sn.attrs.event, src: rel + '.ogg', volume: 1 })
  }

  const data = {
    ...BALL,
    sounds,
    static: bool(a.static, false),
    r, builtR: r, sleepR: r,
    mass, builtMass: built, sleepMass: mass,
    minLinks: Math.min(2, num(a.strands, 2)),
    maxLinks: Math.max(1, num(a.strands, 2)),
    // Дальность сцепки берётся из maxlen2, а не maxlen1: по описанию формата
    // maxlen1 — предел между двумя УЖЕ прицепленными шарами.
    range: strand ? num(strand.attrs.maxlen2, BALL.range) : BALL.range,
    anchorable: !bool(a.grumpy, false),
    suckable: bool(a.suckable, true),
    speed: +(num(a.walkspeed, 0) * 950).toFixed(1),
    climbSpeed: +(num(a.climbspeed, 2) * SC).toFixed(1),
    walkForce: +(num(a.walkforce, 500) * SF).toFixed(0),
    jump: +(pair(a.jump, [0, 0])[1] * 950).toFixed(1),
    linkRope: strand ? strand.attrs.type === 'rope' : false,
    linkSpring: strand
      ? Math.min(6000, Math.max(100, Math.round(num(strand.attrs.springconstmax, 9) * SK)))
      : BALL.linkSpring,
    linkBreak: strand ? Math.round(num(strand.attrs.maxforce, 600) * SB) : BALL.linkBreak,
    linkRest: strand ? num(strand.attrs.minlen) : BALL.linkRest,
    linkSrc: strand?.attrs.image ? pic(firstOf(strand.attrs.image)) : '',
    wakeDist: num(a.wakedist, 0),
    burnTime: num(a.burntime, 0),
    fireLinks: !!(strand && strand.attrs.fireparticles),
    blastRadius: num(a.detonateradius, 0),
    blastForce: num(a.detonateforce, 0),
    parts, waves, sizes,
    links: [],
    x: 0, y: 0, asleep: false,
  }

  BALL_KINDS.set(type, data)
  return data
}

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
    const pic = { id: id('pic'), type: 'picture', data: {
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
    } }
    entities.push(pic)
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
        const total = +(dur + delay).toFixed(4)

        // Ось Y перевёрнута — как у самого поворота картинки выше, так и здесь:
        // подъём вверх становится подъёмом вверх при обратном знаке, а поворот
        // против часовой — поворотом против часовой. Масштаба и прозрачности
        // это не касается: они от направления осей не зависят.
        for (const k of ['dy', 'rot']) {
          if (scaled[k]) scaled[k] = scaled[k].map(([t, v]) => [t, +(-v).toFixed(4)])
        }

        // Развилка. Перенос и поворот — это движение, оно проходит через
        // родство и одинаково годится и телу, и рисунку; его место в дорожке.
        // Масштаб и прозрачность через кадр не провезти: это свойства
        // отрисовки, они остаются у картинки.
        const move = pick(scaled, ['dx', 'dy', 'rot'])
        const draw = pick(scaled, ['sx', 'sy', 'alpha'])

        if (Object.keys(move).length) {
          // Дорожка встаёт ровно в середину картинки: поворот в WoG идёт вокруг
          // неё, а не вокруг угла.
          const trk = { id: id('trk'), type: 'track', data: {
            ...TRK,
            x: +X(num(l.attrs.x)).toFixed(2),
            y: +Y(num(l.attrs.y)).toFixed(2),
            keys: keysOf(move, { dx: 0, dy: 0, rot: 0 }),
            dur: total,
            loop: true,
            show: false,   // это перенесённое движение, а не чертёж для автора
          } }
          // Родитель обязан быть в том же уровне; кладём его перед ребёнком,
          // чтобы порядок читался сверху вниз.
          entities.splice(entities.indexOf(pic), 0, trk)
          pic.parent = trk.id
        }

        if (Object.keys(draw).length) {
          pic.data.anim = keysOf(draw, { sx: 1, sy: 1, alpha: 1 })
          pic.data.animDur = total
          pic.data.animLoop = true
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
    //
    // ПРЯМОУГОЛЬНЫЙ ШАР ВПИСЫВАЕТСЯ, А НЕ ОПИСЫВАЕТСЯ
    //
    // Коллизия у шара — круг, и для 44 видов из 54 в наборе это ровно то, что
    // в исходнике. Прямоугольных десять, в уровнях встречаются семь: 182 шара
    // из 2720. Шесть из них — квадраты (100×100, 50×50, 32×32), где круг от
    // квадрата отличается немногим.
    //
    // Брать наибольшую сторону было неверно: у RectHead 200×50 выходил круг
    // диаметром 200 — вчетверо толще бруска. Такой шар не пролезает там, где
    // должен, и распирает конструкцию на своём радиусе.
    //
    // Берём наименьшую: брусок проходит там, где проходил, и не толкает
    // соседей. По длинной оси он окажется короче настоящего — но это ошибка в
    // одну сторону вместо ошибки во все.
    const r = kind === 'circle'
      ? num(s1, 30) / 2
      : Math.min(num(s1, 30), num(s2, num(s1, 30))) / 2
    if (kind !== 'circle') {
      const w = num(s1, 30), h = num(s2, w)
      // Квадрат круг описывает сносно; вытянутый — нет, и об этом стоит сказать
      // отдельно, чтобы строка отчёта не смешивала два разных случая.
      rep.miss(Math.max(w, h) / Math.min(w, h) > 1.5
        ? `вытянутый шар ${w}×${h} — вписан в круг по короткой стороне`
        : 'квадратный шар — вписан в круг', name)
    }

    // Пересчёт единиц привязан к common: обычный шар в WoG и значения wob по
    // умолчанию описывают одно и то же тело, поэтому его числа и есть опора.
    // common: mass 30, climbspeed 2.0, walkforce 500, springconstmax 9; в wob
    // соответственно 1, 95, 1400, 1600.
    //
    // Здесь же стояло «maxforce 600 → 26000», и это было неверно: у common
    // maxforce="1000", а 600 — умолчание на случай, когда связки нет вовсе.
    // Кто-то принял умолчание за значение опоры. На сами числа это не влияло —
    // множитель считается от 600 и так, — но объяснение вводило в заблуждение,
    // и проверка переноса на нём чуть не поймала правильный код.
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
    //
    // ВИД ЛОЖИТСЯ В АССЕТ, ЭКЗЕМПЛЯР — В ССЫЛКУ
    //
    // Почти всё, что здесь считается, — свойство вида, а не этого шара: размер,
    // вес, прочность связей, части, волны. Разных видов 54, шаров 2706, то есть
    // каждый набор скопировался бы полсотни раз — почти четыре мегабайта на
    // одну только внешность, и «поправить всем шарам вида глаз» стало бы
    // правкой полусотни сущностей.
    //
    // Поэтому вид собирается один раз и кладётся ассетом, а в уровень идёт
    // ссылка и то немногое, чем этот шар отличается: где стоит, спит ли и с кем
    // связан.
    ballKind(b.attrs.type, def, { r, mass, built, strand, SC, SF, SK, SB }, res, media, rep, name)
    const own = { id: id('b'), type: 'game-ball', asset: assetIdOf(b.attrs.type), data: {
      ...pos,
      // Спящий шар — это про экземпляр: один и тот же вид в одном уровне лежит
      // спящим, в другом ходит.
      asleep: !bool(b.attrs.discovered, true),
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
      media.set(rel, rel + '.ogg')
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
    // Виды шаров: 54 набора вместо 2706 копий. Ассет неизменяем, поэтому
    // ссылка на него — полное описание, а не обнадёживающее.
    assets: [...BALL_KINDS].map(([type, data]) => ({
      id: assetIdOf(type),
      title: `Шар: ${type}`,
      entities: [{ id: `${assetIdOf(type)}-e`, type: 'game-ball', data }],
    })),
  }

  // --- адреса картинок ------------------------------------------------------
  // Внутри уровня лежит относительный путь. Чем он станет — зависит от того,
  // куда мы едем: без отправки это просто префикс, с отправкой — адрес,
  // который вернула медиатека.
  // Все места, где в собранном пакете лежит путь к файлу.
  //
  // Сущностями `picture` дело не ограничивается: у шара картинки лежат в
  // ассете — тело, глаза, зрачки, связка. Обходить только уровни значило бы
  // залить половину и оставить шарам пути, по которым в браузере нет ничего.
  const slots = []
  for (const l of levels) {
    for (const e of l.entities) {
      // Картинка декорации и звук уровня — разные сущности, но путь к файлу
      // лежит в одном и том же поле, и заливать их надо одинаково.
      if (e.type === 'picture' || e.type === 'sound') {
        slots.push({ get: () => e.data.src, set: (v) => { e.data.src = v } })
      }
    }
  }
  for (const a of bundle.assets) {
    for (const e of a.entities) {
      const d = e.data
      if (d.linkSrc) slots.push({ get: () => d.linkSrc, set: (v) => { d.linkSrc = v } })
      for (const row of d.sounds || []) {
        if (row.src) slots.push({ get: () => row.src, set: (v) => { row.src = v } })
      }
      for (const part of d.parts || []) {
        if (part.src) slots.push({ get: () => part.src, set: (v) => { part.src = v } })
        if (part.pupil) slots.push({ get: () => part.pupil, set: (v) => { part.pupil = v } })
      }
    }
  }
  const sent = []

  if (upload) {
    const base = upload.replace(/\/$/, '')
    if (cookie) useCookie(cookie)
    else {
      const user = await signIn(base, email)
      console.log(`вошли как ${user.email}`)
    }

    const files = [...new Set(slots.map((s) => s.get()).filter(Boolean))]
    console.log(`картинок к заливке: ${files.length}`)
    let last = 0
    const { map, failed } = await uploadMedia(base, root, files, (done, total) => {
      // Заливка идёт минуту, и молчащая минута неотличима от зависания.
      if (done === total || done - last >= 50) { last = done; process.stdout.write(`  ${done}/${total}\r`) }
    })
    process.stdout.write('\n')

    for (const slot of slots) {
      const url = map.get(slot.get())
      if (url) slot.set(url)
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
    for (const slot of slots) slot.set(mediaBase + slot.get())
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

