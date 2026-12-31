// Рисунки «Сухой реки»: каньон на закате.
//
//   node tools/stories/dry-river-art.mjs
//
// Всё нарисовано здесь же, кодом: SVG раскрашивает Chrome и складывает в
// src/levels/dry-river/. Земля обводится по самим уровням, поэтому после правки
// уровня картинки пересобираются, а не поправляются.

import { mkdirSync, writeFileSync } from 'node:fs'
import puppeteer from 'puppeteer-core'
import { levels, FRAME } from './dry-river.mjs'

const OUT = new URL('../../src/levels/dry-river/', import.meta.url)
mkdirSync(OUT, { recursive: true })

const { x: X, y: Y, w: W, h: H } = FRAME
const dice = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
const f = (n) => n.toFixed(1)
const path = (pts, close = true) => 'M' + pts.map(([x, y]) => `${f(x)},${f(y)}`).join('L') + (close ? 'Z' : '')

const LOOK = {
  'dr-sprout': { sky: ['#1f4a63', '#4f8a8f', '#f0b077', '#ffd9a0'], sun: [1180, 420, 95], far: '#b8685a', mid: '#7a3b4a', near: '#4a2238' },
  'dr-fluff': { sky: ['#2a3f6b', '#7a7fae', '#f2a48c', '#ffd8b0'], sun: [420, 330, 80], far: '#a86a7c', mid: '#6a3b5a', near: '#41203f' },
  'dr-gully': { sky: ['#123a52', '#2f7f86', '#e9b36a', '#ffe0a0'], sun: [760, 380, 105], far: '#c0704a', mid: '#7d3a3a', near: '#4a1f2c' },
  'dr-slide': { sky: ['#5a2f4a', '#c0615a', '#ffb067', '#ffe2a6'], sun: [1000, 300, 110], far: '#a84f46', mid: '#6d2c3c', near: '#3e1a2c' },
  'dr-mill': { sky: ['#172a52', '#50548f', '#e07f7a', '#ffc58c'], sun: [705, 270, 150], far: '#8d4a68', mid: '#552c50', near: '#331a36' },
  'dr-water': { sky: ['#0f3550', '#1f7f92', '#8fd0b8', '#ffe9b8'], sun: [1150, 260, 90], far: '#5f8f86', mid: '#3a5f68', near: '#2a3a4a' },
}

// Столовые горы: плоский верх, осыпь по бокам.
function mesas(r, base, low, high, wide, rough = 6) {
  const pts = [[X, Y + H], [X, base]]
  let x = X
  while (x < X + W) {
    const h = low + r() * (high - low)
    const top = wide * (0.5 + r())
    const slope = 30 + r() * 60
    pts.push([x + slope * 0.4, base - h * 0.45], [x + slope * 0.7, base - h * 0.5], [x + slope, base - h])
    for (let k = 1; k < 5; k++) pts.push([x + slope + top * k / 5, base - h + (r() - 0.5) * rough])
    pts.push([x + slope + top, base - h], [x + slope * 1.3 + top, base - h * 0.5], [x + slope * 1.7 + top, base - h * 0.42], [x + slope * 2 + top, base])
    x += slope * 2 + top + r() * wide * 0.8
    pts.push([x, base])
  }
  pts.push([X + W, base], [X + W, Y + H])
  return pts
}

const birds = (r, n) => Array.from({ length: n }, () => {
  const x = 100 + r() * 1300, y = 60 + r() * 180, s = 6 + r() * 9
  return `<path d="M${x - s},${y - s * 0.4}q${s * 0.6},${-s * 0.3} ${s},${s * 0.5}q${s * 0.4},${-s * 0.8} ${s},${-s * 0.5}" fill="none" stroke="#2a1a2c" stroke-width="2" stroke-linecap="round" opacity=".6"/>`
}).join('')

