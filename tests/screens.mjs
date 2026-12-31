// Экраны должны рендериться.
//
// Всё остальное в этом хозяйстве проверяется без интерфейса: ядро, записи,
// перемотка, выпуски. Это удобно и быстро, но оставляет дыру ровно там, где
// её труднее всего заметить — в самих экранах. Опечатка в разметке, забытое
// объявление, обращение к тому, чего нет, — сборка на такое не ругается
// (Vite собирает разметку, не выполняя её), тесты ядра тоже, а игрок получает
// чёрный экран.
//
// Именно так и вышло: в списке глав я обратился к счётчику, которого в этом
// компоненте нет. Всё собиралось, все проверки проходили, а кнопка «Играть»
// вела в пустоту.
//
// Здесь экраны отрисовываются по-настоящему, в узле, через тот же Vite, что
// и в браузере. Проверяется не то, как выглядит, а что вообще отрисовалось и
// что Vue не ругался.

import { createServer } from 'vite'
import { check } from './assert.mjs'

// localStorage: библиотека и настройки живут в нём
const store = new Map()
globalThis.localStorage = {
  get length() { return store.size },
  key: (i) => [...store.keys()][i],
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}

// Личные настройки разработчика из .env.local на экраны попадать не должны:
// иначе проверка у него и в CI смотрит на разные экраны.
process.env.VITE_DEV_LOGIN = ''
process.env.VITE_GOOGLE_CLIENT_ID = ''

const server = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
  // Браузера здесь нет, и собирать зависимости для него незачем: закрытый
  // раньше срока сервер бросал эту сборку на полпути и сыпал ошибками.
  optimizeDeps: { noDiscovery: true },
})

// Vue берём напрямую, а не через Vite: сам Vite грузит его как CommonJS и
// спотыкается. Компоненты же обязаны идти через Vite — иначе их .vue не
// превратится в код.
const { createSSRApp } = await import('vue')
const { renderToString } = await import('@vue/server-renderer')
const lib = await server.ssrLoadModule('/src/core/library.js')

// Сущности регистрируются побочным действием импорта, и делает это main.js,
// которого здесь нет. Без этой строки редактор рисовался с пустым рельсом —
// то есть проверялся не тот экран, который видит автор.
await server.ssrLoadModule('/src/entities/index.js')

// Библиотека больше не засевает себя встроенным содержимым — оно приходит из
// каталога, а в сборке его нет. Экранам всё равно нужно что-то рисовать, так
// что засеваем явно, теми же данными, что раньше лежали в бандле.
const { seed } = await import('./seed.mjs')
seed(lib)
const story = lib.stories()[0]
const chapter = lib.chaptersOf(story.id)[0]
const level = lib.level(chapter.nodes[0].levelId)

const { words } = await server.ssrLoadModule('/src/core/words.js')

// Что рисуем и с чем. Экраны берутся в обоих ладах, где это осмысленно:
// игровом и редакторском — разметка у них разная, и сломаться может любая.
const screens = [
  ['MainMenu', {}],
  ['SettingsView', {}],
  ['AwardsView', {}],
  ['StoryPicker', { mode: 'play' }],
  ['StoryPicker', { mode: 'edit' }],
  ['StoryCanvas', { storyId: story.id }],
  ['ChapterMap', { mode: 'play', chapterId: chapter.id }],
  ['ChapterMap', { mode: 'edit', chapterId: chapter.id }],
  ['RunsView', { kind: 'level', targetId: level.id }],
  ['RunsView', { kind: 'level', targetId: level.id, releaseId: 'rel-1' }],
  ['GameView', { level }],
  ['GameView', { level, speedrun: true }],
  // Редактор сюда не входил, хотя разметки в нём больше, чем в любом другом
  // экране: рельс сущностей, холст, инспектор. Ровно та дыра, ради которой
  // этот файл и написан, — только на самом большом экране.
  ['EditorView', { levelId: level.id, chapterId: chapter.id, storyId: story.id }],
]

