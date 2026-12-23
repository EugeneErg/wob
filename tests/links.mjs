// Уровень по ссылке: адрес, загрузка и то, чего она не должна задеть.

const store = new Map()
globalThis.localStorage = {
  get length() { return store.size },
  key: (i) => [...store.keys()][i],
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}
globalThis.document = { cookie: 'XSRF-TOKEN=t', addEventListener() {}, hidden: false }
globalThis.window = { addEventListener() {}, location: { origin: 'https://goo.example', pathname: '/play/' } }

let reply = null
let asked = null
globalThis.fetch = async (path) => {
  asked = path

  return { ok: true, status: 200, text: async () => JSON.stringify(reply) }
}

const { check, equal } = await import('./assert.mjs')
const lib = await import('../src/core/library.js')
const { noteRelease, release, releaseOfStory, checkRecord, stampFor } = await import('../src/core/releases.js')
const { addressOf, codeFrom, linkTo, openLink } = await import('../src/core/links.js')

console.log('=== адрес ===')
equal('код читается', codeFrom('#/l/ab3de9'), 'ab3de9')
equal('пустой адрес — не ссылка', codeFrom(''), null)
equal('чужая решётка — не ссылка', codeFrom('#/settings'), null)
equal('хвост не прощается', codeFrom('#/l/ab3de9/../x'), null)
equal('адрес собирается и читается обратно', codeFrom(addressOf('ab3de9').replace(/^[^#]*/, '')), 'ab3de9')

reply = { code: 'ab3de9' }
equal('ссылка указывает на эту же игру', await linkTo('rel-1', 'lvl-1'), 'https://goo.example/play/#/l/ab3de9')
equal('спрошена у сервера', asked, '/api/releases/rel-1/levels/lvl-1/link')

console.log('\n=== уровень ===')
const mine = { id: 'lvl-1', name: 'Мой черновик', entities: [{ id: 'd', type: 'label', data: {} }] }
lib.absorbLevel(mine, [])

const sentLevel = (over = {}) => ({
  releaseId: 'rel-1', version: 1, story: { id: 'st-1', title: 'История' },
  level: { id: 'lvl-1', name: 'Выпущенный', goal: 1, hash: '0a0a0a0a', entities: [{ id: 'b', type: 'label', asset: 'as', data: { text: 'своё' } }] },
  assets: [{ id: 'as', entities: [{ id: 'm', type: 'label', data: { text: 'общее', size: 7 } }] }],
  ...over,
})
reply = sentLevel()
const got = await openLink('ab3de9')
equal('ассет развёрнут', got.level.entities[0].data.size, 7)
equal('отличие уцелело', got.level.entities[0].data.text, 'своё')
equal('черновик автора не затёрт', lib.level('lvl-1').name, 'Мой черновик')

const rec = { kind: 'level', targetId: 'lvl-1', releaseId: 'rel-1' }
check('запись по ссылке есть с чем сверить', checkRecord({ ...rec, ...stampFor(rec) }).ok)

console.log('\n=== выпуск ===')
equal('обрубок историю не представляет', releaseOfStory('st-1'), null)
noteRelease({ id: 'st-1', title: 'История', releaseId: 'rel-2', version: 2, chapters: [], levels: [] })
equal('выдаётся целый', releaseOfStory('st-1').id, 'rel-2')
reply = sentLevel({ releaseId: 'rel-2' })
await openLink('zzz')
equal('целый обрубком не заменяется', release('rel-2').partial, false)

reply = sentLevel({ level: { id: 'lvl-1' } })
const refused = await openLink('ab3de9').then(() => false, () => true)
check('пустой уровень не принимается', refused)