// Сухое дерево: ветвится, пока не станет тонким.
function tree(r, x, y, len, ang, wide, color) {
  const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len
  const bend = (r() - 0.5) * len * 0.35
  let out = `<path d="M${f(x)},${f(y)}Q${f((x + x2) / 2 + bend)},${f((y + y2) / 2)} ${f(x2)},${f(y2)}" stroke="${color}" stroke-width="${f(wide)}" fill="none" stroke-linecap="round"/>`
  if (wide > 1.6) for (const s of [-1, 1]) out += tree(r, x2, y2, len * (0.62 + r() * 0.2), ang + s * (0.3 + r() * 0.45), wide * 0.62, color)
  return out
}

function back(level, look, seed) {
  const r = dice(seed)
  const [sx, sy, sr] = look.sun
  const rays = Array.from({ length: 9 }, (_, i) => {
    const a = i * Math.PI * 2 / 9 + r(), b = a + 0.12 + r() * 0.12
    return `<path d="M${sx},${sy}L${sx + Math.cos(a) * 1900},${sy + Math.sin(a) * 1900}L${sx + Math.cos(b) * 1900},${sy + Math.sin(b) * 1900}Z" fill="#fff" opacity=".05"/>`
  }).join('')
  const clouds = Array.from({ length: 9 }, () => {
    const x = X + r() * W, y = -260 + r() * 560, w = 200 + r() * 420
    return `<g opacity="${f(0.16 + r() * 0.25)}" fill="#fff3dc"><ellipse cx="${x}" cy="${y}" rx="${w}" ry="${8 + r() * 9}"/><ellipse cx="${x + w * 0.2}" cy="${y - 13}" rx="${w * 0.55}" ry="${10 + r() * 8}"/></g>`
  }).join('')
  const strata = (base, n, color) => Array.from({ length: n }, (_, i) => `<path d="M${X},${base + i * 26 + r() * 8}q${W / 4},${-12 + r() * 24} ${W / 2},0t${W / 2},0" stroke="${color}" stroke-width="${2 + r() * 4}" fill="none" opacity=".22"/>`).join('')
  const far = path(mesas(r, 640, 120, 330, 210)), mid = path(mesas(r, 760, 90, 300, 150)), near = path(mesas(r, 860, 40, 150, 260, 14))
  return `
  <defs>
    <linearGradient id="sky" gradientUnits="userSpaceOnUse" x1="0" y1="-350" x2="0" y2="760">${look.sky.map((c, i) => `<stop offset="${[0, 0.45, 0.8, 1][i]}" stop-color="${c}"/>`).join('')}</linearGradient>
    <radialGradient id="glow"><stop offset="0" stop-color="#fff6d8" stop-opacity=".95"/><stop offset=".25" stop-color="#ffe2a0" stop-opacity=".5"/><stop offset="1" stop-color="#ffcf8a" stop-opacity="0"/></radialGradient>
    <linearGradient id="haze" gradientUnits="userSpaceOnUse" x1="0" y1="330" x2="0" y2="800"><stop offset="0" stop-color="${look.sky[2]}" stop-opacity="0"/><stop offset="1" stop-color="${look.sky[3]}" stop-opacity=".75"/></linearGradient>
    <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="${seed}"/><feColorMatrix values="0 0 0 0 1 0 0 0 0 .95 0 0 0 0 .85 0 0 0 .5 -.18"/></filter>
    <clipPath id="cf"><path d="${far}"/></clipPath><clipPath id="cm"><path d="${mid}"/></clipPath>
    <filter id="soft"><feGaussianBlur stdDeviation="2.2"/></filter>
  </defs>
  <rect x="${X}" y="${Y}" width="${W}" height="${H}" fill="url(#sky)"/>
  ${rays}<circle cx="${sx}" cy="${sy}" r="${sr * 5}" fill="url(#glow)"/><circle cx="${sx}" cy="${sy}" r="${sr}" fill="#fff4d0"/>
  ${clouds}
  <g filter="url(#soft)"><path d="${far}" fill="${look.far}"/><g clip-path="url(#cf)">${strata(320, 14, '#fff0d0')}</g></g>
  <rect x="${X}" y="${Y}" width="${W}" height="${H}" fill="url(#haze)"/>
  ${birds(r, 7)}
  <path d="${mid}" fill="${look.mid}"/><g clip-path="url(#cm)">${strata(470, 14, '#ffd9b0')}</g>
  <rect x="${X}" y="${Y}" width="${W}" height="${H}" fill="url(#haze)" opacity=".45"/>
  <path d="${near}" fill="${look.near}" opacity=".9"/>
  ${[-260, 1700, 130 + r() * 200, 1330 + r() * 150].map((x) => tree(r, x, 830, 62 + r() * 30, -Math.PI / 2 + (r() - 0.5) * 0.3, 11, look.near)).join('')}
  <rect x="${X}" y="${Y}" width="${W}" height="${H}" filter="url(#grain)" opacity=".16"/>`
}

