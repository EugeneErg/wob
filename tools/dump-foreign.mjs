// Слепок чужого формата, каким его читает нынешний конвертер.
//
// Нужен для сверки с переносом на PHP. Формат нигде не описан так, чтобы на
// описание можно было опереться целиком, и «выглядит похоже» уже трижды
// оказывалось неверным. Единственная честная проверка переноса — что обе
// стороны читают один и тот же файл в одну и ту же структуру.
//
// Запуск:  node tools/dump-foreign.mjs <папка ресурсов> > snapshot.json

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { readAnim } from './wog-anim.mjs'

const KEY = Buffer.from('0D0607070C01080506090904060D030F03060E010E02070B', 'hex')
const IV = Buffer.alloc(16)

function decrypt(buf) {
  const d = crypto.createDecipheriv('aes-192-cbc', KEY, IV)
  d.setAutoPadding(false)
  const out = Buffer.concat([d.update(buf), d.final()])
  const cut = out.indexOf(0xfd, Math.max(0, out.length - 16))
  return (cut === -1 ? out : out.subarray(0, cut)).toString('utf8')
}

const UNESC = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" }
const unesc = (s) => s.replace(/&(amp|lt|gt|quot|apos);/g, (m) => UNESC[m])

function attrsOf(text) {
  const out = {}
  const re = /([\w.:-]+)\s*=\s*"([^"]*)"/g
  let m
  while ((m = re.exec(text))) out[m[1]] = unesc(m[2])
  return out
}

function parseXml(src) {
  const clean = src.replace(/<\?[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '')
  const re = /<(\/?)([\w.:-]+)((?:\s+[\w.:-]+\s*=\s*"[^"]*")*)\s*(\/?)>/g
  const root = { tag: '#root', attrs: {}, children: [] }
  const stack = [root]
  let m
  while ((m = re.exec(clean))) {
    const [, close, tag, attrText, self] = m
    if (close) { if (stack.length > 1) stack.pop(); continue }
    const node = { tag, attrs: attrsOf(attrText), children: [] }
    stack[stack.length - 1].children.push(node)
    if (!self) stack.push(node)
  }
  return root.children[0] || root
}

const root = process.argv[2]
if (!root) { console.error('нужна папка ресурсов'); process.exit(1) }

// Берём по одному образцу каждого рода файлов, а не всё подряд: слепок читают
// глазами, когда сверка разошлась, и мегабайт для этого бесполезен.
const pick = (rel) => path.join(root, rel)
const out = {}

out.level = parseXml(decrypt(fs.readFileSync(pick('levels/HelloWorld/HelloWorld.level.bin'))))
out.scene = parseXml(decrypt(fs.readFileSync(pick('levels/HelloWorld/HelloWorld.scene.bin'))))
out.balls = parseXml(decrypt(fs.readFileSync(pick('balls/common/balls.xml.bin'))))
out.resources = parseXml(decrypt(fs.readFileSync(pick('properties/resources.xml.bin'))))
out.anim = readAnim(pick('anim/rot_1rps.anim.binltl'))

// Вспомогательные таблицы. Их сверять важнее, чем деревья: дерево расходится
// заметно, а таблица — одним ключом из тысячи, и заметить это можно только
// сравнением.
const sorted = (m) => Object.fromEntries([...m].sort((a, b) => (a[0] < b[0] ? -1 : 1)))

const images = new Map(), sounds = new Map()
{
  const files = []
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (e.name.endsWith('.resrc.bin') || e.name === 'resources.xml.bin') files.push(p)
    }
  }
  walk(root)
  files.sort()
  for (const f of files) {
    const doc = parseXml(decrypt(fs.readFileSync(f)))
    for (const group of (doc.children || []).filter((c) => c.tag === 'Resources')) {
      let prefixPath = '', prefixId = ''
      for (const c of group.children) {
        if (c.tag === 'SetDefaults') {
          prefixPath = c.attrs.path === './' ? '' : (c.attrs.path || '')
          prefixId = c.attrs.idprefix || ''
        } else if (c.tag === 'Image' || c.tag === 'Sound') {
          if (!c.attrs.path || !c.attrs.id) continue
          const rel = (c.attrs.path.startsWith('res/') ? c.attrs.path : prefixPath + c.attrs.path)
            .replace(/^res\//, '')
          ;(c.tag === 'Image' ? images : sounds).set(prefixId + c.attrs.id, rel)
        }
      }
    }
  }
}
out.images = sorted(images)
out.sounds = sorted(sounds)

{
  const mats = new Map()
  const doc = parseXml(decrypt(fs.readFileSync(pick('properties/materials.xml.bin'))))
  for (const m of (doc.children || []).filter((c) => c.tag === 'material')) {
    mats.set(m.attrs.id, {
      smoothness: +(1 / (1 + (+m.attrs.friction || 0) / 2)).toFixed(3),
      restitution: +(+m.attrs.bounce || 0).toFixed(3),
      stickiness: +m.attrs.stickiness || 0,
    })
  }
  out.materials = sorted(mats)
}

{
  const src = fs.readFileSync(pick('properties/Text.xml'), 'utf8')
  const map = new Map()
  const re = /<string\s+id="([^"]+)"([\s\S]*?)\/>/g
  let m
  while ((m = re.exec(src))) {
    const t = /\stext="([^"]*)"/.exec(m[2])
    if (t) map.set(m[1], unesc(t[1]).split('|').join('\n'))
  }
  out.strings = sorted(map)
}

process.stdout.write(JSON.stringify(out))