for (const [name, props] of screens) {
  const warns = []
  let ok = false
  let detail = ''
  try {
    const mod = await server.ssrLoadModule(`/src/views/${name}.vue`)
    const app = createSSRApp(mod.default, props)
    app.config.warnHandler = (msg) => warns.push(msg)
    const html = await renderToString(app)
    ok = html.length > 0 && warns.length === 0
    detail = warns.length ? warns[0].split('\n')[0].slice(0, 120) : `${html.length} символов`
  } catch (e) {
    detail = e.message.split('\n')[0].slice(0, 160)
  }
  const lad = props.mode ? ` (${props.mode === 'edit' ? 'редактор' : 'игра'})` : ''
  check(`${name}${lad} рисуется без ошибок`, ok, detail)
}

// Выбор режима стоит там же, где выбор того, что играть: на карточке истории,
// на карточке главы, в меню точки уровня. Отдельного экрана с вопросом нет —
// решение и вход стали одним действием.
const draw = async (path, props) => {
  const mod = await server.ssrLoadModule(path)
  const app = createSSRApp(mod.default, props)
  app.config.warnHandler = () => {}
  return renderToString(app)
}

{
  // The main menu is now built around what the player can do, so it names the
  // ways of playing outright. Speedrunning used to hide on a small button
  // inside a story card, where nobody who was not already looking for it ever
  // found it.
  const html = await draw('/src/views/MainMenu.vue', {})
  // The words follow the device's language, so they are asked for the same way.
  const { wordsFor } = await server.ssrLoadModule('/src/core/words.js')
  const t = wordsFor(globalThis.navigator?.language)
  check('the menu offers all three ways in',
    [t.play, t.speedrun, t.create].every((w) => html.includes(`>${w}</button>`)))

  // Continue is absent rather than disabled when there is nothing to continue:
  // an empty Continue button is a promise the game cannot keep yet.
  //
  // The class is checked rather than the word, because Vue leaves template
  // comments in the rendered markup and one of them explains this very button.
  check('nothing to continue on a first visit', !html.includes(`${t.resume}<small`))

  // Signing in is a menu item like the others, in the same shape as the rest.
  // It briefly lived on the settings screen, which was the wrong place: it is
  // something people come here to do, unlike a frame cap.
  // Не по слову «Sign in»: надпись на кнопке рисует Google уже в браузере, а
  // проверка на текст однажды прошла на комментарии в шаблоне — Vue выводит их
  // в разметку. Ищем узел, в который кнопка встанет.
  check('signing in is offered on the menu itself', html.includes('class="gbtn"'))
  check('the sign-in control has a face of its own under it', html.includes('class="face"'))

  // Only the frame cap moved. It used to unfold under the menu, putting a
  // device preference in front of everyone every time they opened the game.
  check('settings is offered as a place to go', html.includes('Settings'))
  check('the frame cap is not on the front page', !html.includes('<select'))
}
{
  // The board and your own recordings answer different questions, so they are
  // two lists rather than one — and on a draft there is no board at all,
  // because times only compare within one published version.
  const draft = await draw('/src/views/RunsView.vue', { kind: 'level', targetId: level.id })
  check('runs screen offers both lists', draft.includes('Leaderboard') && draft.includes('My runs'))

  const released = await draw('/src/views/RunsView.vue', {
    kind: 'level', targetId: level.id, releaseId: 'rel-1',
  })
  check('a released version still offers the board', released.includes('Leaderboard'))
}
{
  // Rendered before the network answers, which is what a player sees first.
  // The tabs and the list arrive with the data; what must be there immediately
  // is a screen that explains itself rather than an empty rectangle.
  const html = await draw('/src/views/AwardsView.vue', {})
  check('achievements screen has a heading and a way back',
    html.includes('Achievements') && html.includes('Menu'))
  check('and says it is working rather than showing nothing', html.includes('Loading'))
}
{
  const html = await draw('/src/views/SettingsView.vue', {})
  check('settings holds the frame rate', html.includes('Frames per second'))
  check('settings does not own signing in', !html.includes('Account'))
}
{
  const html = await draw('/src/views/StoryPicker.vue', { mode: 'play' })
  check('a story offers both ways of playing',
    html.includes('Play') && html.includes('Speedrun'))
}
{
  // Arriving through Speedrun must not make the player hunt for it a second
  // time: the same two options, with the other one led with.
  const html = await draw('/src/views/StoryPicker.vue', { mode: 'play', intent: 'speedrun' })
  check('coming in through Speedrun leads with Speedrun',
    html.includes('sr primary') && html.includes('Play'))
}
{
  const html = await draw('/src/views/ChapterMap.vue', { mode: 'play', chapterId: chapter.id })
  check('a chapter offers the choice too',
    html.includes(words.common.playThrough) && html.includes(words.speedrun))
}
{
  const html = await draw('/src/views/ChapterMap.vue', { mode: 'play', chapterId: chapter.id, speedrun: true })
  check('but inside a running speedrun the chapter is not asked again',
    !html.includes('>Speedrun<'))
}

