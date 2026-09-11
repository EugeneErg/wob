import '../src/entities/index.js'
import { World } from '../src/core/world.js'

let objN = 0
const box = (x, y, w, h, extra = {}) => ({
  // имя без случайности: одинаковый прогон должен давать одинаковый вывод
  id: `o${++objN}`, type: 'object',
  data: { points: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], mass: 6, smoothness: 0.4, restitution: 0.1, static: false, fill: '#5c5346', edge: '#8d7f68', ...extra },
})
const ground = { id: 'g', type: 'terrain', data: { points: [[0, 780], [1600, 780], [1600, 900], [0, 900]], smoothness: 0.35, fill: '#2a3326', edge: '#66804f' } }

// 1. ящик падает и ложится на землю
let w = new World({ width: 1600, height: 900, gravity: { x: 0, y: 1800 }, entities: [ground, box(400, 400, 120, 60)] })
for (let i = 0; i < 60 * 4; i++) w.step(1 / 60)
let v = w.instances.find((i) => i.type === 'object').rt.verts
console.log('ящик упал: низ y =', Math.max(...v.map((p) => p.y)).toFixed(1), '(земля 780) | ширина',
  (Math.max(...v.map((p) => p.x)) - Math.min(...v.map((p) => p.x))).toFixed(1), '(была 120)')

// 2. падает на угол — должен повернуться
w = new World({ width: 1600, height: 900, gravity: { x: 0, y: 1800 },
  entities: [ground, { ...box(400, 300, 140, 40), data: { ...box(0, 0, 140, 40).data, points: [[400, 300], [540, 340], [530, 380], [390, 340]] } }] })
for (let i = 0; i < 60 * 5; i++) w.step(1 / 60)
v = w.instances.find((i) => i.type === 'object').rt.verts
const ang = Math.atan2(v[1].y - v[0].y, v[1].x - v[0].x) * 180 / Math.PI
console.log('повернулся на', ang.toFixed(1), '° (стартовал с 15.9°)')

// 3. шар лежит на объекте, объект — на земле
w = new World({ width: 1600, height: 900, gravity: { x: 0, y: 1800 }, entities: [
  ground, box(400, 600, 200, 60),
  { id: 'b', type: 'system-ball', data: { x: 500, y: 400, r: 17, static: false, links: [], color: '#d8cbb0', linkColor: '#b9ae95' } },
] })
for (let i = 0; i < 60 * 4; i++) w.step(1 / 60)
const ball = w.instances.find((i) => i.type === 'system-ball').rt.p
v = w.instances.find((i) => i.type === 'object').rt.verts
console.log('шар на объекте: y шара', ball.y.toFixed(1), '| верх объекта', Math.min(...v.map((p) => p.y)).toFixed(1), '| зазор', (Math.min(...v.map((p) => p.y)) - ball.y).toFixed(1), '(радиус 17)')

// --- порог разрушения ------------------------------------------------------------
//
// Ящик может не просто отлетать от взрыва, а разлетаться — если взрыв пришёл в
// его середину достаточной силой. Порог мерится в тех же единицах, что сила
// взрыва у шара, и сравнивается с ней напрямую: в чужом наборе у ящиков стоит
// 1 и 2, а у шаров сила взрыва от сотой доли до тысячи.
console.log('\n=== порог разрушения ===')

const { getEntity } = await import('../src/core/registry.js')
const { check } = await import('./assert.mjs')
const BALL = getEntity('game-ball').defaults()

// Бомба лежит рядом с ящиком и прогорает — догорев, рвёт.
//
// Взрыв в движке привязан к сгоранию, а не к гибели вообще: шар с запалом
// прогорает свой срок и рвёт. Поэтому у бомбы здесь короткий `burnTime` и
// рядом очаг, а не шипы.
const blown = (breakForce, force, dist = 90) => {
  const w = new World({
    width: 1600, height: 900, gravity: { x: 0, y: 1800 },
    entities: [
      { id: 'g2', type: 'terrain', data: { ...getEntity('terrain').defaults(), points: [[0, 780], [1600, 780], [1600, 900], [0, 900]] } },
      box(700, 700, 60, 60, { breakForce }),
      {
        id: 'bomb', type: 'game-ball',
        data: { ...BALL, x: 730 + dist, y: 740, burnTime: 0.3, blastRadius: 300, blastForce: force },
      },
      { id: 'fi', type: 'fire', data: { ...getEntity('fire').defaults(), x: 730 + dist, y: 740, r: 40 } },
    ],
  })
  for (let i = 0; i < 180; i++) w.step(1 / 60)
  return w.instances.some((i) => i.type === 'object')
}

check('без порога ящик взрыв переживает', blown(0, 500))
check('слабый взрыв порога не берёт', blown(500, 2))
check('сильный — берёт', !blown(2, 500))
// Сила падает к краю охвата: ящик под самым взрывом разлетается, дальний от
// того же взрыва — нет. Иначе порог значил бы только «попал в охват».
check('вблизи берёт', !blown(300, 500, 90))
check('а поодаль тот же взрыв — уже нет', blown(300, 500, 260))

check('breakForce есть в инспекторе',
  getEntity('object').editor.props().some((f) => f.key === 'breakForce'))