// Край уровня продолжается за экран: на высоком телефоне и широком мониторе
// видно то, что за рамкой.
//
// Наклон внутри уровня при этом не меняется: точка на рамке остаётся, а наружу
// от неё уходит вторая.
const spill = (pts, w, h) => {
  const edge = ([x, y]) => x <= 0 || x >= w || y <= 0 || y >= h
  return pts.flatMap((p, i) => {
    if (!edge(p)) return [p]
    const far = [p[0] <= 0 ? X : p[0] >= w ? X + W : p[0], p[1] <= 0 ? Y : p[1] >= h ? Y + H : p[1]]
    const before = edge(pts.at(i - 1)), after = edge(pts[(i + 1) % pts.length])
    return before && after ? [far] : before ? [far, p] : [p, far]
  })
}

// Щербатая кромка: прямая линия в камне читается как заглушка.
function rough(r, pts, amp) {
  const out = []
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length]
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(d / 34))
    for (let k = 0; k < n; k++) {
      const j = k ? (r() - 0.35) * amp : 0
      const nx = (b[1] - a[1]) / d, ny = -(b[0] - a[0]) / d
      out.push([a[0] + (b[0] - a[0]) * k / n - nx * j, a[1] + (b[1] - a[1]) * k / n - ny * j])
    }
  })
  return out
}

