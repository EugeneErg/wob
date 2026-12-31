<template>
  <div class="screen">
    <header class="bar">
      <button class="btn small" @click="$emit('back')">← {{ t.common.stories }}</button>
      <h1>{{ story?.title || t.common.story }}</h1>
      <span class="spacer" />
      <span class="counter">{{ open.size }} / {{ chapters.length }}</span>
    </header>

    <div class="sky">
      <svg class="board" :viewBox="box" preserveAspectRatio="xMidYMid meet">
        <!--
          Задник: картинка позади глав. Нажатий не ловит и в счёт глав не идёт —
          это фон, а не кнопка.
        -->
        <image
          v-if="back"
          :href="back.src"
          :x="back.x" :y="back.y" :width="back.w" :height="back.h"
          class="back"
        />
        <!--
          Главы. Картинка рисуется целиком и НЕ ловит нажатие; ловит невидимая
          фигура по её контуру, лежащая рядом.

          Иначе картинки дерутся: браузер ловит нажатие всем прямоугольником и
          прозрачность не учитывает — замерено. Лежащие внахлёст главы отбирали
          бы нажатия друг у друга прозрачными углами.
        -->
        <g
          v-for="spot in spots" :key="spot.id"
          class="spot"
          :class="{ shut: !spot.open, lit: hot === spot.id }"
        >
          <g :transform="grow(spot)">
            <image
              v-if="spot.icon"
              :href="spot.icon"
              :x="spot.x" :y="spot.y" :width="spot.w" :height="spot.h"
            />
            <!--
              Глава без картинки — карточка с названием. Картинка у главы
              необязательна, а войти в неё надо всё равно: раньше такие главы
              здесь пропускались, и историю без картинок нельзя было начать.
            -->
            <template v-else>
              <rect
                class="plain" :rx="spot.h * 0.08"
                :x="spot.x" :y="spot.y" :width="spot.w" :height="spot.h"
              />
              <text
                v-if="spot.open" class="label" :font-size="spot.label"
                :x="spot.x + spot.w / 2" :y="spot.y + spot.h / 2"
              >{{ spot.title }}</text>
            </template>
            <!--
              Область нажатия. Пока контур не посчитан — прямоугольник: история
              открывается сразу, а не ждёт, пока обведутся все картинки.
            -->
            <path
              v-if="spot.hit"
              :d="spot.hit" :transform="spot.fit"
              class="grab" :aria-label="spot.title"
              @pointerenter="hot = spot.id" @pointerleave="hot = null"
              @click="enter(spot)"
            />
            <rect
              v-else
              :x="spot.x" :y="spot.y" :width="spot.w" :height="spot.h"
              class="grab"
              @pointerenter="hot = spot.id" @pointerleave="hot = null"
              @click="enter(spot)"
            />
          </g>
        </g>
      </svg>

      <p v-if="named" class="name">{{ named }}</p>
      <p v-if="!spots.length" class="empty">
        {{ t.storyMap.empty }}
      </p>
    </div>
  </div>
</template>

<script setup>
/*
  История глазами игрока: её главы.

  ЗДЕСЬ НЕТ НИКАКОЙ ПЛАНЕТЫ

  Планета — это история с такой обложкой, остров — глава с такой картинкой.
  Признака «эта история планета» не существует, потому что различать нечего: в
  другой истории главы будут кнопками, в третьей дверями, и делают они одно и
  то же. Экран один на все случаи, а как он выглядит — решают картинки автора.

  Сам я сперва завёл поле «планета» и развилку «если планета, показываем этот
  экран, иначе входим сразу в главу». Развилка делила то, что не делится, и
  заодно прятала выбор главы от историй без картинки — хотя главы у них есть и
  выбирать их тоже надо.

  КАРТИНКА ГЛАВЫ И ЕЁ ВНУТРЕННОСТЬ — РАЗНЫЕ ВЕЩИ

  Тут у главы нет ни точек, ни их расположения: она кнопка, и известны про неё
  картинка и место. Точки живут внутри главы и сюда не заглядывают.
*/

import { words as t } from '../core/words.js'
import { computed, ref, watch } from 'vue'
import { story as getStory, chaptersOf, isDone } from '../core/library.js'
import { openChapters, doneByChapter } from '../core/chain.js'
import { outlineOf } from '../core/outline.js'
import { backdropOf, boardBox, labelSize, placeOf } from '../core/board.js'

const props = defineProps({
  storyId: { type: String, default: '' },
  // Попытка, если она идёт: внутри неё считается её собственный прогресс, вне —
  // общий из сохранения. Правило то же, что и при входе в главу.
  run: { type: Object, default: null },
})

const emit = defineEmits(['back', 'open'])

// Насколько картинка подрастает под курсором. Середина при этом стоит на
// месте — иначе глава уползала бы из-под руки, которая на неё показывает.
const GROW = 1.12

const hot = ref(null)
const hits = ref(new Map())

const story = computed(() => getStory(props.storyId))
const chapters = computed(() => chaptersOf(props.storyId) || [])

/*
  Картинка позади глав.

  Берётся целиком, вместе с местом, и рисуется в тех же единицах доски, что и
  главы: в оригинале острова лежат по ободу планеты, и промах на десяток единиц
  виден сразу — остров висит в пустоте. Растянуть задник по экрану было бы
  проще и неверно ровно этим.
*/
const back = computed(() => backdropOf(story.value))

const done = computed(() => props.run
  ? doneByChapter(props.run)
  : new Map(chapters.value.map((c) => [
    c.id,
    new Set((c.nodes || []).filter((n) => isDone(n.levelId)).map((n) => n.id)),
  ])))