// --- всё новое доступно в редактору -----------------------------------------
// Первое правило из РЕШЕНИЯ.md: если импортёр может это положить, автор может
// это задать руками. Правило нарушается тихо — поле заводится ради переноса,
// экран о нём не знает, и своя история остаётся без него навсегда.
{
  const canvas = await draw('/src/views/StoryCanvas.vue', { storyId: story.id })

  // По классу кнопки, а не по слову: слово «Задник» стоит и в подписи меню
  // выбранного задника, и в комментарии шаблона — Vue выводит комментарии в
  // разметку, и проверка на слово однажды уже прошла на комментарии.
  check('доска предлагает задник истории', canvas.includes('pick-backdrop'))

  // Форма главы открывается по нажатию, и в разметке доски её нет. Проверяем
  // не разметку, а сам список полей — тот же, что берёт экран.
  const { CHAPTER_SLOTS } = await server.ssrLoadModule('/src/core/forms.js')

  check('и форма главы — значок на доске', CHAPTER_SLOTS.some((f) => f.key === 'icon'))
}

// --- у главы со значком доска показывает силуэт, а не прямоугольник ----------
// Иначе автор ставит главы вслепую: у игрока они картинки со своей формой, а
// здесь были бы одинаковые плитки, и вопрос «не лезут ли они друг на друга»
// решался бы только запуском игры.
{
  const c = lib.chaptersOf(story.id)[0]
  const был = c.icon

  c.icon = '/api/media/значок.png'
  const сознач = await draw('/src/views/StoryCanvas.vue', { storyId: story.id })

  check('значок главы виден на доске', сознач.includes('area-icon'))
  check('и глава помечена как несущая его', сознач.includes('marked'))

  c.icon = ''
  const без = await draw('/src/views/StoryCanvas.vue', { storyId: story.id })

  check('без значка глава остаётся прямоугольником', !без.includes('area-icon'))

  c.icon = был
}

// --- задник истории виден на доске автора ------------------------------------
{
  const s = lib.story(story.id)
  const был = s.backdrop

  s.backdrop = { src: '/api/media/планета.png', x: -100, y: -100, w: 400, h: 300 }
  const html = await draw('/src/views/StoryCanvas.vue', { storyId: story.id })

  check('задник нарисован', html.includes('backdrop'))
  check('и именно той картинкой, что положили', html.includes('планета.png'))

  s.backdrop = был
}

// --- глава без картинки -------------------------------------------------------
// Картинка у главы необязательна, а войти в неё надо всё равно. Раньше такие
// главы пропускались, и историю без картинок игрок не мог даже начать.
{
  const own = lib.chaptersOf(story.id)
  const html = await draw('/src/views/StoryView.vue', { storyId: story.id })

  check('главы видны без картинок', own.every((c) => !c.icon) && (html.match(/class="plain"/g) || []).length === own.length,
    `${own.length}`)
  check('открытая названа', html.includes(own[0].title))
  check('нажать есть на что', (html.match(/class="grab"/g) || []).length === own.length)
}

// --- подписи точек не висят все сразу ----------------------------------------
// Пока точки раскладывались сеткой, подписи у всех сразу читались. Теперь точки
// стоят там, где их поставил автор: двенадцать точек первого острова оригинала
// умещаются в один холм, и двенадцать подписей превращаются в кашу. Показывается
// подпись той, на которую показывают, — как в оригинале и как на соседнем экране.
{
  const html = await draw('/src/views/ChapterMap.vue', { mode: 'play', chapterId: chapter.id })
  const кружков = (html.match(/class="dot"/g) || []).length
  const подписей = (html.match(/class="cap"/g) || []).length

  check(`точки на карте есть — ${кружков}`, кружков > 0)
  check(`а подписей ни одной, пока ни на что не показывают — ${подписей}`, подписей === 0)
}

