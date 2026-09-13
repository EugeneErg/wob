// Заставка: что приходит файлом и во что превращается у нас.
//
// Файл — только данные: рисунок и звук строками. Проигрывателя в нём нет и быть
// не должно, потому что носители мы отдаём со своего домена, а заставка
// приезжает в чужом пакете. Здесь проверяется, что чтение берёт нужное и
// выбрасывает опасное.

import { JSDOM } from 'jsdom'

// Заставка — разметка, и без окна её не разобрать. Берём ровно то, чем
// пользуется чтение: разборщик и узлы.
const dom = new JSDOM('<!doctype html><html><body></body></html>')
for (const k of ['DOMParser', 'Element', 'Node']) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true })
}

const { readFilm } = await import('../src/core/film.js')
import { check, equal } from './assert.mjs'

const wrap = (inside) =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100">${inside}</svg>`

const audio = (at, src, loop = false) =>
  `<audio xlink:href="${src}" begin="${at}"${loop ? ' repeatCount="indefinite"' : ''}/>`

console.log('=== звук читается ===')

{
  const film = readFilm(wrap(
    audio('0s', 'data:audio/ogg;base64,AAA', true)
    + audio('23s', 'data:audio/ogg;base64,BBB')
    + audio('28.35s', 'data:audio/ogg;base64,CCC')
    + '<rect width="10" height="10"/>',
  ))

  equal('звуков столько, сколько прислали', film.sounds.length, 3)
  equal('и каждый знает свой миг', film.sounds.map((s) => s.at).join(','), '0,23,28.35')
  equal('музыка идёт кругом, реплики — нет', film.sounds.map((s) => (s.loop ? 'круг' : 'раз')).join(','), 'круг,раз,раз')
  check('рисунок остался', film.svg.querySelector('rect') !== null)
  equal('а сам тег из рисунка убран — рисовать его нечем', film.svg.querySelectorAll('audio').length, 0)
}

{
  // Миг записывается как в самом формате, не только секундами.
  const film = readFilm(wrap(audio('250ms', 'data:audio/ogg;base64,AAA') + audio('1.5min', 'data:audio/ogg;base64,BBB')))
  equal('миллисекунды и минуты понимаются', film.sounds.map((s) => s.at).join(','), '0.25,90')
}

{
  const film = readFilm(wrap('<rect width="10" height="10"/>'))
  equal('без звука заставка всё равно читается', film.sounds.length, 0)
}

console.log('\n=== опасное не проходит ===')

{
  const film = readFilm(wrap(
    '<script>globalThis.beda = 1</script>'
    + '<foreignObject><audio src="x"/></foreignObject>'
    + '<rect width="10" height="10" onload="globalThis.beda = 2"/>'
    + '<image href="https://чужой.сайт/следилка.png"/>'
    + '<image href="data:image/png;base64,AAA"/>',
  ))

  equal('сценарий вырезан', film.svg.querySelectorAll('script').length, 0)
  equal('и чужая разметка внутри картинки тоже', film.svg.querySelectorAll('foreignObject').length, 0)
  equal('обработчик события снят', film.svg.querySelector('rect').getAttribute('onload'), null)

  const images = [...film.svg.querySelectorAll('image')]
  equal('картинок осталось столько же', images.length, 2)
  equal('но ссылка наружу снята', images[0].getAttribute('href'), null)
  equal('а встроенная оставлена', images[1].getAttribute('href'), 'data:image/png;base64,AAA')
}

{
  // Звук тоже приходит снаружи, и ему верить нельзя: ссылку куда-то в сеть
  // играть мы не станем, только встроенные данные.
  const film = readFilm(wrap(
    audio('1s', 'https://чужой.сайт/голос.ogg')
    + audio('2s', 'data:audio/ogg;base64,DDD'),
  ))

  equal('чужой звук не берётся', film.sounds.length, 1)
  equal('а встроенный берётся', film.sounds[0].src, 'data:audio/ogg;base64,DDD')
}

{
  equal('не картинка — не заставка', readFilm('<html><body>привет</body></html>'), null)
  equal('и мусор тоже', readFilm('совсем не файл'), null)
}
