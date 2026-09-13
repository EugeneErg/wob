// Глаза: моргание и взгляд на курсор.
//
// В чужом наборе моргание задано одним цветом — каким видно закрытый глаз, — а
// когда моргать, не сказано нигде. И правильно: у каждого шара свой ритм, иначе
// полсотни тянучек моргали бы разом, как строй. Взгляд на курсор — отдельный
// признак, он у тех, кто следит за игроком.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, equal } from './assert.mjs'

const def = getEntity('game-ball')
const EYE = {
  name: 'lefteye', src: 'eye.png', aspect: 1, poses: [], dx: 0, dy: -0.2,
  // Отступ зрачка от края глаза небольшой: чем он больше, тем меньше зрачку
  // места, и при 0.4 радиуса зрачок почти замирает в середине.
  scale: 0.5, layer: 2, pupil: 'pupil.png', pupilInset: 0.1, pupilSize: 0.3,
}
const world = (extra) => new World({
  width: 1200, height: 800, gravity: { x: 0, y: 0 },
  entities: [{ id: 'b', type: 'game-ball', data: { ...def.defaults(), x: 600, y: 400, static: true, parts: [EYE], ...extra } }],
})
const shapes = (w) => {
  const i = w.instances[0]
  return i.def.shapes(i.data, i.rt)
}
const pupil = (w) => shapes(w).find((s) => s.src === 'pupil.png')
const lid = (w) => shapes(w).find((s) => s.k === 'circle' && s.fill === '#1a1a1a')

console.log('=== моргание ===')

{
  const w = world({ blinkColor: '#1a1a1a' })
  let shut = 0
  let open = 0
  for (let i = 0; i < 60 * 12; i++) {
    w.step(1 / 60)
    if (lid(w)) shut++
    else open++
  }
  check('глаз временами закрыт', shut > 0, `закрыт ${shut} кадров из ${shut + open}`)
  check('но открыт почти всё время', shut < open / 20, `закрыт ${(shut / (shut + open) * 100).toFixed(1)}% времени`)
}

{
  const w = world({})
  let shut = 0
  for (let i = 0; i < 60 * 12; i++) { w.step(1 / 60); if (shapes(w).some((s) => s.k === 'circle' && s.fill)) shut++ }
  equal('без цвета шар не моргает вовсе', shut, 0)
}

{
  // Ритм у каждого свой: иначе строй тянучек моргал бы разом.
  const w = new World({
    width: 1200, height: 800, gravity: { x: 0, y: 0 },
    entities: [0, 1, 2, 3, 4].map((i) => ({
      id: `b${i}`, type: 'game-ball',
      data: { ...def.defaults(), x: 200 + i * 150, y: 400, static: true, parts: [EYE], blinkColor: '#1a1a1a' },
    })),
  })
  const together = new Set()
  for (let i = 0; i < 60 * 12; i++) {
    w.step(1 / 60)
    const shut = w.instances.filter((b) => b.def.shapes(b.data, b.rt).some((s) => s.k === 'circle' && s.fill === '#1a1a1a'))
    if (shut.length) together.add(shut.length)
  }
  check('моргают поодиночке, а не строем', !together.has(5), `разом моргало до ${Math.max(...together)} из 5`)
}

console.log('\n=== взгляд ===')

{
  const w = world({ eyesFollowPointer: true })
  w.pointerMove({ x: 1100, y: 400 })
  w.step(1 / 60)
  const right = pupil(w).x
  w.pointerMove({ x: 100, y: 400 })
  w.step(1 / 60)
  const left = pupil(w).x
  check('зрачок ушёл вслед за курсором', right - left > 8, `справа ${right.toFixed(1)}, слева ${left.toFixed(1)}`)
}

{
  const w = world({})
  w.pointerMove({ x: 1100, y: 400 })
  w.step(1 / 60)
  const right = pupil(w).x
  w.pointerMove({ x: 100, y: 400 })
  w.step(1 / 60)
  check('а без признака стоит на месте', Math.abs(right - pupil(w).x) < 0.01)
}

console.log('\n=== метка под рукой ===')