// --- тропы на карте видны и в спидране ---------------------------------------
// Тропа рисуется, когда пройден уровень, из которого она ведёт. Раньше это
// считалось по общему прогрессу, а в спидране он не пишется вовсе — и карта
// превращалась в набор несвязанных точек.
{
  const mod = await server.ssrLoadModule('/src/views/ChapterMap.vue')
  const seg = (t) => ({ ticks: t, finished: true, seed: 1, rate: 60, input: [], camera: [], checks: [] })
  const { ChainRun } = await server.ssrLoadModule('/src/core/chain.js')

  // попытка, в которой первый уровень главы уже пройден
  const run = new ChainRun({ kind: 'chapter', targetId: chapter.id })
  run.push(seg(300), { levelId: chapter.nodes[0].levelId, chapterId: chapter.id })

  const draw = async (props) => {
    const app = createSSRApp(mod.default, props)
    app.config.warnHandler = () => {}
    return renderToString(app)
  }
  const lines = (html) => (html.match(/<line/g) || []).length

  const inRun = await draw({ mode: 'play', chapterId: chapter.id, run, speedrun: true })
  check('в спидране тропа к следующему уровню видна', lines(inRun) > 0,
    `${lines(inRun)} троп при пройденном первом уровне`)

  const fresh = new ChainRun({ kind: 'chapter', targetId: chapter.id })
  const atStart = await draw({ mode: 'play', chapterId: chapter.id, run: fresh, speedrun: true })
  check('а пока ничего не пройдено — троп нет', lines(atStart) === 0)

  const edit = await draw({ mode: 'edit', chapterId: chapter.id })
  check('в редакторе видны все тропы сразу', lines(edit) > 0, `${lines(edit)}`)
}

// --- уровень не заканчивается сам --------------------------------------------
// Кнопка «Закончить» появляется, когда цель выполнена, и до неё игра идёт
// дальше: можно загнать больше шаров, чем требуется.
{
  const mod = await server.ssrLoadModule('/src/views/GameView.vue')
  const app = createSSRApp(mod.default, { level })
  app.config.warnHandler = () => {}
  const html = await renderToString(app)
  check('пока цель не выполнена, кнопки «Закончить» нет', !html.includes('Закончить'))
}

// --- полоса времени -----------------------------------------------------------
// Показывает три вещи: где мы, докуда развёрнуто и куда можно тянуть. Ширины
// считаются долями, поэтому их видно прямо в разметке.
{
  const html = await draw('/src/components/Timeline.vue', { value: 30, max: 120, buffered: 60 })
  check('бегунок стоит на своей доле', html.includes('left:25%') || html.includes('left: 25%'), 'ждём 25%')
  check('развёрнутая часть показана отдельно', html.includes('50%'), 'ждём 50%')

  const all = await draw('/src/components/Timeline.vue', { value: 10, max: 100, buffered: -1 })
  check('без ограничения развёрнутым считается всё', all.includes('100%'))

  const off = await draw('/src/components/Timeline.vue', { value: 10, max: 100, disabled: true })
  check('в спидране полоса только показывает', off.includes('off'))
}

// --- рельс редактора ----------------------------------------------------------
// Кнопки берутся из реестра, а не перечислены в разметке. Проверяем именно это:
// сущность, объявленная одной строкой в entities/index.js, обязана появиться в
// редакторе сама, без единой правки экрана.
{
  const html = await draw('/src/views/EditorView.vue', {
    levelId: level.id, chapterId: chapter.id, storyId: story.id,
  })
  const { allEntities } = await server.ssrLoadModule('/src/core/registry.js')
  const missing = allEntities().map((d) => d.title).filter((t) => !html.includes(t))
  check('каждая сущность реестра стала кнопкой', !missing.length,
    missing.length ? `нет: ${missing.join(', ')}` : `${allEntities().length} кнопок`)
}