function front(level, look, seed) {
  const r = dice(seed + 7)
  let defs = '', body = ''
  const land = level.entities.filter((e) => e.type === 'terrain')
  land.sort((a, b) => a.data.deadly - b.data.deadly).forEach((e, n) => {
    const pts = spill(e.data.points, level.width, level.height)
    if (e.data.deadly) { body += briar(r, spill(e.data.points, level.width, level.height), e.id); return }

    const wall = e.id.startsWith('wall')
    const d = path(rough(r, pts, wall ? 5 : 4))
    defs += `<clipPath id="c${n}"><path d="${d}"/></clipPath>`
    const ys = e.data.points.map((p) => p[1]), top = Math.min(...ys.filter((y) => y > 0), 900)
    let inside = ''
    for (let y = Y; y < Y + H; y += 30 + r() * 26) inside += `<path d="M${X},${f(y)}q${W / 8},${f(-26 + r() * 52)} ${W / 4},0t${W / 4},0t${W / 4},0t${W / 4},0" stroke="${r() < 0.5 ? '#e8a070' : '#140810'}" stroke-width="${f(3 + r() * 12)}" fill="none" opacity="${f(0.07 + r() * 0.08)}"/>`
    for (let k = 0; k < 170; k++) {
      const x = X + r() * W, y = top + r() * r() * 900, s = 4 + r() * 15
      inside += `<path d="M${f(x)},${f(y)}l${f(s)},${f(-s * 0.5)}l${f(s * 0.9)},${f(s * 0.6)}l${f(-s * 0.6)},${f(s * 0.7)}l${f(-s)},${f(-s * 0.1)}Z" fill="${r() < 0.6 ? '#f0b080' : '#120710'}" opacity="${f(0.06 + r() * 0.12)}"/>`
    }
    body += `<path d="${d}" fill="url(#rock)"/><g clip-path="url(#c${n})">${inside}<path d="${d}" fill="none" stroke="#ffcf96" stroke-width="9" opacity=".28"/></g><path d="${d}" fill="none" stroke="#1c0b16" stroke-width="3" opacity=".75"/>`

    // Верх порос: дёрн, трава, корешки под навесами.
    const list = e.data.points
    list.forEach((a, i) => {
      const b = list[(i + 1) % list.length]
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy)
      if (len < 24 || wall) return
      const up = a[1] > 0 && dx > 0 && Math.abs(dy) < dx * 0.6, down = a[1] < level.height && dx < 0 && Math.abs(dy) < -dx * 0.6
      const from = a[0] <= 0 ? X - a[0] : 0, to = b[0] >= level.width ? len + X + W - level.width : len
      if (up) {
        const at = (t) => [a[0] + dx * t / len, a[1] + dy * t / len]
        const [p, q] = [at(from), at(to)]
        body += `<path d="M${f(p[0])},${f(p[1] + 1)}L${f(q[0])},${f(q[1] + 1)}" stroke="#4f5a26" stroke-width="13" stroke-linecap="round"/><path d="M${f(p[0])},${f(p[1] - 2)}L${f(q[0])},${f(q[1] - 2)}" stroke="#a9a045" stroke-width="5" stroke-linecap="round"/>`
        for (let t = from; t < to; t += 5 + r() * 9) {
          const [x, y] = at(t), h = 7 + r() * r() * 26, lean = (r() - 0.4) * 12
          body += `<path d="M${f(x - 2)},${f(y + 3)}Q${f(x + lean * 0.3)},${f(y - h * 0.6)} ${f(x + lean)},${f(y - h)}Q${f(x + lean * 0.3 + 2)},${f(y - h * 0.5)} ${f(x + 2)},${f(y + 3)}Z" fill="${['#c9b85a', '#8d9440', '#66742f', '#e0cd78'][Math.floor(r() * 4)]}"/>`
        }
        for (let t = from + r() * 90; t < to; t += 70 + r() * 150) {
          const [x, y] = at(t)
          body += r() < 0.5
            ? `<path d="M${f(x)},${f(y)}q${f(4 - r() * 8)},-26 ${f(6 - r() * 12)},-46" stroke="#8a7a3a" stroke-width="2.4" fill="none"/><ellipse cx="${f(x)}" cy="${f(y - 50)}" rx="4.5" ry="12" fill="#7a3e28" transform="rotate(${f(r() * 16 - 8)} ${f(x)} ${f(y - 40)})"/>`
            : `<path d="M${f(x - 16)},${f(y + 2)}q2,-17 15,-16q15,-1 17,16Z" fill="#5c3844"/><path d="M${f(x - 12)},${f(y - 5)}q5,-9 13,-9" stroke="#e8a880" stroke-width="2.5" fill="none" opacity=".6"/>`
        }
      }
      if (down) for (let t = from; t < len; t += 16 + r() * 30) {
        const x = a[0] + dx * t / len, y = a[1] + dy * t / len, h = 16 + r() * 46
        body += `<path d="M${f(x)},${f(y - 3)}q${f(r() * 16 - 8)},${f(h * 0.5)} ${f(r() * 18 - 9)},${f(h)}" stroke="#8a5a40" stroke-width="${f(1.4 + r() * 2.4)}" fill="none" stroke-linecap="round"/>`
      }
    })
  })
  return `<defs><linearGradient id="rock" gradientUnits="userSpaceOnUse" x1="0" y1="150" x2="0" y2="1050"><stop offset="0" stop-color="#8a4a48"/><stop offset=".55" stop-color="#5e2f3e"/><stop offset="1" stop-color="#2a1424"/></linearGradient>${defs}</defs>${body}`
}

