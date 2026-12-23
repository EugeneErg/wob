// Проверка попыток: уровень, доведённый до цели, глава и история.
//
// Соседний verify.mjs держится на брошенной попытке, и поэтому не заметил
// главного: проверка не засчитывала НИ ОДНОГО прогона. Конец уровня объявлял
// экран игры, а у проверки экрана нет. Поэтому здесь прогоны настоящие: шар
// ставится мышью, доезжает до трубы, и попытка заканчивается.
//
// Реестр сущностей здесь намеренно НЕ подключается первым: его обязана поднять
// сама служба. Запущенная отдельно, она без него считала бы пустые миры.

import { execFileSync } from 'node:child_process'
import { verify } from '../tools/verifier.mjs'
import { currentVersion, engineFor } from '../tools/engines.mjs'
import { PLAY } from '../src/core/run.js'
import { EVENTS } from '../src/core/globals.js'
import { ChainRun } from '../src/core/chain.js'
import { KIND } from '../src/core/replays.js'
import { rankable, submitRun, SCOPE, CATEGORY } from '../src/core/records.js'
import { level } from './level.mjs'
import { check, equal } from './assert.mjs'

const { Run } = await engineFor(currentVersion)

// Башня с трубой, опущенной к самой постройке: хватает одного шара.
const easy = (id) => {
  const l = level('lvl-tower')
  l.id = id
  l.goal = 1
  l.entities.find((e) => e.type === 'pipe').data.points = [[745, 640], [745, 70], [1300, 70]]
  return l
}

/** Сыграть: поставить шар под трубу, дождаться цели и ещё чуть-чуть помедлить. */
function win(lvl, { linger = 25, x = 745.123 } = {}) {
  const run = new Run(lvl, { mode: PLAY, seed: 7, speedrun: true })
  let got = 0
  run.world.on(EVENTS.progress, (e) => { got += e?.delta ?? 1 })
  const frame = (n) => { for (let i = 0; i < n; i++) run.frame(1 / 60) }
  frame(60)
  const ball = run.world.instances.find((i) => i.type === 'game-ball' && i.rt.state === 'free')
  run.down({ x: ball.rt.p.x, y: ball.rt.p.y })
  for (let k = 0; k < 20; k++) { run.move({ x, y: 720.456 }); frame(1) }
  run.up({ x, y: 720.456 })
  for (let i = 0; i < 60 * 120 && got < lvl.goal; i++) frame(1)
  const reachedAt = run.tick
  frame(linger)
  run.finish()
  return { ...run.snapshot(), reachedAt, got }
}

/** Бросить: немного поиграть и уйти. */
function quit(lvl) {
  const run = new Run(lvl, { mode: PLAY, seed: 7, speedrun: true })
  for (let i = 0; i < 40; i++) run.frame(1 / 60)
  return run.snapshot()
}

const one = easy('one')
const two = easy('two')
const snap = win(one)

console.log('=== уровень ===')
check('уровень действительно пройден', snap.got >= 1 && snap.finished, `цель на тике ${snap.reachedAt}, конец на ${snap.ticks}`)
check('координаты в записи дробные', snap.input.some((v) => !Number.isInteger(v)))

const claim = (over = {}) => ({
  level: one, seed: snap.seed, input: snap.input, checks: snap.checks,
  ticks: snap.ticks, rulesVersion: currentVersion, ...over,
})

const good = await verify(claim())
check('честный прогон засчитан', good.ok === true, good.reason || '')
equal('мир совпал с сыгранным', good.diverged, null)
check('кнопку можно нажать сразу', (await verify(claim({ ticks: snap.reachedAt }))).ok)
equal('но не раньше цели', (await verify(claim({ ticks: snap.reachedAt - 1 }))).reason, 'wrong-time')
equal('чужие отметки сами по себе не приговор', (await verify(claim({ checks: [1, 2, 3] }))).ok, true)

const nothing = await verify(claim({ input: [] }))
equal('без ввода цели нет', nothing.ok, false)
equal('а если отметки разошлись, так и сказано',
  (await verify(claim({ input: [], checks: [1, 2, 3] }))).reason, 'diverged')

const strange = { ...one, entities: [...one.entities, { id: 'z', type: 'ещё-не-придумано', data: {} }] }
equal('незнакомая сущность — не вина игрока', (await verify(claim({ level: strange }))).undecided, true)

const byRef = { ...one, entities: [...one.entities, { id: 'r', asset: 'skin', data: {} }] }
equal('ненайденный ассет — тоже', (await verify(claim({ level: byRef }))).undecided, true)
const skin = { id: 'skin', entities: [{ id: 'a', type: 'label', data: { x: 10, y: 10, text: 'a' } }] }
check('найденный разворачивается', (await verify(claim({ level: byRef, assets: [skin] }))).ok)

