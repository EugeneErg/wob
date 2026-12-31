// Очередь записи: то, что отвечает за несгораемость труда.
//
// Проверяется не «дошёл ли запрос», а три способа потерять работу, каждый из
// которых до появления очереди был реальным: обрыв сети, закрытая вкладка и
// правки, приехавшие не в том порядке.

const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}
globalThis.document = { cookie: '', addEventListener() {}, hidden: false }
globalThis.window = { addEventListener() {} }

const sent = []
let failNext = 0
let conflictNext = 0
let refuseNext = []   // коды отказов на ближайшие запросы

globalThis.fetch = async (path, init = {}) => {
  if (path === '/sanctum/csrf-cookie') return { ok: true, status: 204, text: async () => '' }

  if (conflictNext > 0) {
    conflictNext--

    return {
      ok: false,
      status: 409,
      text: async () => JSON.stringify({ error: { code: 'conflict', message: 'changed elsewhere' } }),
    }
  }

  if (refuseNext.length > 0) {
    const status = refuseNext.shift()

    return {
      ok: false,
      status,
      headers: { get: (name) => (name === 'Retry-After' && status === 429 ? '1' : null) },
      text: async () => JSON.stringify({ error: { code: 'no', message: `отказ ${status}` } }),
    }
  }

  if (failNext > 0) {
    failNext--
    throw new Error('сеть отвалилась')
  }

  sent.push({ path, method: init.method, body: init.body ? JSON.parse(init.body) : null })

  return { ok: true, status: 200, text: async () => JSON.stringify({ version: sent.length }) }
}

const { check } = await import('./assert.mjs')
const q = await import('../src/core/queue.js')

const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 20)) }

// --- обычный случай: правка доезжает ---
q.enqueue({ storyId: 'story-1', method: 'put', path: '/api/stories/story-1/levels/lvl-1', body: { name: 'A' } })
await settle()
check('правка ушла на сервер', sent.length === 1)
check('очередь опустела', q.queueState.pending === 0)

// --- версии в теле нет ---
//
// Здесь проверялось обратное: что очередь подставляет номер версии истории.
// Версия черновика снята, и проверка перевёрнута намеренно. Она защищала от
// двух рук, сохраняющих карту главы целиком, но карта целиком и была неверной
// единицей записи. Черновик правится по одному объекту: разные точки не
// пересекаются, одна и та же сходится к последней правке — и угадывать номер
// больше не нужно никому.
q.enqueue({ storyId: 'story-1', method: 'put', path: '/api/stories/story-1/levels/lvl-1', body: { name: 'B' } })
await settle()
check('очередь ничего не подставляет в тело', sent[1].body.version === undefined,
  JSON.stringify(sent[1].body))
check('и шлёт ровно то, что просили', sent[1].body.name === 'B')

// --- порядок сохраняется ---
//
// Создание уровня и его сохранение — две записи, и вторая без первой
// бессмысленна. Параллельные запросы пришли бы вразнобой.
sent.length = 0
q.enqueue({ storyId: 'story-1', method: 'post', path: '/api/stories/story-1/levels', body: { id: 'lvl-2' } })
q.enqueue({ storyId: 'story-1', method: 'put', path: '/api/stories/story-1/levels/lvl-2', body: { name: 'C' } })
await settle()
check('записи ушли по порядку', sent[0].path.endsWith('/levels') && sent[1].path.endsWith('/lvl-2'))

// --- обрыв сети ничего не теряет ---
sent.length = 0
failNext = 1
q.enqueue({ storyId: 'story-1', method: 'put', path: '/api/stories/story-1/levels/lvl-3', body: { name: 'D' } })
await new Promise((r) => setTimeout(r, 100))
check('при обрыве правка осталась в очереди', q.queueState.pending === 1)
check('и об этом сказано вслух', q.queueState.status === 'offline')

await new Promise((r) => setTimeout(r, 3500))
check('после восстановления сети правка доехала', sent.some((s) => s.path.endsWith('/lvl-3')))
check('и статус вернулся к норме', q.queueState.status === 'ok')

// --- очередь переживает перезагрузку ---
//
// Хранится в localStorage: вкладка, закрытая на середине отправки, не уносит с
// собой то, что автор уже сделал.
const raw = store.get('goo.queue.v1')
check('очередь лежит в хранилище', typeof raw === 'string')

// --- истёкший вход не стирает работу ---
//
// 401 считался отказом правке наравне с 404, и очередь выбрасывала их по одной:
// человек возвращался к вкладке на следующий день и терял всё несохранённое.
const put = (id) => q.enqueue({ method: 'put', path: `/api/stories/story-1/levels/${id}`, body: { name: id } })
sent.length = 0
refuseNext = [401]
put('lvl-a')
put('lvl-b')
await settle()
check('вход истёк — обе правки целы', q.queueState.pending === 2, `${q.queueState.pending}`)
check('и сказано, что дело во входе', q.queueState.status === 'signed-out')
q.retry()
await settle()
check('после нового входа обе доехали', sent.length === 2 && q.queueState.pending === 0, `${sent.length}`)

// Токен старше сессии: берётся свежий, и та же правка уходит сама.
sent.length = 0
refuseNext = [419]
put('lvl-c')
await settle()
check('протухший токен обновился сам', sent.length === 1 && q.queueState.status === 'ok')

// --- «слишком часто» — это «позже», а не «нет» ---
sent.length = 0
refuseNext = [429]
put('lvl-d')
await settle()
check('ждём, сколько просят, правка на месте', q.queueState.pending === 1 && sent.length === 0)
await new Promise((r) => setTimeout(r, 900))
check('и отправляем её же', sent.length === 1 && q.queueState.pending === 0)

// --- непринятая правка не держит остальных, но и не пропадает молча ---
//
// Раньше об отказе говорилось до следующей удачной записи, то есть долю секунды.
sent.length = 0
refuseNext = [422]
put('lvl-e')
put('lvl-f')
await settle()
check('следующая доехала', sent.length === 1 && sent[0].path.endsWith('/lvl-f'))
check('об отказе всё ещё сказано', q.queueState.refused === 'отказ 422')
q.acknowledge()
check('пока автор не прочтёт', q.queueState.refused === null)

// --- конфликт останавливает очередь, а не продолжает вслепую ---
//
// Каждая следующая запись получила бы тот же отказ, а автор рисковал бы
// затереть чужую работу, не зная об этом.
sent.length = 0
conflictNext = 1
q.enqueue({ storyId: 'story-2', method: 'put', path: '/api/stories/story-2/levels/lvl-9', body: { name: 'E' } })
q.enqueue({ storyId: 'story-2', method: 'put', path: '/api/stories/story-2/levels/lvl-9', body: { name: 'F' } })
await settle()
check('конфликт остановил очередь', q.queueState.status === 'conflict')
check('и правки не потеряны', q.queueState.pending === 2)
check('вторая запись не ушла вслепую', sent.length === 0)
