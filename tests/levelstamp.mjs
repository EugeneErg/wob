// Проштампованный хеш уровня: кому верить и когда.
//
// ЗАЧЕМ ЭТО ЕСТЬ
//
// Выпуск замораживает содержимое и штампует каждый уровень хешем, какой у него
// был в миг выпуска. Клиент до сих пор этот хеш пересчитывал сам — то есть
// второй раз отвечал на уже отвеченный вопрос, и ради этого ответа тянул к себе
// сущности ВСЕХ уровней истории. По набору оригинала это 1526 КБ на карту, где
// игроку нужен один уровень.
//
// Отсюда правило: есть штамп — верим ему, нет — считаем сами. Оно безопасно не
// по внимательности, а по устройству: штамп снимается при первой же правке.
// Здесь это и проверяется, потому что по хешу решают, засчитать ли рекорд, и
// ошибка тут обнуляет чужие прогоны.

const store = new Map()
globalThis.localStorage = {
  get length() { return store.size },
  key: (i) => [...store.keys()][i],
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}

const { check } = await import('./assert.mjs')
const lib = await import('../src/core/library.js')
const { seed } = await import('./seed.mjs')
seed(lib)
const { levelHash, chapterHash } = await import('../src/core/releases.js')

const storyId = lib.stories()[0].id
const firstChapter = () => lib.chaptersOf(storyId)[0]

console.log('\n=== чему верит хеш уровня ===')
{
  const lvl = lib.level(firstChapter().nodes[0].levelId)
  const { hash: _drop, ...bare } = lvl
  const computed = levelHash(bare)

  check('без штампа хеш считается как раньше', typeof computed === 'string' && computed.length > 0)

  // Штамп берётся как есть, даже если содержимое ему уже не отвечает. Это и
  // есть смысл штампа: он говорит, чем уровень БЫЛ на выпуске.
  check('штамп берётся как есть', levelHash({ ...bare, hash: 'штамп' }) === 'штамп')
  check('и пересчёт его не трогает', levelHash({ ...bare, hash: 'штамп' }) !== computed)
}

console.log('\n=== правка снимает штамп ===')
{
  const id = firstChapter().nodes[0].levelId
  const lvl = lib.level(id)

  // Уровень пришёл из выпуска со штампом. Автор его правит.
  const saved = lib.saveLevel({ ...lvl, hash: 'штамп-от-выпуска', goal: (lvl.goal || 1) + 1 })

  check('сохранённый уровень штампа не несёт', saved.hash === undefined)
  check('и в библиотеке его тоже нет', lib.level(id).hash === undefined)

  // Значит хеш снова считается по содержимому — и правка видна.
  const after = levelHash(lib.level(id))
  check('правка меняет хеш', after !== 'штамп-от-выпуска')
  check('и хеш снова настоящий', typeof after === 'string' && after.length > 0)
}

console.log('\n=== ради чего всё: хеш главы без сущностей ===')
{
  // Главное следствие. Раньше хеш главы требовал сущностей КАЖДОГО её уровня,
  // поэтому карту нельзя было открыть, не привезя всю историю целиком. Со
  // штампом уровень может приехать лёгким — именем, размерами и хешем, — а
  // сущности только когда его откроют.
  seed(lib)

  const heavy = chapterHash(firstChapter())

  // Снимаем штампы с полных уровней — так их штампует выпуск.
  const stamps = new Map()
  for (const n of firstChapter().nodes) stamps.set(n.levelId, levelHash(lib.level(n.levelId)))

  // И подменяем уровни лёгкими: без сущностей, но со штампом. Кладём прямо в
  // хранилище, а не через saveLevel, потому что saveLevel штамп снимает — он
  // для правки автора, а тут уровень именно ПРИШЁЛ таким.
  const shelf = lib.library()
  for (const n of firstChapter().nodes) {
    const i = shelf.levels.findIndex((x) => x.id === n.levelId)
    if (i < 0) continue
    const { entities: _gone, ...light } = shelf.levels[i]
    shelf.levels[i] = { ...light, hash: stamps.get(n.levelId) }
  }

  const lightOne = lib.level(firstChapter().nodes[0].levelId)
  check('уровень и правда стал лёгким', lightOne.entities === undefined)
  check('но штамп при нём', typeof lightOne.hash === 'string')

  const light = chapterHash(firstChapter())

  check(`хеш главы тот же, хотя сущностей нет (${heavy} против ${light})`, heavy === light)
}
