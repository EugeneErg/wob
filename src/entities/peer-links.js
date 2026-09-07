// Заранее объявленные связи между сущностями одного типа.
//
// Приём придуман не здесь: системный шар живёт так с самого начала. У сущности
// есть список id соседей своего типа, связь в мире создаёт тот из пары, чей id
// меньше (иначе получится две), а при удалении соседа остальные вычёркивают его
// сами. Игровому шару нужно ровно то же самое, и повторять двадцать строк во
// второй раз — верный способ развести две копии одного правила.
//
// Здесь только работа со списком и с миром. Что за связь получится — решает
// сущность: у системного шара она жёсткая, у игрового её описывают его
// собственные поля.

// --- редактор ---------------------------------------------------------------

export const linkedWith = (a, b) => (a.data.links || []).includes(b.id)

// Групповая операция: если все выделенные уже связаны попарно — разорвать всё
// между ними, иначе достроить недостающее. Одна кнопка вместо двух, потому что
// намерение однозначно читается из того, что выделено.
export function toggleLinks(list) {
  let all = true
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) if (!linkedWith(list[i], list[j])) all = false
  }
  for (const e of list) e.data.links ||= []
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j]
      if (all) {
        a.data.links = a.data.links.filter((id) => id !== b.id)
        b.data.links = b.data.links.filter((id) => id !== a.id)
      } else if (!linkedWith(a, b)) {
        a.data.links.push(b.id)
        b.data.links.push(a.id)
      }
    }
  }
}

// Мир зовёт это у остальных того же типа, когда сущность удаляют.
export function forgetLink(data, id) {
  if (data.links?.includes(id)) data.links = data.links.filter((x) => x !== id)
}

// --- мир --------------------------------------------------------------------

const NONE = Object.freeze([])

// Приводит связи в мире в соответствие со списком. Держит свой указатель на
// каждую созданную связь, чтобы убрать именно её, а не угадывать по концам.
//
// `once` решает, чем список является. У системного шара это ПОСТОЯННОЕ ПРАВИЛО:
// он опора, его связи держатся, пока автор их не убрал, и порванную надо
// восстановить. У игрового шара тот же список — НАЧАЛЬНОЕ УСЛОВИЕ: уровень
// начинается с готовой конструкции, а дальше она живёт сама. Связи в ней рвутся
// от натяжения, шары из неё вынимают — и восстанавливать порванное значило бы
// отменять игру. Поэтому once помнит уже построенное и второй раз не строит.
//
// Возвращает созданные за этот вызов связи: сущность обычно хочет добавить их
// к тем, что рисует.
export function syncLinks(store, ctx, data, self, opts, once = false) {
  const want = data.links || []
  if (!want.length && !store.size) return NONE
  const made = []
  for (const id of want) {
    if (ctx.id > id) continue          // связь строит тот, у кого id меньше
    const cur = store.get(id)
    if (cur !== undefined) {
      if (cur && !cur.removed) continue
      if (once) { store.set(id, null); continue }   // была и ушла — так тому и быть
    }
    const peer = ctx.peer(id)
    if (!peer?.rt?.p) continue         // сосед ещё не появился — попробуем в следующий кадр
    const l = ctx.addLink(self, peer.rt.p, opts)
    store.set(id, l)
    made.push(l)
  }
  for (const [id, l] of store) {
    if (!want.includes(id)) { if (l) ctx.removeLink(l); store.delete(id) }
  }
  return made
}
