// Отправка собранного в работающий wob.
//
// Тут нет ничего умного, но есть три вещи, о которые я споткнулся, и каждая
// стоила больше времени, чем весь остальной файл.
//
// 1. АДРЕС. Кука сессии привязана к SESSION_DOMAIN, а он по умолчанию
//    localhost. Обращение на 127.0.0.1 — с точки зрения куки другой сайт:
//    вход проходит, а следующий запрос отвечает 419, и по коду не догадаешься.
//    Поэтому localhost здесь не совет, а подстановка по умолчанию.
//
// 2. CSRF. Токен берётся из куки XSRF-TOKEN и уезжает заголовком, причём
//    получать его надо ПОСЛЕ входа: вход заводит новую сессию, и токен, взятый
//    до, уже не её.
//
// 3. ПОСЛЕДОВАТЕЛЬНО. `artisan serve` — один процесс, и распараллеливание
//    заливки его не ускоряет, а роняет. Восемьсот картинок по полсотни
//    миллисекунд — это минута, и минуту можно подождать.

const jar = new Map()

const cookieHeader = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ')

function keep(res) {
  for (const line of res.headers.getSetCookie?.() || []) {
    const [pair] = line.split(';')
    const i = pair.indexOf('=')
    if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim())
  }
}

async function call(base, path, init = {}) {
  const res = await fetch(base + path, {
    ...init,
    headers: {
      ...(init.headers || {}),
      Cookie: cookieHeader(),
      // Токен уезжает раскодированным: в куке он в процентной записи.
      ...(jar.has('XSRF-TOKEN') ? { 'X-XSRF-TOKEN': decodeURIComponent(jar.get('XSRF-TOKEN')) } : {}),
    },
  })
  keep(res)
  return res
}

async function readError(res) {
  const text = await res.text()
  try {
    const j = JSON.parse(text)
    return j.error?.message || j.message || text.slice(0, 200)
  } catch {
    return `${res.status} ${res.statusText}`
  }
}

export async function signIn(base, email) {
  const res = await call(base, '/api/auth/dev', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  })
  if (!res.ok) {
    throw new Error(
      `вход не удался (${res.status}). Нужны APP_ENV=local и WOB_DEV_LOGIN=true; ` +
      `для чужого сервера пользуйтесь --cookie. ${await readError(res)}`,
    )
  }
  // Только теперь — сессия своя, и токен будет от неё.
  await call(base, '/sanctum/csrf-cookie')
  return (await res.json()).user
}

export function useCookie(raw) {
  for (const part of raw.split(';')) {
    const i = part.indexOf('=')
    if (i > 0) jar.set(part.slice(0, i).trim(), part.slice(i + 1).trim())
  }
}

// Заливает файлы и возвращает соответствие «относительный путь → адрес».
// Один и тот же файл встречается в разных уровнях — заливаем его один раз.
export async function uploadMedia(base, root, files, onProgress) {
  const fs = await import('node:fs')
  const path = await import('node:path')
  const map = new Map()
  const failed = []
  let done = 0

  for (const rel of files) {
    const full = path.join(root, rel)
    try {
      const buf = fs.readFileSync(full)
      const form = new FormData()
      form.append('file', new Blob([buf], { type: 'image/png' }), path.basename(rel))
      form.append('kind', 'image')
      const res = await call(base, '/api/media', { method: 'POST', body: form })
      if (!res.ok) { failed.push(`${rel}: ${await readError(res)}`); continue }
      map.set(rel, (await res.json()).url)
    } catch (e) {
      failed.push(`${rel}: ${e.message}`)
    }
    onProgress?.(++done, files.length)
  }
  return { map, failed }
}

export async function sendBundle(base, bundle) {
  const res = await call(base, '/api/library/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bundle),
  })
  if (!res.ok) throw new Error(`импорт отклонён (${res.status}): ${await readError(res)}`)
  return res.json()
}
