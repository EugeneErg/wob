// Проигрыватель: сверяет объявленное с тем, что уже звучит.
//
// ПОЧЕМУ СВЕРКА, А НЕ СОБЫТИЯ
//
// Событийный звук («заиграть трек», «остановить») требует, чтобы кто-то помнил
// историю и правильно её отматывал. А в этой игре время идёт не только вперёд:
// повтор прыгает назад, крутится на удвоенной скорости, стоит на паузе. По
// событиям всё это пришлось бы разбирать отдельно, и каждый случай — свой.
//
// Здесь мир каждый кадр объявляет, что ДОЛЖНО звучать сейчас. Проигрыватель
// включает то, чего нет, и глушит то, чего не стало. Пауза объявляет пустой
// список — всё замолкает. Перемотка объявляет то, что звучит в новой точке.
// Ни одного особого случая.
//
// ПОЧЕМУ ГРОМКОСТЬ ГАСНЕТ ПЛАВНО
//
// Резко оборванный звук слышен как щелчок. Затухание за долю секунды дешевле
// любого другого способа от него избавиться.

const FADE = 0.25            // секунды на угасание снятого звука

// Настоящий звук браузера. Вынесен за отдельную дверь, чтобы проигрыватель
// можно было проверить без браузера: проверке подсовывают свою.
const browserAudio = (src, loop) => {
  const a = new Audio(src)
  a.loop = !!loop
  a.volume = 0
  const played = a.play()
  if (played?.catch) played.catch(() => {})   // автозапуск могли не разрешить
  return {
    setVolume(v) { a.volume = Math.max(0, Math.min(1, v)) },
    stop() { a.pause(); a.src = '' },
  }
}

export class Audible {
  constructor(make = browserAudio, loudness = () => 1) {
    this.make = make
    this.loudness = loudness   // общая громкость: её крутят, пока звучит
    this.live = new Map()      // id -> { handle, want, now, gone }
    this.muted = false
  }

  // Список — то, что должно звучать. Всё остальное замолкает.
  apply(list, dt = 1 / 60) {
    const seen = new Set()
    for (const s of list || []) {
      seen.add(s.id)
      let it = this.live.get(s.id)
      if (!it) {
        it = { handle: this.make(s.src, s.loop !== false), now: 0, gone: false }
        this.live.set(s.id, it)
      }
      it.want = s.volume ?? 1
      it.gone = false
    }
    for (const [id, it] of this.live) if (!seen.has(id)) it.gone = true

    const step = dt / FADE
    for (const [id, it] of this.live) {
      const target = it.gone || this.muted ? 0 : it.want
      // Нарастание мгновенное, угасание плавное: звук, который должен звучать,
      // обязан звучать сразу, а снятый — не щёлкнуть.
      it.now = target > it.now ? target : Math.max(target, it.now - step)
      it.handle.setVolume(it.now * this.loudness())
      if (it.gone && it.now <= 0) {
        it.handle.stop()
        this.live.delete(id)
      }
    }
  }

  // Заглушить всё, не забывая, что играло: перемотка и пауза именно это и
  // делают, а после них звук должен продолжиться, а не начаться заново.
  mute(on) { this.muted = !!on }

  stopAll() {
    for (const it of this.live.values()) it.handle.stop()
    this.live.clear()
  }
}
