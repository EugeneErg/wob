// Рамка доски истории и её задник.
//
// Доска бескрайняя: история растёт тем, что следующую главу ставят дальше, — и
// рамка считается по содержимому. Ошибиться тут можно молча, и это главное, что
// здесь проверяется: посчитай рамку по одним главам, и задник обрежется ровно
// по краю крайней из них. В оригинале заголовок стоит вокруг планеты и выходит
// за острова, так что срежется как раз он — а экран при этом нарисуется, ничего
// не упадёт, и узнать об этом можно только глазами.

import { boardBox, backdropOf, labelSize, PAD, placeOf } from '../src/core/board.js'
import { check } from './assert.mjs'

const nums = (s) => s.split(' ').map(Number)

console.log('\n=== рамка по содержимому ===')
{
  const [x, y, w, h] = nums(boardBox([{ x: 0, y: 0, w: 100, h: 100 }], 0))

  check(`угол там же, где угол единственной главы — ${x}, ${y}`, x === 0 && y === 0)
  check(`и размер её же — ${w}×${h}`, w === 100 && h === 100)
}

{
  const [x, y, w, h] = nums(boardBox([
    { x: -50, y: -20, w: 40, h: 40 },
    { x: 60, y: 30, w: 40, h: 40 },
  ], 0))

  check(`рамка обнимает обе главы — угол ${x}, ${y}`, x === -50 && y === -20)
  check(`и дотягивается до дальней — ${w}×${h}`, w === 150 && h === 90)
}

console.log('\n=== задник считается наравне с главами ===')
{
  // Ровно случай оригинала: заголовок с планетой шире и выше островов.
  const spots = [
    { x: -140, y: -390, w: 100, h: 100 },
    { x: -320, y: -390, w: 150, h: 110 },
  ]
  const back = { src: '/p.png', x: -548, y: -524, w: 1096, h: 448 }

  const [x, y, w, h] = nums(boardBox([...spots, back], 0))

  check(`рамка растянулась до задника по x — ${x}, ширина ${w}`, x === -548 && w === 1096)
  check(`и по y — ${y}, высота ${h}`, y === -524 && h === 448)

  const без = nums(boardBox(spots, 0))

  check(`а по одним главам была бы ${без[2]} вширь — вдвое уже задника`, без[2] < 400)
}

console.log('\n=== поля вокруг ===')
{
  // Глава под курсором подрастает, и без полей она упёрлась бы в край.
  const [x, y, w, h] = nums(boardBox([{ x: 0, y: 0, w: 200, h: 100 }]))

  check(`отступ от большей стороны, а не от каждой: ${-x} по обеим осям`, x === -16 && y === -16)
  check(`рамка выросла на два отступа — ${w}×${h}`, w === 232 && h === 132)
  check('доля отступа названа', PAD === 0.08)
}

console.log('\n=== доска, на которой ничего нет ===')
{
  const [, , w, h] = nums(boardBox([]))

  check(`пустая доска всё равно имеет размер — ${w}×${h}`, w > 0 && h > 0)

  const [, , nw] = nums(boardBox([{ x: 0, y: 0, w: 0, h: 0 }]))

  check(`глава нулевого размера в счёт не идёт — ${nw}`, nw > 0)
}

console.log('\n=== задник в библиотеке ===')
{
  // Место при первом выборе — вокруг того, что уже стоит на доске. Не ради
  // красоты: автор выбрал картинку и должен её увидеть, а не искать по
  // бескрайней доске.
  const store = new Map()
  globalThis.localStorage = {
    get length() { return store.size },
    key: (i) => [...store.keys()][i],
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  }

  const lib = await import('../src/core/library.js')
  const { story } = lib.createStory({ id: 'st-1', chapterId: 'ch-a' }, 'История')

  lib.placeChapter('ch-a', { x: 100, y: 200, w: 100, h: 100 })
  lib.createChapter(story.id, 'ch-b', 'Вторая')
  lib.placeChapter('ch-b', { x: 400, y: 500, w: 100, h: 100 })

  const st = story
  const put = lib.setBackdrop(st.id, '/p.png')

  check(`задник обнимает главы: ${put.x}, ${put.y} — ${put.w}×${put.h}`,
    put.x < 100 && put.y < 200 && put.x + put.w > 500 && put.y + put.h > 600)

  lib.placeBackdrop(st.id, { x: -1000, y: -1000 })
  check('задник двигается', lib.story(st.id).backdrop.x === -1000)
  check('и картинку при этом не теряет', lib.story(st.id).backdrop.src === '/p.png')

  // Вторая картинка ложится на то же место: автор двигал рамку не зря.
  lib.setBackdrop(st.id, '/q.png')
  check('смена картинки места не сбрасывает', lib.story(st.id).backdrop.x === -1000)
  check('а картинка новая', lib.story(st.id).backdrop.src === '/q.png')

  lib.setBackdrop(st.id, '')
  check('пустая картинка убирает задник', lib.story(st.id).backdrop === null)
}

console.log('\n=== годный задник ===')
{
  // Картинка без рамки — вопрос «куда её класть», рамка без картинки — пустое
  // место. Годится только целое, иначе экран нарисует картинку в нулевой
  // прямоугольник и покажет пустоту, ничего не сказав.
  check('задника нет вовсе', backdropOf({}) === null)
  check('истории нет вовсе', backdropOf(null) === null)
  check('картинка без размеров не годится', backdropOf({ backdrop: { src: '/p.png', w: 0, h: 0 } }) === null)
  check('размеры без картинки не годятся', backdropOf({ backdrop: { src: '', w: 10, h: 10 } }) === null)

  const ok = backdropOf({ backdrop: { src: '/p.png', x: -5, y: -5, w: 10, h: 10 } })

  check('целое годится', ok?.src === '/p.png')
}

console.log('\n=== место главы ===')
{
  const own = placeOf({ canvas: { x: 5, y: 6, w: 70, h: 80 } })
  check('своё место не трогается', own.x === 5 && own.y === 6 && own.w === 70 && own.h === 80)

  const [a, b] = [placeOf({}, 0), placeOf({ canvas: { x: 0, y: 0, w: 0, h: 0 } }, 1)]
  check('без места глава всё равно где-то стоит', a.w > 0 && a.h > 0)
  check('и соседи не накрывают друг друга', b.x >= a.x + a.w)
  check('длинное название мельче короткого', labelSize('Очень длинное название главы', a) < labelSize('Да', a))
}
