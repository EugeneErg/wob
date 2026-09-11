// Рождение: что появится, когда лопнет тот, к кому оно прицеплено.
//
// Проверяется здесь не «сколько шаров вышло», а три обещания, каждое из
// которых легко нарушить незаметно:
//
//   до срока содержимого в мире НЕТ. Не спрятано, не выключено — его нет:
//     иначе оно сталкивалось бы, падало и считалось бы игроку;
//   выходит оно там, куда родитель доехал, а не там, где его нарисовали;
//   выходит только на ГИБЕЛЬ. Уехавший в трубу засчитан, улетевший за край
//     потерян, и вываливать начинку ни в том, ни в другом случае незачем.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { check, equal } from './assert.mjs'

const B = getEntity('game-ball').defaults()
const T = getEntity('terrain').defaults()

const spikes = {
  id: 'sp', type: 'terrain',
  data: { ...T, points: [[0, 800], [1600, 800], [1600, 900], [0, 900]], deadly: true },
}

// Мать с рождением, внутри — два мелких шара и кусок грунта. Грунт здесь
// нарочно: список «сколько и кого» его выразить не смог бы, а родством —
// запросто, и ради этого всё и затевалось.
const nest = (extra = []) => [
  { id: 'mom', type: 'game-ball', data: { ...B, x: 800, y: 100 } },
  { id: 'br', type: 'birth', parent: 'mom', data: { x: 800, y: 100 } },
  { id: 'k1', type: 'game-ball', parent: 'br', data: { ...B, x: 780, y: 100, r: 5 } },
  { id: 'k2', type: 'game-ball', parent: 'br', data: { ...B, x: 820, y: 100, r: 5 } },
  { id: 'dirt', type: 'terrain', parent: 'br', data: { ...T, points: [[770, 60], [830, 60], [830, 90], [770, 90]] } },
  ...extra,
]

const world = (entities, height = 900) =>
  new World({ width: 1600, height, gravity: { x: 0, y: 1800 }, entities })

// Крутим до тика, в котором мать пропала, и смотрим мир ровно тогда: рождённые
// встают на те же шипы и следом гибнут сами — это верно и так задумано, но
// проверяем мы здесь не это.
const untilGone = (w, id = 'mom', ticks = 300) => {
  for (let i = 0; i < ticks; i++) {
    const had = w.instances.some((x) => x.id === id)
    w.step(1 / 60)
    if (had && !w.instances.some((x) => x.id === id)) return true
  }
  return false
}

const kinds = (w) => w.instances.map((i) => i.type).sort().join(',')

// --- 1. до срока содержимого нет ------------------------------------------------
console.log('=== пока не лопнуло ===')

const idle = world([spikes, ...nest()])
equal('в мире только мать, рождение и шипы', kinds(idle), 'birth,game-ball,terrain')
equal('содержимое не поднято', idle.instances.filter((i) => i.parent === 'br').length, 0)

// Тел у придержанного тоже нет: иначе оно сталкивалось бы, не будучи видимым.
equal('и тел за ним не числится', idle.physics.points.filter((p) => p.radius === 5).length, 0)

idle.step(1 / 60)
equal('и через тик тоже', kinds(idle), 'birth,game-ball,terrain')

// --- 2. гибель выпускает содержимое ---------------------------------------------
console.log('\n=== лопнуло ===')

const popped = world([spikes, ...nest()])
check('мать погибла на шипах', untilGone(popped))

const born = popped.instances.filter((i) => i.type === 'game-ball')
equal('вышли оба шара', born.length, 2)
check('и они того вида, какими их поставили', born.every((b) => b.data.r === 5),
  `радиусы: ${born.map((b) => b.data.r).join(', ')}`)
equal('и кусок грунта вместе с ними', popped.instances.filter((i) => i.type === 'terrain').length, 2)
equal('само рождение, сделав дело, ушло', popped.instances.filter((i) => i.type === 'birth').length, 0)

// Вышли там, куда доехала мать, а не там, где нарисованы. Падала она от y=100
// до шипов на 800, значит и содержимое обязано оказаться внизу.
const low = born.every((b) => b.rt.p.y > 700)
check('вышли там, где погибла мать, а не где нарисованы', low,
  `y: ${born.map((b) => b.rt.p.y.toFixed(0)).join(', ')}`)

// Расстояние между ними сохранилось: сдвиг общий, а не по одному.
const span = Math.abs(born[0].rt.p.x - born[1].rt.p.x)
check('и встали друг относительно друга как были', Math.abs(span - 40) < 2, `${span.toFixed(1)} против 40`)

// --- 3. ушёл, но не погиб — содержимое остаётся внутри ---------------------------
console.log('\n=== ушёл, но не погиб ===')

