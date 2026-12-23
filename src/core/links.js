// Уровень по ссылке.
//
// Ссылка открывает один уровень выпуска кому угодно, без входа. Код в адресе и
// есть разрешение: выдаёт его сервер, и собрать адрес самому нельзя.
//
// Код лежит за решёткой, а не в пути: игра — статика, и сервер, который её
// отдаёт, про такие адреса не знает и ничего для них делать не обязан.

import { api } from './api.js'
import { resolveLevel } from './assets.js'
import { noteRelease, release } from './releases.js'

const SHAPE = /^#\/l\/([a-z0-9]{1,16})$/

/** Код из адреса, или null, если адрес не про ссылку. */
export const codeFrom = (hash) => SHAPE.exec(hash || '')?.[1] ?? null

export const addressOf = (code, at = window.location) => `${at.origin}${at.pathname}#/l/${code}`

/** Спросить у сервера ссылку на уровень выпуска. Она одна на всех, кто делится. */
export async function linkTo(releaseId, levelId) {
  const { code } = await api.post(`/api/releases/${releaseId}/levels/${levelId}/link`)

  return addressOf(code)
}

/**
 * Забрать уровень по коду.
 *
 * В библиотеку он не кладётся, и это намеренно: по ссылке может прийти и сам
 * автор, а в библиотеке под тем же именем лежит его черновик — выпущенная версия
 * затёрла бы несохранённую работу. Поэтому ассеты разворачиваются прямо здесь.
 */
export async function openLink(code) {
  const got = await api.get(`/api/links/${code}`)

  if (!got?.level?.id || !Array.isArray(got.level.entities)) throw new Error('уровень приехал без содержимого')

  const { level } = resolveLevel(got.level, got.assets || [])

  // Выпуск нужен, чтобы сверять записи. Если он уже загружен целиком, обрубок из
  // одного уровня его не заменяет.
  if (!release(got.releaseId)) {
    noteRelease({
      id: got.story.id, title: got.story.title, releaseId: got.releaseId, version: got.version, levels: [level],
    }, { partial: true })
  }

  return { code, level, releaseId: got.releaseId, story: got.story }
}