const open = computed(() => new Set(
  story.value ? openChapters(story.value, chapters.value, done.value) : [],
))

const spots = computed(() => chapters.value
  .map((c, i) => {
    const hit = hits.value.get(c.icon)
    const at = placeOf(c, i)

    return {
      id: c.id,
      title: c.title,
      icon: c.icon,
      ...at,
      label: labelSize(c.title, at),
      open: open.value.has(c.id),
      hit: hit?.d || '',
      // Контур считается в пикселях своей картинки, а глава лежит в единицах
      // доски. Поэтому фигура переносится в её угол и сжимается до него.
      fit: hit
        ? `translate(${at.x} ${at.y}) scale(${at.w / hit.w} ${at.h / hit.h})`
        : '',
    }
  }))

// Подпись под тем, на что показывают. Только у открытых: у закрытой главы
// название — это уже рассказ о том, что впереди, а его игрок ещё не заслужил.
const named = computed(() => {
  const spot = spots.value.find((s) => s.id === hot.value)
  return spot && spot.open ? spot.title : ''
})

/*
  Границы доски. Считаются по тому, что на ней есть, а не берутся постоянной:
  доска бескрайняя, и у разных историй главы стоят по-разному.

  Задник считается наравне с главами. Он шире их — заголовок вокруг планеты
  выходит за острова, — и доска, посчитанная по одним главам, обрезала бы его
  ровно по краю крайнего острова.
*/
const box = computed(() => boardBox(back.value ? [...spots.value, back.value] : spots.value))

/** Рост под курсором вокруг середины картинки, а не вокруг её угла. */
function grow(spot) {
  if (hot.value !== spot.id || !spot.open) return ''

  const cx = spot.x + spot.w / 2
  const cy = spot.y + spot.h / 2

  return `translate(${cx} ${cy}) scale(${GROW}) translate(${-cx} ${-cy})`
}

function enter(spot) {
  // Закрытая глава молчит. Не потому, что нажатие «не сработало», а потому что
  // чёрная картинка и есть ответ: туда ещё нет дороги.
  if (spot.open) emit('open', spot.id)
}

/*
  Контуры считаются при открытии истории и нигде не хранятся.

  Выведенное, положенное в базу, немедленно расходится с источником: заменили
  картинку — контур остался от прежней, и ничто об этом не скажет. А стоит это
  единицы миллисекунд на картинку: замерено на шести значках оригинала.
*/
watch(spots, async (list) => {
  for (const spot of list) {
    if (!spot.icon || hits.value.has(spot.icon)) continue

    const found = await outlineOf(spot.icon)
    if (found) hits.value = new Map(hits.value).set(spot.icon, found)
  }
}, { immediate: true })
</script>

<style scoped>
/*
  Раскладка экрана. Повторена здесь, а не взята из соседнего экрана, потому что
  стили там scoped — у себя она нужна своя.

  `position: absolute; inset: 0` держит экран ровно в окне, а не в высоту
  содержимого. Без этого доска растягивалась по своему viewBox, и часть глав
  уезжала ниже окна: на экране 860 точек середина дальней главы оказывалась на
  1215 — выбрать её было нельзя, и о том, что она есть, игрок не узнавал.

  `min-height: 0` у неба обязателен рядом с `flex: 1`: без него потомок flex не
  даёт себя сжать ниже своего содержимого, и вся забота о высоте отменяется.
*/
.screen {
  position: absolute; inset: 0;
  display: flex; flex-direction: column;
  overflow: hidden;
}

.bar {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 18px clamp(16px, 4vw, 44px) 12px;
}

.bar h1 { flex: 1; margin: 0; font-family: var(--font-display); font-size: 26px; }

.spacer { flex: 1; }

.sky {
  position: relative;
  flex: 1;
  min-height: 0;
  background: radial-gradient(circle at 50% 45%, #16222c, #070b0e 70%);
}

.board { width: 100%; height: 100%; display: block; }

/* Картинка главы не ловит ничего — ловит фигура рядом с ней. */
.spot image, .back { pointer-events: none; }

.spot { transition: opacity 120ms ease; }

/*
  Закрытая глава — чёрный силуэт. Одной цветной картинкой и фильтром, а не
  тремя файлами, как в оригинале: у того движка фильтров не было, у нас есть, и
  автору проще нести одну картинку вместо трёх.

  Яркость в ноль оставляет прозрачность нетронутой, поэтому чернеет ровно
  силуэт, а не прямоугольник вокруг него.
*/
.spot.shut image { filter: brightness(0); }

/* Глава без картинки. Закрытая — та же чёрная фигура, что и у картинки. */
.plain { fill: #1b2a34; stroke: #4c93c4; stroke-width: 1.5; vector-effect: non-scaling-stroke; }
.spot.shut .plain { fill: #000; stroke: #1c2730; }
.label {
  fill: #eaf2f6; font-family: var(--font-display); font-weight: 600;
  text-anchor: middle; dominant-baseline: central; pointer-events: none;
}

.spot > g { transition: transform 120ms ease; }

/*
  Область нажатия. Невидима, но ловит: `fill` без краски всё равно считается
  областью попадания — проверено.
*/
.grab { fill: none; pointer-events: fill; cursor: pointer; }
.spot.shut .grab { cursor: default; }

.name {
  position: absolute; left: 0; right: 0; bottom: 18px;
  margin: 0; text-align: center; font-size: 18px;
  color: #eaf2f6; text-shadow: 0 2px 10px #000;
  pointer-events: none;
}

.empty {
  position: absolute; left: 0; right: 0; top: 45%;
  margin: 0; text-align: center; color: var(--dim);
}

.counter { color: var(--dim); font-variant-numeric: tabular-nums; }
</style>