// Терновник: переплетённые лозы по форме области и шипы наружу.
function briar(r, pts, id) {
  // Шипы смотрят наружу, в какую бы сторону ни шёл обход.
  const area = pts.reduce((s, [x, y], i) => { const [q, z] = pts[(i + 1) % pts.length]; return s + x * z - q * y }, 0)
  if (area < 0) pts = pts.slice().reverse()
  const d = path(pts)
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  let out = `<defs><clipPath id="t-${id}"><path d="${d}"/></clipPath></defs><path d="${d}" fill="#2a0d1e"/><g clip-path="url(#t-${id})">`
  for (let k = 0; k < 9; k++) {
    const y = y0 + (y1 - y0) * r()
    let p = `M${x0 - 20},${f(y)}`
    for (let x = x0; x < x1 + 60; x += 60) p += `T${f(x + 60)},${f(y0 + (y1 - y0) * r())}`
    out += `<path d="${p}" stroke="${['#5c1c38', '#7d2444', '#47142e'][k % 3]}" stroke-width="${f(5 + r() * 6)}" fill="none"/>`
  }
  out += '</g>'
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length], len = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (len < 4) return
    const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len
    out += `<path d="M${f(a[0])},${f(a[1])}L${f(b[0])},${f(b[1])}" stroke="#8f2a4c" stroke-width="6" stroke-linecap="round"/>`
    for (let t = 5; t < len; t += 11 + r() * 8) {
      const x = a[0] + ux * t, y = a[1] + uy * t, h = 9 + r() * 10, s = (r() - 0.5) * 8
      out += `<path d="M${f(x - ux * 4)},${f(y - uy * 4)}L${f(x + uy * h + ux * s)},${f(y - ux * h + uy * s)}L${f(x + ux * 4)},${f(y + uy * 4)}Z" fill="${r() < 0.3 ? '#ff7a8a' : '#d1495b'}"/>`
    }
  })
  return out
}