// Метка говорит, что сейчас можно сделать с шаром: взять или вынуть. Это два
// разных знака, и путать их нельзя — вынуть стоит хода, взять нет.
{
  const marks = (w, id = 'b') => {
    const i = w.instances.find((x) => x.id === id)
    return i.def.shapes(i.data, i.rt).filter((s) => s.src === 'take.png' || s.src === 'pull.png')
  }
  const mk = (extra) => new World({
    width: 1200, height: 800, gravity: { x: 0, y: 0 },
    entities: [{
      id: 'b', type: 'game-ball',
      data: { ...def.defaults(), x: 600, y: 400, markerDrag: 'take.png', markerDetach: 'pull.png', markerSpin: 1, ...extra },
    }],
  })

  const w = mk({})
  w.step(1 / 60)
  equal('без руки метки нет', marks(w).length, 0)

  w.pointerMove({ x: 600, y: 400 })
  w.step(1 / 60)
  equal('под рукой свободный шар показывает «возьму»', marks(w)[0]?.src, 'take.png')

  const spun = marks(w)[0].rot
  for (let i = 0; i < 30; i++) w.step(1 / 60)
  check('и метка вертится', Math.abs(marks(w)[0].rot - spun) > 90, `повернулась на ${(marks(w)[0].rot - spun).toFixed(0)}°`)

  const held = mk({ asleep: true })
  held.pointerMove({ x: 600, y: 400 })
  held.step(1 / 60)
  equal('спящему метка не положена — его не взять', marks(held).length, 0)
}

console.log('\n=== след гибели ===')

// След ложится тем же способом, что и начинка лопающегося: рождением, которое
// выпускает отложенное, когда шар погиб, — и только когда погиб. Уехавшему в
// трубу след не полагается.
{
  const T = getEntity('terrain').defaults()
  const P = getEntity('picture').defaults()
  const spot = (extra) => new World({
    width: 1200, height: 900, gravity: { x: 0, y: 1800 },
    entities: [
      { id: 'spikes', type: 'terrain', data: { ...T, points: [[0, 800], [1200, 800], [1200, 900], [0, 900]], deadly: true } },
      { id: 'b', type: 'game-ball', data: { ...def.defaults(), x: 600, y: 300, ...extra } },
      { id: 'birth', type: 'birth', parent: 'b', data: { x: 0, y: 0 } },
      { id: 'mark', type: 'picture', parent: 'birth', data: { ...P, src: 'splat.png', x: -20, y: -20, w: 40, h: 40 } },
    ],
  })

  const w = spot({})
  for (let i = 0; i < 120; i++) w.step(1 / 60)
  const marks = w.instances.filter((i) => i.data?.src === 'splat.png')
  equal('погибший оставил след', marks.length, 1)
  check('и след остался там, где он погиб', Math.abs(marks[0].rt.x ?? marks[0].data.x) < 1200)
  equal('а сам шар ушёл', w.instances.filter((i) => i.id === 'b').length, 0)
}

console.log('\n=== вспышка при гибели ===')

// Вспышка ложится тем же рождением, что след и начинка: бомба, взрываясь,
// оставляет частицы. Движку про вспышки знать нечего — он уже умеет всё нужное.
{
  const T = getEntity('terrain').defaults()
  const S = getEntity('sparks').defaults()
  const w = new World({
    width: 1200, height: 900, gravity: { x: 0, y: 1800 },
    entities: [
      { id: 'spikes', type: 'terrain', data: { ...T, points: [[0, 800], [1200, 800], [1200, 900], [0, 900]], deadly: true } },
      { id: 'b', type: 'game-ball', data: { ...def.defaults(), x: 600, y: 300 } },
      { id: 'birth', type: 'birth', parent: 'b', data: { x: 0, y: 0 } },
      { id: 'boom', type: 'sparks', parent: 'birth', data: { ...S, srcs: ['spark.png'], count: 12 } },
    ],
  })

  equal('до гибели вспышки нет', w.instances.filter((i) => i.type === 'sparks').length, 0)
  for (let i = 0; i < 120; i++) w.step(1 / 60)
  equal('погиб — вспышка появилась', w.instances.filter((i) => i.type === 'sparks').length, 1)
}

console.log('\n=== за связями ===')

// Большой шар, нарисованный поверх, закрывает собой всю сетку; такому в наборе
// велено уйти за связи. Проверяем по слою: у связей он свой, и тело обязано
// оказаться ниже.
{
  const parts = [{ name: 'body', src: 'body.png', aspect: 1, poses: [], dx: 0, dy: 0, scale: 1, layer: 0 }]
  const drawOf = (extra) => {
    const w = new World({
      width: 800, height: 600, gravity: { x: 0, y: 0 },
      entities: [{ id: 'b', type: 'game-ball', data: { ...def.defaults(), x: 400, y: 300, static: true, parts, ...extra } }],
    })
    w.step(1 / 60)
    const i = w.instances[0]
    return i.def.shapes(i.data, i.rt).find((s) => s.src === 'body.png').layer
  }

  const front = drawOf({})
  const back = drawOf({ behindLinks: true })
  check('обычный шар рисуется поверх связей', front > 5, `слой ${front}, у связей 5`)
  check('а ушедший назад — под ними', back < 5, `слой ${back}, у связей 5`)
}
