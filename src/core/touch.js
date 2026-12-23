// Палец вместо мыши.
//
// Палец толще курсора: на телефоне шар — это три-пять точек экрана, а
// подушечка закрывает сорок. Здесь две вещи, которых мыши не нужно: помощь в
// попадании и окно, которое можно приблизить.
//
// Обе живут по эту сторону записи. В мир уходит обычная точка в мировых
// координатах, та же, что пришла бы от мыши, — поэтому ни физика, ни повтор, ни
// проверка рекорда о пальцах не знают.

/** Насколько далеко палец может промахнуться, в точках экрана. */
export const REACH = 26

/** Крупнее незачем: шар и так с подушечку, а обзор теряется. */
const CLOSEST = 1.4

const RINGS = 6
const RAYS = 24

/**
 * Что взял палец.
 *
 * Возвращает точку, которую надо отдать миру, или null, если под пальцем пусто.
 *
 * Промах ищется кольцами от середины, ближайшее выигрывает. Менять цель можно
 * только на более важную: копать песок можно откуда угодно, и без этого правила
 * шар рядом с пальцем никогда не выиграл бы у песка под ним.
 *
 * @param {(pt: {x: number, y: number}) => number | null} importance что здесь
 *   можно взять и насколько оно важно; спрашивать обязано быть можно без следа
 */
export function grasp(importance, pt, reach) {
  const here = importance(pt)
  if (here !== null && here >= 0) return pt

  for (let i = 1; i <= RINGS; i++) {
    const r = (reach * i) / RINGS
    let best = null
    let top = here ?? -Infinity

    for (let k = 0; k < RAYS; k++) {
      const a = (k / RAYS) * Math.PI * 2
      const at = { x: pt.x + Math.cos(a) * r, y: pt.y + Math.sin(a) * r }
      const found = importance(at)
      if (found !== null && found > top) { top = found; best = at }
    }

    if (best) return best
  }

  return here === null ? null : pt
}

/** Точек экрана на единицу мира, когда окно видно целиком. */
export const scaleOf = (view, stage) => Math.min(stage.w / view.w, stage.h / view.h)

/** До скольких раз можно приблизить. На большом экране приближать нечего. */
export const closest = (base, stage) => Math.max(1, CLOSEST / scaleOf(base, stage))

/**
 * Окно при таком приближении.
 *
 * Приближенное окно занимает весь экран, а не прежнюю полосу: на телефоне стоя
 * уровень — узкая лента посередине, и держаться её пропорций значило бы
 * приближать в щёлку. Середина окна приходится на `at`.
 */
export function windowAt(base, stage, zoom, at) {
  if (zoom <= 1) return { ...base }

  const s = scaleOf(base, stage) * zoom
  const w = stage.w / s
  const h = stage.h / s

  return { x: at.x - w / 2, y: at.y - h / 2, w, h }
}