// --- доступность полей автору --------------------------------------------------
// Импортёр может положить в уровень что угодно, а автор руками — только то, что
// открыто в инспекторе. Разница между этими двумя множествами и есть ответ на
// вопрос «сможет ли кто-то сделать такой же уровень сам».
//
// Поля, которые правятся не инспектором, а прямо на холсте, перечислены явно:
// молчаливое исключение здесь означало бы, что проверка ничего не проверяет.
{
  const { allEntities } = await server.ssrLoadModule('/src/core/registry.js')
  const onCanvas = new Set([
    'points', 'polys',        // контур тянут ручками
    'x', 'y',                 // перетаскиванием
    'links',                  // групповой операцией
    'color', 'fill', 'edge', 'linkColor', 'inner', 'surface', 'panel', 'fireColor',
  ])
  // Закрытых полей не осталось. Раньше здесь был назван один — покадровая
  // анимация картинки: импортёр её клал, а руками задать было нечем. Она стала
  // списком кадров, как у дорожки, и открылась обычным полем.
  const shut = []
  // Список, в который нельзя добавить строку, открыт только наполовину: автор
  // правит то, что уже лежит, а завести своё не может. Именно так пролёт камеры
  // числился доступным, хотя строк у него ноль и взяться им было неоткуда.
  // Проверка ловит это отдельно, потому что по одному имени поля не видно.
  const half = []

  for (const def of allEntities()) {
    const data = def.defaults()
    const fields = def.editor?.props?.(data) || []
    const props = new Set(fields.map((f) => f.key))
    for (const key of Object.keys(data)) {
      const id = `${def.type}.${key}`
      if (props.has(key) || onCanvas.has(key)) continue
      shut.push(id)
    }
    for (const f of fields) {
      // `fromCanvas` — строки берутся жестом, а не кнопкой: у рельсов их ровно
      // столько, сколько точек в нарисованном пути.
      if (f.type !== 'list' || f.grow || f.fromCanvas) continue
      if (!(data[f.key] || []).length) half.push(`${def.type}.${f.key}`)
    }
  }
  check('всё, что кладёт импортёр, автор может задать и сам', !shut.length,
    shut.length ? `недоступно: ${shut.join(', ')}` : 'закрытых полей нет')
  check('и списки можно наполнить, а не только подправить', !half.length,
    half.length ? `строку не завести: ${half.join(', ')}` : 'у каждого списка есть откуда взяться строкам')

  // Кнопка «добавить» бесполезна, если строка выходит негодной. Проверяем
  // заготовку каждого растущего списка: у неё должны быть все клетки, и первая
  // строка не имеет права обнулить то, чей ноль означает «исчезло».
  const { blankRow } = await server.ssrLoadModule('/src/core/rows.js')
  const bad = []
  for (const def of allEntities()) {
    for (const f of def.editor?.props?.(def.defaults()) || []) {
      if (f.type !== 'list' || !f.grow) continue
      const row = blankRow(f, undefined)
      const keys = f.fields.map((s) => s.key)
      if (!keys.every((k) => row[k] !== undefined)) { bad.push(`${def.type}.${f.key}: неполная строка`); continue }
      // Нейтраль названа полем — проверяем, что она до строки доехала.
      for (const s of f.fields) {
        if (s.def !== undefined && row[s.key] !== s.def) bad.push(`${def.type}.${f.key}.${s.key}: ${row[s.key]} вместо ${s.def}`)
      }
      // Вторая строка повторяет первую: кадр рядом с предыдущим, а не в нуле.
      const next = blankRow(f, row)
      if (JSON.stringify(next) !== JSON.stringify(row)) bad.push(`${def.type}.${f.key}: вторая строка не повторила первую`)
    }
  }
  check('новая строка выходит годной', !bad.length, bad.length ? bad.join('; ') : 'заготовки полные')
}

// «Продолжить» после перезагрузки. Чужая история в браузере не хранится, так что
// библиотека о ней ничего не знает, и кнопка пропадала у каждого, кто вернулся.
{
  const { remember, forget } = await server.ssrLoadModule('/src/core/recent.js')
  const { default: Menu } = await server.ssrLoadModule('/src/views/MainMenu.vue')
  const draw = () => renderToString(createSSRApp(Menu))

  remember({ storyId: 'not-here', storyTitle: 'Чужая', chapterId: 'c', chapterTitle: 'Вчерашняя глава' })
  check('«Продолжить» называет главу, которой нет в библиотеке', (await draw()).includes('Вчерашняя глава'))

  // Закладки, сделанные до этой правки, имён не помнят, но место знают.
  remember({ storyId: 'not-here', chapterId: null })
  const { wordsFor } = await server.ssrLoadModule('/src/core/words.js')
  const resume = wordsFor(globalThis.navigator?.language).resume
  check('старая закладка без имён тоже даёт кнопку', (await draw()).includes(resume))

  forget()
  check('без закладки кнопки нет', !(await draw()).includes(resume))
}

await server.close()