console.log('\n=== откат ===')
// Сыграть, вернуться и доиграть: пройдено честно, но не в один заход.
const back = new Run(one, { mode: PLAY, seed: 7 })
for (let i = 0; i < 90; i++) back.frame(1 / 60)
back.rollback(40)
for (let i = 0; i < 90; i++) back.frame(1 / 60)
back.finish()
check('прогон с откатом в таблицу не идёт', !rankable(back.snapshot()))
check('сыгранный подряд идёт', rankable(snap))
check('брошенный — нет', !rankable(quit(one)))
check('в обычной игре без отката — тоже идёт', rankable({ ...snap, speedrun: false }))

console.log('\n=== глава ===')
// Имена точек выдаёт сервер, и на имена уровней они не похожи.
const story = {
  start: 'p-1',
  chapters: [
    { id: 'c1', nodes: [{ id: 'p-1', levelId: 'one', next: ['p-2'] }, { id: 'p-2', levelId: 'two', next: ['p-3'] }] },
    { id: 'c2', nodes: [{ id: 'p-3', levelId: 'one', next: [] }] },
  ],
}
const visits = { 'p-1': one, 'p-2': two, 'p-3': one }
const attempt = (kind, targetId, route) => {
  const run = new ChainRun({ kind, targetId })
  for (const step of route) {
    const [nodeId, how = win] = [].concat(step)
    run.push(how(visits[nodeId]), { levelId: visits[nodeId].id, nodeId })
  }
  return run.snapshot()
}
const asChain = (s, over = {}) => ({
  scope: s.kind, target: s.kind === 'story' ? null : s.targetId, category: 'any',
  ticks: s.ticks, segments: s.segments, rulesVersion: currentVersion,
  story, levels: [one, two], assets: [], ...over,
})

const chapter = attempt(KIND.CHAPTER, 'c1', ['p-1', ['p-2', quit], 'p-2'])
const okChapter = await verify(asChain(chapter))
check('честная глава с одной неудачей засчитана', okChapter.ok, okChapter.reason || '')
check('и на 100% тоже', (await verify(asChain(chapter, { category: 'hundred' }))).ok)
equal('время — сумма заходов', (await verify(asChain(chapter, { ticks: chapter.ticks - 1 }))).reason, 'wrong-time')
equal('начать с конца нельзя', (await verify(asChain(attempt(KIND.CHAPTER, 'c1', ['p-2'])))).reason, 'locked-level')
equal('недоигранная глава не глава', (await verify(asChain(attempt(KIND.CHAPTER, 'c1', ['p-1'])))).reason, 'not-finished')
equal('чужая глава не засчитывается', (await verify(asChain(chapter, { target: 'c2' }))).reason, 'wrong-chapter')

const forged = structuredClone(asChain(chapter))
forged.segments[2].input = []
const caught = await verify(forged)
check('подделанный заход пойман', !caught.ok && caught.segment === 2, `${caught.reason}, заход ${caught.segment}`)

console.log('\n=== история ===')
const full = attempt(KIND.STORY, 'st', ['p-1', 'p-2', 'p-3'])
const okStory = await verify(asChain(full, { category: 'hundred' }))
check('честная история засчитана', okStory.ok, okStory.reason || '')
equal('вторая глава заперта, пока не пройдена первая',
  (await verify(asChain(attempt(KIND.STORY, 'st', ['p-3'])))).reason, 'locked-chapter')

console.log('\n=== что уходит на сервер ===')
let sent = null
globalThis.document ??= { cookie: 'XSRF-TOKEN=t' }
globalThis.fetch = async (_url, init) => {
  sent = JSON.parse(init.body)
  return new Response('{}', { status: 201, headers: { 'Content-Type': 'application/json' } })
}
await submitRun('rel', { ...chapter, scope: SCOPE.CHAPTER, target: 'c1', category: CATEGORY.ANY, seed: 7, rulesVersion: currentVersion, input: [] })
equal('заходы главы не теряются', sent.segments.length, 3)
check('дорожка камеры не едет', !('camera' in sent.segments[0]))
check('отправленное проходит проверку', (await verify(asChain({ ...chapter, segments: sent.segments }))).ok)

console.log('\n=== служба сама по себе ===')
// Отдельным процессом: здесь реестр уже поднят, и пустой мир был бы не виден.
const alone = execFileSync('node', ['--input-type=module', '-e', `
  import { readFileSync } from 'node:fs'
  import { verify } from ${JSON.stringify(new URL('../tools/verifier.mjs', import.meta.url).href)}
  const r = await verify(JSON.parse(readFileSync(0, 'utf8')))
  console.log(r.ok)
`], { input: JSON.stringify(claim()), encoding: 'utf8' }).trim()
equal('без чужой помощи засчитывает то же', alone, 'true')
