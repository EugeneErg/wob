// Связь как податливое ограничение (XPBD).
//
// C = |x_b − x_a| − rest, податливость α = 1/spring. Множитель λ копится за
// подшаг и даёт настоящую силу: f = −λ/h². По ней видно натяжение и по ней
// рвётся связь.
//
// Почему не пружина силой k·x + c·v: у шара три связи, суммарное гашение даёт
// c·h/m > 1, гасящая сила за шаг перелетает через ноль и накачивает энергию —
// на четвёртом шаре конструкция взрывается. XPBD устойчив при любой жёсткости,
// потому что коррекция позиционная.

export class DistanceConstraints {
  constructor() {
    this.name = 'distance'
    this.order = 10
  }

  prepare(phys) {
    for (const l of phys.links) l.lambda = 0
  }

  // Гаусс — Зейдель: каждая связь видит уже исправленные предыдущими положения.
  // Для конструкции это правильный выбор — так жёсткость расходится по цепочке
  // за одну итерацию, а не за одну связь на итерацию.
  project(phys, h) {
    const s = phys.store
    const X = s.x, Y = s.y, W = s.w
    const inv = 1 / (h * h)
    for (const l of phys.links) {
      const ia = l.a._i, ib = l.b._i
      const w1 = W[ia], w2 = W[ib]
      const w = w1 + w2
      if (!w) continue
      const dx = X[ib] - X[ia], dy = Y[ib] - Y[ia]
      const d = Math.hypot(dx, dy) || 1e-9
      const nx = dx / d, ny = dy / d
      const C = d - l.rest
      // Верёвка держит, но не распирает. Провисшая не делает ничего — ни
      // коррекции, ни натяжения: это единственное, чем она отличается от
      // пружины, и разница ровно в знаке C.
      if (l.rope && C < 0) { l.lambda = 0; continue }
      const alpha = inv / l.spring
      const dl = (-C - alpha * l.lambda) / (w + alpha)
      l.lambda += dl
      X[ia] -= nx * dl * w1; Y[ia] -= ny * dl * w1
      X[ib] += nx * dl * w2; Y[ib] += ny * dl * w2
    }
  }

  // Гашение — фильтр скорости, а не сила: оно может только отнять
  // относительную скорость вдоль связи, но не добавить.
  //
  // Само число — доля критического гашения, а не доля скорости за шаг. Разница
  // не косметическая. Доля за шаг ничего не говорит о том, что увидишь: 0.25
  // при подшаге 1/120 убивает колебание за тридцать миллисекунд, то есть это
  // «гасить насмерть», хотя по виду поля — четверть. И она молча меняет смысл
  // вместе с подшагом: сделай 1/240, и то же число станет вдвое слабее.
  //
  // Доля критического не зависит ни от подшага, ни от единиц: 0 — связь звенит
  // вечно, 1 — возвращается к длине покоя без единого перелёта, 2 — вяло
  // ползёт обратно. Это то же, чем меряет гашение чужой формат (`dampfac`:
  // 0.002 у шариков, около 0.9 у большинства, 1.9 у SimCommon), и потому
  // перенос — это перенос числа, а не выдуманный множитель.
  //
  // Собственная частота берётся из того, что уже посчитано в цикле:
  // ω₀ = √(k·(1/m₁ + 1/m₂)) — приведённая масса пары. Доля за подшаг выходит
  // из неё: за время h огибающая падает в exp(−ζ·ω₀·h) раз.
  velocity(phys, h) {
    const s = phys.store
    const X = s.x, Y = s.y, VX = s.vx, VY = s.vy, W = s.w
    for (const l of phys.links) {
      if (!l.damping) continue
      const ia = l.a._i, ib = l.b._i
      const w1 = W[ia], w2 = W[ib]
      const w = w1 + w2
      if (!w) continue
      const dx = X[ib] - X[ia], dy = Y[ib] - Y[ia]
      const d = Math.hypot(dx, dy) || 1e-9
      // Провисшая верёвка не гасит: гасить нечему, концы её не чувствуют.
      if (l.rope && d < l.rest) continue
      const nx = dx / d, ny = dy / d
      const vrel = (VX[ib] - VX[ia]) * nx + (VY[ib] - VY[ia]) * ny
      const k = (1 - Math.exp(-l.damping * Math.sqrt(l.spring * w) * h)) * vrel
      VX[ia] += (k * nx * w1) / w; VY[ia] += (k * ny * w1) / w
      VX[ib] -= (k * nx * w2) / w; VY[ib] -= (k * ny * w2) / w
    }
  }

  // Натяжение = сила в связи; сглаживаем, чтобы не рвать от случайного всплеска.
  finish(phys, h) {
    const k = 1 / (h * h)
    let broken = null
    for (const l of phys.links) {
      const f = Math.max(0, -l.lambda * k)
      l.tension += (f - l.tension) * 0.05
      if (l.tension > l.breakForce) (broken ||= []).push(l)
    }
    if (broken) for (const l of broken) phys.removeLink(l)
  }
}
