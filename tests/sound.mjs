// Звук.
//
// Сущность не запускает звук и не знает, играет ли он уже. Каждый кадр она
// объявляет, что должно быть слышно, а сверяет объявленное с действительностью
// проигрыватель. Из этого бесплатно получается всё сложное: пауза объявляет
// пустой список, перемотка — то, что звучит в новой точке, ускоренный повтор —
// то же, что обычный.

import '../src/entities/index.js'
import { World } from '../src/core/world.js'
import { getEntity } from '../src/core/registry.js'
import { Audible } from '../src/core/audio.js'
import { check, equal, near } from './assert.mjs'

const def = getEntity('sound')
const S = def.defaults()
const world = (list) => new World({
  width: 1600, height: 900, gravity: { x: 0, y: 1800 },
  entities: list.map((d, i) => ({ id: `s${i}`, type: 'sound', data: { ...S, ...d } })),
})

// Подставная звуковая дверь: проигрыватель проверяется без браузера.
function fake() {
  const log = []
  const vol = new Map()
  const make = (src, loop) => {
    log.push(`старт ${src}${loop ? ' по кругу' : ''}`)
    return { setVolume(v) { vol.set(src, v) }, stop() { log.push(`стоп ${src}`) } }
  }
  return { log, vol, player: new Audible(make) }
}

// --- 1. что объявляется -------------------------------------------------------
console.log('=== объявление ===')

let w = world([{ src: 'music.ogg', volume: 0.6 }])
w.step(1 / 60)
equal('звук объявлен', w.sounds.length, 1)
equal('с нужным файлом и громкостью', `${w.sounds[0].src} ${w.sounds[0].volume}`, 'music.ogg 0.6')

const mute = world([{ src: '' }])
mute.step(1 / 60)
equal('без файла не объявляется ничего', mute.sounds.length, 0)

w = world([{ src: 'hum.ogg', signal: 'on' }])
w.step(1 / 60)
equal('ждущий сигнала молчит', w.sounds.length, 0)
w = world([{ src: 'hum.ogg', signal: 'on', invert: true }])
w.step(1 / 60)
equal('с обратным условием звучит', w.sounds.length, 1)

// Список живёт один кадр: молчание — обычное состояние, а не пропажа.
w = world([{ src: 'music.ogg' }])
w.step(1 / 60)
equal('за кадр объявлено ровно одно', w.sounds.length, 1)
w.step(1 / 60)
equal('и на следующем снова одно, а не два', w.sounds.length, 1)

// --- 2. проигрыватель включает один раз ---------------------------------------
console.log('\n=== сверка с действительностью ===')

w = world([{ src: 'music.ogg', volume: 0.8 }])
const a = fake()
for (let i = 0; i < 10; i++) { w.step(1 / 60); a.player.apply(w.sounds) }
equal('включён один раз, а не каждый кадр', a.log.join('|'), 'старт music.ogg по кругу')
near('громкость дошла', a.vol.get('music.ogg'), 0.8, 1e-9)

// --- 3. снятое гаснет и умолкает ----------------------------------------------
// Резко оборванный звук слышен как щелчок, поэтому громкость сходит на нет за
// долю секунды, и только потом звук останавливают.
console.log('\n=== снятие ===')

a.player.apply([], 1 / 60)
check('сразу после снятия ещё звучит, но тише', a.vol.get('music.ogg') > 0 && a.vol.get('music.ogg') < 0.8,
  `громкость ${a.vol.get('music.ogg').toFixed(3)}`)
check('и не остановлен', !a.log.includes('стоп music.ogg'))
for (let i = 0; i < 30; i++) a.player.apply([], 1 / 60)
check('погаснув, останавливается', a.log.includes('стоп music.ogg'))
equal('и забывается', a.player.live.size, 0)

// --- 4. заглушка не забывает ---------------------------------------------------
// Пауза и перемотка глушат, но не снимают: после них музыка обязана
// продолжиться, а не начаться заново.
console.log('\n=== пауза и перемотка ===')

const b = fake()
w = world([{ src: 'm.ogg', volume: 1 }])
w.step(1 / 60)
b.player.apply(w.sounds)
b.player.mute(true)
for (let i = 0; i < 30; i++) b.player.apply(w.sounds, 1 / 60)
near('на паузе замолкает', b.vol.get('m.ogg'), 0, 1e-6)
equal('но не останавливается', b.log.filter((l) => l.startsWith('стоп')).length, 0)
b.player.mute(false)
b.player.apply(w.sounds, 1 / 60)
check('сняли паузу — звучит снова', b.vol.get('m.ogg') > 0)
equal('и заново не запускался', b.log.filter((l) => l.startsWith('старт')).length, 1)

// --- 5. несколько звуков --------------------------------------------------------
console.log('\n=== несколько ===')

const c = fake()
w = world([{ src: 'a.ogg', volume: 0.5 }, { src: 'b.ogg', volume: 0.2 }])
w.step(1 / 60)
equal('оба объявлены', w.sounds.length, 2)
check('и у них разные имена', w.sounds[0].id !== w.sounds[1].id, w.sounds.map((s) => s.id).join(' '))
c.player.apply(w.sounds)
equal('оба включены', c.log.length, 2)
c.player.apply(w.sounds.slice(0, 1))
for (let i = 0; i < 30; i++) c.player.apply(w.sounds.slice(0, 1), 1 / 60)
check('снятый умолк, оставшийся звучит',
  c.log.includes('стоп b.ogg') && !c.log.includes('стоп a.ogg'), c.log.join(' | '))

// --- 6. ни во что не вмешивается -------------------------------------------------
console.log('\n=== ничего не трогает ===')

w = world([{ src: 'm.ogg' }])
for (let i = 0; i < 60; i++) w.step(1 / 60)
equal('тел не заводит', w.physics.points.length, 0)

// --- 7. редактор ------------------------------------------------------------------
console.log('\n=== редактор ===')

const keys = def.editor.props().map((f) => f.key)
for (const k of ['src', 'volume', 'loop', 'signal']) check(`${k} есть в инспекторе`, keys.includes(k))
equal('файл выбирается медиатекой', def.editor.props().find((f) => f.key === 'src').type, 'media')

// Значок нужен автору: звук не виден, и без метки его нечем взять и негде
// увидеть, что он на уровне вообще есть.
const marked = def.shapes({ ...S, src: 'm.ogg' }, null, null)
const silent = def.shapes({ ...S, src: '' }, null, null)
check('звук помечен на холсте', marked.length >= 2)
check('а пустой перечёркнут', silent.length > marked.length)
equal('и метку можно убрать', def.shapes({ ...S, src: 'm.ogg', show: false }, null, null).length, 0)

// --- 8. общая громкость -------------------------------------------------------------
console.log('\n=== общая громкость ===')
{
  let level = 0.5
  const heard = []
  const player = new Audible(() => ({ setVolume: (v) => heard.push(v), stop() {} }), () => level)
  player.apply([{ id: 'a', src: 'a.ogg', volume: 0.8 }])
  equal('умножается на громкость самого звука', heard.at(-1), 0.4)
  level = 0
  player.apply([{ id: 'a', src: 'a.ogg', volume: 0.8 }])
  equal('и меняется на ходу', heard.at(-1), 0)
}
