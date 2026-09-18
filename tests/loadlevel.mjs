// Загрузка уровня по требованию: что бывает, когда она не удалась.
//
// История приезжает без сущностей — имена, размеры и штампы хешей, — а уровень
// со всем содержимым забирается, когда его открывают. Значит между нажатием и
// первым кадром появилась сеть, и появились три способа испортить игру молча.
//
// Проверяется здесь именно это. Успешный путь виден и так: он работает или нет.
// А неудачный путь без проверки не виден никому — ровно поэтому он и опасен.

const store = new Map()
globalThis.localStorage = {
  get length() { return store.size },
  key: (i) => [...store.keys()][i],
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}
globalThis.document = { cookie: '', addEventListener() {}, hidden: false }
globalThis.window = { addEventListener() {} }

// Что ответит сеть на запрос уровня. Меняется от проверки к проверке.
let reply = null
let calls = 0

globalThis.fetch = async (path) => {
  if (path === '/sanctum/csrf-cookie') return { ok: true, status: 204, text: async () => '' }

  calls++

  if (reply === 'обрыв') throw new Error('сеть недоступна')

  if (reply === 'отказ') {
    return { ok: false, status: 500, text: async () => JSON.stringify({ error: { message: 'упало' } }) }
  }

  return { ok: true, status: 200, text: async () => JSON.stringify(reply) }
}

const { check } = await import('./assert.mjs')
const lib = await import('../src/core/library.js')
const { loadLevel } = await import('../src/core/catalog.js')

const full = {
  level: {
    id: 'lv-1', name: 'Уровень', width: 800, height: 600,
    gravity: { x: 0, y: 1800 }, goal: 1, hash: 'штамп',
    entities: [{ id: 'b1', type: 'game-ball', data: {}, asset: 'ball-1', member: 'e1' }],
  },
  assets: [{ id: 'ball-1', title: 'Шар', entities: [{ id: 'e1', type: 'game-ball', data: { r: 15 } }] }],
}

const failed = async (fn) => {
  try {
    await fn()

    return null
  } catch (e) {
    return e
  }
}

console.log('\n=== удачная загрузка ===')
{
  reply = full
  calls = 0
  const got = await loadLevel('st-1', 'lv-1')

  check('уровень пришёл', got?.id === 'lv-1')
  check('и с сущностями', (got.entities || []).length === 1)
  check('штамп хеша сохранён', got.hash === 'штамп')
  check('ассет лёг на полку', lib.shelfAll().some((a) => a.id === 'ball-1'))
  check(`сходили в сеть один раз (вышло ${calls})`, calls === 1)
}

console.log('\n=== второй раз в сеть не ходим ===')
{
  // Содержимое выпуска заморожено: уровень, уже лежащий с сущностями,
  // перезапрашивать незачем, а лишний круг игрок заметит.
  calls = 0
  const again = await loadLevel('st-1', 'lv-1')

  check('вернулся тот же уровень', again?.id === 'lv-1')
  check(`в сеть не ходили (вышло ${calls})`, calls === 0)
}

console.log('\n=== обрыв связи ===')
{
  reply = 'обрыв'
  const e = await failed(() => loadLevel('st-1', 'lv-2'))

  check('загрузка не молчит, а падает', e !== null)
  check('пустого уровня в библиотеке не появилось', lib.level('lv-2') === null)
}

console.log('\n=== сервер ответил отказом ===')
{
  reply = 'отказ'
  const e = await failed(() => loadLevel('st-1', 'lv-3'))

  check('отказ доходит до звавшего', e !== null)
  check('и уровня не появилось', lib.level('lv-3') === null)
}

console.log('\n=== уровень приехал пустым ===')
{
  // Самый опасный случай, и единственный неочевидный. Ответ успешен, уровень
  // на месте — но без сущностей. Принятый как настоящий, он заводит мир без
  // единого шара: игрок видит пустую сцену и не знает, что случилось, а игра
  // не знает тем более. Отказ, притворившийся успехом, хуже отказа.
  reply = { level: { id: 'lv-4', name: 'Пустой', width: 800, height: 600 }, assets: [] }
  const e = await failed(() => loadLevel('st-1', 'lv-4'))

  check('пустой уровень отвергается', e !== null)
  check('в библиотеку он не попал', lib.level('lv-4') === null)

  reply = { level: { id: 'lv-5', entities: null }, assets: [] }
  check('и с пустым списком сущностей тоже', await failed(() => loadLevel('st-1', 'lv-5')) !== null)

  reply = {}
  check('и ответ без уровня вовсе', await failed(() => loadLevel('st-1', 'lv-6')) !== null)
}

console.log('\n=== уровень без ассетов — это законно ===')
{
  // Не всякий уровень называет ассеты: терраин и трубу рисует сам уровень.
  // Пустой список ассетов сбоем не является, и путать его с пустым уровнем
  // нельзя — иначе такие уровни перестанут открываться вовсе.
  reply = {
    level: {
      id: 'lv-7', name: 'Без ассетов', width: 800, height: 600,
      gravity: { x: 0, y: 1800 }, goal: 1,
      entities: [{ id: 't1', type: 'terrain', data: {} }],
    },
    assets: [],
  }

  const got = await loadLevel('st-1', 'lv-7')

  check('такой уровень принимается', got?.id === 'lv-7')
  check('и лежит в библиотеке', lib.level('lv-7') !== null)
}