// Край мира: шар улетает вниз и просто пропадает. Шипов тут нет.
const lost = world([...nest()])
check('мать улетела за край', untilGone(lost))
equal('за краем ничего не родилось', lost.instances.filter((i) => i.type === 'game-ball').length, 0)
equal('и грунта тоже', lost.instances.filter((i) => i.type === 'terrain').length, 0)
equal('и рождение исчезло вместе с ней', lost.instances.length, 0)

// --- 4. вложенное рождение ------------------------------------------------------
console.log('\n=== рождение внутри рождения ===')

// У одного из вышедших своё рождение со своим содержимым. Он выйдет на шипах и
// погибнет там же — и обязан выпустить своё.
const deep = world([spikes,
  { id: 'mom', type: 'game-ball', data: { ...B, x: 800, y: 100 } },
  { id: 'br', type: 'birth', parent: 'mom', data: { x: 800, y: 100 } },
  { id: 'k1', type: 'game-ball', parent: 'br', data: { ...B, x: 800, y: 100, r: 8 } },
  { id: 'br2', type: 'birth', parent: 'k1', data: { x: 800, y: 100 } },
  { id: 'g1', type: 'game-ball', parent: 'br2', data: { ...B, x: 800, y: 100, r: 3 } },
])

check('мать погибла', untilGone(deep))
const middle = deep.instances.find((i) => i.type === 'game-ball')
equal('вышел один шар со своим рождением', deep.instances.filter((i) => i.type === 'game-ball').length, 1)
equal('и его рождение поднялось вместе с ним', deep.instances.filter((i) => i.type === 'birth').length, 1)
equal('а внук пока не родился', deep.instances.filter((i) => i.data?.r === 3).length, 0)

// Дальше он лежит на шипах и гибнет — теперь очередь внука. Считаем, как и
// раньше, в тик его гибели: внук встаёт на те же шипы и гибнет следом.
check('и он тоже погиб', untilGone(deep, middle.id))
check('внук родился, когда погиб его родитель',
  deep.instances.some((i) => i.data?.r === 3), kinds(deep) || 'мир пуст')

// --- 5. в игре не рисуется, в редакторе видно -----------------------------------
console.log('\n=== как выглядит ===')

const def = getEntity('birth')
equal('в игре не рисует ничего', def.shapes({ x: 0, y: 0 }, {}, null).length, 0)
check('в редакторе показано меткой', def.editor.shapes({ x: 100, y: 100 }).length > 0)
check('и его можно поймать курсором', def.editor.hit({ x: 100, y: 100 }, { x: 105, y: 100 }))
check('настраивать в нём нечего — содержимое строят, а не описывают',
  def.editor.props().length === 0)

// --- лопающая поверхность --------------------------------------------------------
//
// Из чужого набора: шар с начинкой лопается не от шипов, а от касания
// специально помеченной поверхности — шестерни разбирают его на части. Это
// парная половина к рождению, а не разновидность смертельности: смертельная
// губит всякого, лопающая берёт только лопающихся.
console.log('\n=== лопающая поверхность ===')

const gears = (extra) => ({
  id: 'g', type: 'terrain',
  data: { ...T, points: [[0, 800], [1600, 800], [1600, 900], [0, 900]], ...extra },
})

const onto = (floor, ball) => {
  const w = world([floor,
    { id: 'mom', type: 'game-ball', data: { ...B, x: 800, y: 100, ...ball } },
    { id: 'br', type: 'birth', parent: 'mom', data: { x: 800, y: 100 } },
    { id: 'k1', type: 'game-ball', parent: 'br', data: { ...B, x: 790, y: 100, r: 5 } },
    { id: 'k2', type: 'game-ball', parent: 'br', data: { ...B, x: 810, y: 100, r: 5 } },
  ])
  const gone = untilGone(w)
  return { gone, small: w.instances.filter((i) => i.data?.r === 5).length }
}

const plainFloor = onto(gears({}), { poppable: true })
check('на обычном полу лопающийся шар цел', !plainFloor.gone)

const notPoppable = onto(gears({ bursting: true }), {})
check('лопающая поверхность нелопающегося не трогает', !notPoppable.gone)

const burst = onto(gears({ bursting: true }), { poppable: true })
check('а лопающегося разбирает', burst.gone)
equal('и начинка выходит наружу', burst.small, 2)

// Смертельность и лопание — разные вещи: смертельная губит всякого.
const killed = onto(gears({ deadly: true }), {})
check('смертельная губит и нелопающегося', killed.gone)

const bdef = getEntity('birth')
check('bursting есть в инспекторе рельефа',
  getEntity('terrain').editor.props().some((f) => f.key === 'bursting'))
check('poppable есть в инспекторе шара',
  getEntity('game-ball').editor.props().some((f) => f.key === 'poppable'))
check('рождение по-прежнему без настроек', bdef.editor.props().length === 0)
