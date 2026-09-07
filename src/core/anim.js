// Значение по временной таблице.
//
// Чистая арифметика: ни про сущности, ни про то, что именно двигают, здесь
// ничего не известно. Лежало внутри картинки — случайно, потому что картинка
// была первой, кому это понадобилось.

// Дорожка — список пар «секунда, значение», между точками линейно. Вне списка
// держим крайние значения: таблица, начинающаяся не с нуля, не должна прыгать
// в первом кадре.
export function sample(track, t) {
  if (!track?.length) return null
  if (t <= track[0][0]) return track[0][1]
  const last = track[track.length - 1]
  if (t >= last[0]) return last[1]
  for (let i = 1; i < track.length; i++) {
    const [t1, v1] = track[i]
    if (t > t1) continue
    const [t0, v0] = track[i - 1]
    const span = t1 - t0
    return span > 0 ? v0 + (v1 - v0) * ((t - t0) / span) : v1
  }
  return last[1]
}

// Момент внутри круга. Ноль или отрицательная длительность означает, что круга
// нет: таблица доигрывается один раз и держит последнее значение.
export function phase(t, dur, loop = true) {
  return dur > 0 && loop !== false ? t % dur : t
}

// Кадры вида { t, ... } — то, чем таблицу задаёт автор: одна строка на момент,
// в ней все значения сразу. Для выборки удобнее обратное — по дорожке на
// свойство, поэтому раскладываем один раз, а не на каждом кадре.
export function tracksOf(keys, names) {
  const out = {}
  for (const name of names) {
    const pts = []
    for (const k of keys || []) {
      const v = +k?.[name]
      if (Number.isFinite(v)) pts.push([+k.t || 0, v])
    }
    if (pts.length) out[name] = pts.sort((a, b) => a[0] - b[0])
  }
  return out
}