const dome = (id, a, b, c) => `<radialGradient id="${id}" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="${a}"/><stop offset=".55" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient>`
const leaf = (x, y, s, rot, c) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><path d="M0,0C-15,-12 -13,-34 0,-46C13,-34 15,-12 0,0Z" fill="${c}"/><path d="M0,-2V-38" stroke="#2f4a1c" stroke-width="2.4" opacity=".55"/></g>`

// Мелочь: рамка своя у каждой, середина картинки — середина тела.
const small = {
  seed: [128, 160, `<defs>${dome('g', '#ffb27a', '#e0663a', '#8a2a22')}</defs>
    <path d="M64,48C62,34 66,24 64,14" stroke="#6f9a3c" stroke-width="6" fill="none" stroke-linecap="round"/>${leaf(64, 20, 0.62, -48, '#8fbf4a')}${leaf(64, 20, 0.55, 46, '#6fa23a')}
    <circle cx="64" cy="80" r="44" fill="url(#g)" stroke="#571a1c" stroke-width="4"/><path d="M34,66Q44,46 62,44" stroke="#ffe0bc" stroke-width="6" stroke-linecap="round" fill="none" opacity=".7"/>`],
  bloom: [128, 160, `<defs>${dome('g', '#d9e58a', '#7fa63e', '#3c5a22')}</defs>
    ${leaf(64, 50, 0.95, -58, '#8fbf4a')}${leaf(64, 50, 0.95, 58, '#6fa23a')}${leaf(64, 46, 0.8, 0, '#a9d45e')}
    <circle cx="64" cy="80" r="44" fill="url(#g)" stroke="#2c401a" stroke-width="4"/><path d="M34,66Q44,46 62,44" stroke="#f6ffd0" stroke-width="6" stroke-linecap="round" fill="none" opacity=".7"/>`],
  fluff: [160, 160, `<defs>${dome('g', '#fff', '#f6e3bd', '#c79a68')}</defs>${Array.from({ length: 26 }, (_, i) => {
    const a = i * Math.PI * 2 / 26, l = 66 + (i % 3) * 6, x = 80 + Math.cos(a) * l, y = 80 + Math.sin(a) * l
    return `<path d="M80,80L${f(x)},${f(y)}" stroke="#fff6e0" stroke-width="2.4" opacity=".85"/><circle cx="${f(x)}" cy="${f(y)}" r="4.5" fill="#fff"/>`
  }).join('')}<circle cx="80" cy="80" r="40" fill="url(#g)" stroke="#a87a4e" stroke-width="3"/>`],
  mote: [32, 32, '<circle cx="16" cy="16" r="13" fill="#ffe9b0" opacity=".25"/><circle cx="16" cy="16" r="5" fill="#fff6da"/>'],
  petal: [48, 48, '<path d="M8,38C6,18 20,6 40,8C42,26 28,42 8,38Z" fill="#f2a56a"/><path d="M10,36L34,14" stroke="#b8603a" stroke-width="2"/>'],
}

const plank = (w, h, seed) => {
  const r = dice(seed)
  return `<rect x="1.5" y="1.5" width="${w - 3}" height="${h - 3}" rx="${Math.min(8, h / 3)}" fill="#a8703c" stroke="#3e2016" stroke-width="3"/>${Array.from({ length: Math.max(2, Math.round(h / 7)) }, (_, i) => `<path d="M8,${f(5 + i * 7)}q${w / 4},${f(r() * 5 - 2.5)} ${w / 2},0t${w / 2 - 16},0" stroke="${i % 2 ? '#e0a868' : '#6e4222'}" stroke-width="1.8" fill="none" opacity=".7"/>`).join('')}${[18, w - 18].map((x) => `<circle cx="${x}" cy="${h / 2}" r="${Math.min(4, h / 4)}" fill="#3e2016"/>`).join('')}`
}
small.slab = [246, 42, plank(246, 42, 5)]
small.plank = [270, 26, plank(270, 26, 9)]
small.log = [156, 156, `<circle cx="78" cy="78" r="70" fill="#8a5a34" stroke="#3a2016" stroke-width="7"/>${[56, 43, 31, 19, 8].map((q, i) => `<circle cx="${78 + i * 1.5}" cy="${78 - i}" r="${q}" fill="none" stroke="${i % 2 ? '#c99258' : '#5f3a22'}" stroke-width="3.4"/>`).join('')}<path d="M78,76L128,52M78,78L46,132M78,78L24,60" stroke="#3a2016" stroke-width="4" stroke-linecap="round"/><path d="M30,42Q50,16 84,14" stroke="#9fbf52" stroke-width="10" stroke-linecap="round" fill="none"/>`]
small.sail = [400, 400, (() => {
  const r = dice(11)
  let o = ''
  for (let k = 0; k < 4; k++) {
    let one = '<path d="M0,-14L16,-184L34,-184L34,-40Z" fill="#7d2444" opacity=".9"/>'
    for (let q = 0; q < 5; q++) one += `<path d="M4,${-50 - q * 30}L34,${-56 - q * 30}" stroke="#ffb9a0" stroke-width="2" opacity=".5"/>`
    one += '<rect x="-7" y="-190" width="14" height="190" rx="5" fill="#4a2030" stroke="#1c0b16" stroke-width="2.5"/>'
    for (let t = 24; t < 188; t += 12) one += `<path d="M-7,${-t + 4}L${f(-17 - r() * 5)},${-t - 3}L-7,${-t - 5}Z" fill="#ff7a8a"/>`
    one += '<path d="M-7,-188L0,-198L7,-188Z" fill="#ff7a8a"/>'
    o += `<g transform="translate(200 200) rotate(${k * 90})">${one}</g>`
  }
  return `${o}<circle cx="200" cy="200" r="24" fill="#c58a4b" stroke="#2a1018" stroke-width="5"/><circle cx="200" cy="200" r="8" fill="#2a1018"/>`
})()]

const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] })
const page = await browser.newPage()
async function save(name, box, w, h, inner, type, quality) {
  await page.setViewport({ width: w, height: h })
  await page.setContent(`<body style="margin:0;background:none"><svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${box}" style="display:block">${inner}</svg>`)
  const file = await page.screenshot({ type, quality, omitBackground: type !== 'jpeg' })
  writeFileSync(new URL(`${name}.${type === 'jpeg' ? 'jpg' : type}`, OUT), file)
  console.log(name, Math.round(file.length / 1024), 'КБ')
}
for (const [i, level] of levels.entries()) {
  const look = LOOK[level.id]
  await save(`${level.id}-back`, `${X} ${Y} ${W} ${H}`, Math.round(W * 0.6), Math.round(H * 0.6), back(level, look, 101 + i * 37), 'jpeg', 84)
  await save(`${level.id}-front`, `${X} ${Y} ${W} ${H}`, Math.round(W * 0.8), Math.round(H * 0.8), front(level, look, 101 + i * 37), 'webp', 82)
}
for (const [name, [w, h, inner]] of Object.entries(small)) await save(name, `0 0 ${w} ${h}`, w, h, inner, 'png')
await browser.close()
