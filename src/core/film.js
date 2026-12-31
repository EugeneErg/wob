/*
  Заставка: картинка со своим ходом времени плюс звук, приложенный к ней.

  ПОЧЕМУ ПРОИГРЫВАТЕЛЬ ЗДЕСЬ, А НЕ В ФАЙЛЕ

  Заставку можно было бы сделать страницей, которая играет сама, — и хранить
  такую страницу нельзя. Носители мы отдаём со своего домена, а заставка
  приезжает в чужом пакете: вместе с ней приехал бы и чужой код, оказавшийся
  рядом с сессией игрока.

  Поэтому в файле нет ничего исполняемого, а собирает показ этот модуль. Всё,
  что приходит снаружи, — данные: разметка рисунка и звук как строки. Разметка
  перед показом просеивается, и что бы в ней ни лежало, исполнять там нечего.

  ЧАСЫ ОДНИ

  Звук ведётся от времени самой картинки (`getCurrentTime`), а не от таймера.
  Свёрнутая вкладка замедляет таймеры, но не трогает ход рисунка — на таймере
  голос разошёлся бы с тем, что на экране. По той же причине пауза и перемотка
  не требуют отдельной возни: источник времени один.
*/

// Что разрешено в присланной картинке. Всё остальное — и любые обработчики
// событий, и ссылки наружу — вырезается, потому что ничему из этого в
// заставке делать нечего.
const ALLOWED = new Set([
  'audio',
  'svg', 'g', 'defs', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'path', 'image', 'text', 'tspan', 'animate', 'animateTransform', 'animateMotion',
  'set', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'use', 'title',
])

function clean(node) {
  for (const child of [...node.children]) {
    if (!ALLOWED.has(child.tagName)) { child.remove(); continue }
    clean(child)
  }

  for (const attr of [...node.attributes]) {
    const name = attr.name.toLowerCase()
    const value = attr.value.trim().toLowerCase()
    // Обработчики событий и ссылки на что угодно, кроме встроенных данных.
    const bad = name.startsWith('on')
      || ((name === 'href' || name === 'xlink:href') && !value.startsWith('data:'))

    if (bad) node.removeAttribute(attr.name)
  }
}

// Момент в записи SVG: «23s», «1.5min», «250ms» или просто число секунд.
function moment(said) {
  const text = (said || '0').trim()
  const number = Number.parseFloat(text)

  if (!Number.isFinite(number)) return null
  if (text.endsWith('ms')) return number / 1000
  if (text.endsWith('min')) return number * 60
  if (text.endsWith('h')) return number * 3600

  return number
}

/**
 * Разобрать присланный файл: просеянный рисунок и его звуки.
 *
 * Звук записан тегом `<audio>` из SVG 1.2 Tiny — с `begin` и `repeatCount`.
 * Браузер его не играет, поэтому играем мы, а из файла берём ровно то, что в
 * теге и сказано.
 *
 * Ничего не показывает и не заводит — только читает. Так проще проверять: то,
 * что вышло отсюда, можно рассмотреть, не заводя ни окна, ни звука.
 */
export function readFilm(text) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const svg = doc.documentElement

  if (!svg || svg.tagName !== 'svg') return null

  clean(svg)

  const sounds = []

  for (const tag of [...svg.querySelectorAll('audio')]) {
    const src = tag.getAttribute('xlink:href') || tag.getAttribute('href') || ''
    const at = moment(tag.getAttribute('begin'))
    // Ссылка наружу до сюда не доходит — её снимает сито, — но звук с пустым
    // или непонятным мигом играть тоже незачем.
    if (src.startsWith('data:') && at !== null) {
      sounds.push({ at, src, loop: tag.getAttribute('repeatCount') === 'indefinite' })
    }

    // Из рисунка тег убирается: рисовать его нечем, а нам он больше не нужен.
    tag.remove()
  }

  return { svg, sounds }
}

/**
 * Показать заставку внутри указанного места и вести её звук.
 *
 * Возвращает «остановить»: снимает звук и часы. Звать его обязательно — иначе
 * пропущенный ролик продолжит звучать за кадром.
 */
export function playFilm(into, text, volume = 1) {
  const film = readFilm(text)
  if (!film) return () => {}

  into.replaceChildren(film.svg)

  // Звуки кладутся в ту же рамку, что и картинка, а не живут отдельными
  // объектами. Так они уходят вместе с ней, когда рамку убирают, и так их
  // видно: объект `Audio` не попадает в документ, и проверить его нельзя —
  // на этом я сам обжёгся, решив по пустому поиску, что музыки нет.
  const sounds = film.sounds.map((s) => {
    const audio = new Audio(s.src)
    audio.loop = s.loop
    audio.volume = volume
    audio.hidden = true
    into.append(audio)

    return { at: s.at, audio, said: false }
  })

  let alive = true

  const tick = () => {
    if (!alive) return

    const now = film.svg.getCurrentTime()

    for (const s of sounds) {
      if (!s.said && now >= s.at) {
        s.said = true
        // Браузер вправе не пустить звук без действия человека. Уровень игрок
        // начал сам, поэтому обычно пускает; а если нет — заставка идёт молча,
        // и это лучше, чем не идти вовсе.
        s.audio.play().catch(() => {})
      }
    }

    requestAnimationFrame(tick)
  }

  requestAnimationFrame(tick)

  return () => {
    alive = false

    for (const s of sounds) {
      s.audio.pause()
      s.audio.currentTime = 0
    }
  }
}
