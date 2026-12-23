<template>
  <!--
    Главная — уровень, а не список кнопок. Пришедший впервые понимает игру
    руками раньше, чем прочтёт хоть слово, и для этого не нужен ни вход, ни
    выпущенная история.
  -->
  <div class="home">
    <div class="site">
      <header class="top">
        <span class="name">wob</span>
        <AccountBadge v-if="session.status === 'signed-in'" />
        <template v-else>
          <!--
            Наша кнопка, а поверх неё прозрачная настоящая: Google не даёт свою
            оформить, а нажата должна быть именно она. Настоящая шире и обрезана
            по краям нашей.
          -->
          <span v-if="canSignIn" class="enter">
            <span class="face" aria-hidden="true">{{ t.signIn }}</span>
            <span ref="host" class="gbtn" />
          </span>
          <!-- Вход без Google: виден только при включённом VITE_DEV_LOGIN. -->
          <button v-if="devLogin" class="plain" @click="signInAsDeveloper()">Войти как разработчик</button>
        </template>
      </header>

      <div class="say" aria-live="polite">
        <h1>{{ reached ? t.done : t.reach }}</h1>
        <p>{{ reached ? t.doneNext : t.reachHow }}</p>
      </div>

      <div class="scene" role="img" :aria-label="t.scene" @pointerdown.capture="asleep = false">
        <WorldCanvas bare :level="home" :recolor="PAINT" :paused="asleep" @progress="reached = true" />
      </div>
    </div>

    <nav class="dock" :class="{ back: spot }">
      <!--
        Продолжить — главный ответ для того, кто уже играл. Для новичка его нет
        вовсе: пустое «Продолжить» обещало бы то, чего нет.
      -->
      <button v-if="spot" class="go" @click="$emit('resume', spot)">
        {{ t.resume }}<small v-if="spot.chapterTitle || spot.storyTitle">{{ spot.chapterTitle || spot.storyTitle }}</small>
      </button>
      <button :class="spot ? 'side' : 'go'" @click="$emit('go', 'play')">{{ t.play }}</button>
      <button class="side" @click="$emit('go', 'speedrun')">{{ t.speedrun }}</button>
      <button class="side" @click="$emit('go', 'create')">{{ t.create }}</button>

      <p class="rest">
        <!-- Достижения есть только у вошедших: остальным эта кнопка отвечала бы
             «сначала войдите». -->
        <button v-if="session.status === 'signed-in'" class="quiet" @click="$emit('go', 'awards')">{{ t.awards }}</button>
        <button class="quiet" @click="$emit('go', 'settings')">{{ t.settings }}</button>
      </p>
      <p v-if="session.error" class="err">{{ session.error }}</p>
    </nav>
  </div>
</template>

<script setup>
import WorldCanvas from '../components/WorldCanvas.vue'
import AccountBadge from '../components/AccountBadge.vue'
import { computed, onMounted, ref, watch } from 'vue'
import '@fontsource/dela-gothic-one/cyrillic-400.css'
import '@fontsource/dela-gothic-one/latin-400.css'
import '@fontsource-variable/golos-text'
import home from '../levels/home.json'
import { wordsFor } from '../core/words.js'
import { lastSpot } from '../core/recent.js'
import { chapter as getChapter, story as getStory } from '../core/library.js'
import { devLogin, refresh, renderSignInButton, session, signInAsDeveloper } from '../core/session.js'

defineEmits(['go', 'resume'])

const t = wordsFor(globalThis.navigator?.language)

const host = ref(null)

// The front page is a level, and it is played like any other: the first ball to
// make it into the pipe is the win.
const reached = ref(false)

// The tower sways by itself. For someone who asked for less motion it stands
// still until they touch it.
const asleep = ref(!!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

// Entities are painted for a dark sky; here the ground is yellow.
const INK = '#1b1408'
const PAINT = {
  '#7a2f14': INK, '#20140d': INK, '#2f5c78': INK, '#8fe0ff': '#d42a12', '#ffd9a0': 'none', '#c0563a': '#d42a12',
}

onMounted(refresh)

// Absent, not disabled, when there is no account to sign into: with no client
// id configured the game simply has no cloud, and offering a button that
// cannot work is worse than offering nothing.
const canSignIn = computed(
  () => session.status === 'anonymous' || session.status === 'loading' || session.status === 'unknown',
)

/**
 * Узел, в который Google рисует свою кнопку.
 *
 * Раньше здесь была своя кнопка, запускавшая One Tap, а официальная лежала
 * запасным путём. Оба бага пришли отсюда: One Tap глохнет — Google отключает
 * его на часы после нескольких закрытий, браузеры блокируют сами, — и клик
 * молча ничего не делал. А когда запасной путь срабатывал, он подставлял вторую
 * кнопку «Sign in with Google» внутрь карточки, уже так озаглавленной: две
 * кнопки с одной надписью, нажимается вторая.
 *
 * Своя кнопка не давала ничего, чего нет у этой: у официальной та же «G» и та
 * же надпись — то самое, чего не хватало исходной кнопке «Sign in». Зато стоила
 * целого состояния отказа.
 *
 * Дорисовывать надо в узел, которого в дереве ещё не было: карточка появляется
 * только когда мы уже знаем, что человек не вошёл.
 */
watch([canSignIn, host], async ([can, el]) => {
  if (!can || !el || el.childElementCount) return

  try {
    await renderSignInButton(el)
  } catch (e) {
    session.error = e.message
  }
}, { immediate: true })

// The library knows the current names, the bookmark remembers yesterday's. The
// story itself is fetched on the press: whether it is still there is the
// server's to say, and App.vue drops the bookmark when it is not.
const spot = computed(() => {
  const saved = lastSpot()
  if (!saved) return null

  const story = getStory(saved.storyId)
  const chapter = saved.chapterId ? getChapter(saved.chapterId) : null

  return {
    storyId: saved.storyId,
    storyTitle: story?.title || saved.storyTitle || '',
    chapterId: saved.chapterId || null,
    chapterTitle: chapter?.title || saved.chapterTitle || '',
  }
})
</script>

<style scoped>
/*
  Две краски и одна сигнальная: жёлтое поле, чернила, красное — то, что можно
  взять, и то, что тянет. Смелость вся в поле и заголовке, остальное молчит.
*/
.home {
  --yellow: #ffc629;
  --black: #1b1408;
  --dock-line: #8a7a52;

  position: absolute; inset: 0; display: flex; flex-direction: column;
  background: var(--yellow); color: var(--black);
  font-family: 'Golos Text Variable', system-ui, sans-serif;
}
.site { position: relative; flex: 1; min-height: 0; overflow: hidden; }

.top {
  position: absolute; z-index: 3; left: 20px; top: 12px;
  display: flex; align-items: center; gap: 14px; min-height: 44px;
}
.name { font-family: 'Dela Gothic One', sans-serif; font-size: 22px; }
.enter { position: relative; display: inline-block; height: 44px; overflow: hidden; border-radius: 8px; }
.face, .plain {
  display: flex; align-items: center; height: 44px; padding: 0 14px;
  border: 2px solid var(--black); border-radius: 8px;
  background: transparent; color: var(--black); font: inherit; font-size: 15px; font-weight: 600;
}
.enter:hover .face, .plain:hover { background: var(--black); color: var(--yellow); }
.enter:focus-within { outline: 3px solid var(--black); outline-offset: 2px; }
.plain { cursor: pointer; }
.gbtn { position: absolute; inset: 0 auto 0 0; width: 220px; opacity: 0.011; }

/* Значок аккаунта нарисован для тёмных экранов. */
.top :deep(.badge) { min-height: 44px; padding: 0 14px 0 8px; font-size: 15px; background: var(--black); border-color: var(--black); color: #fff; }

.top :deep(.menu) { left: 0; right: auto; }

.say { position: absolute; z-index: 2; left: 20px; top: 70px; pointer-events: none; }
.say h1 {
  margin: 0; font: 400 clamp(38px, 11.2vw, 44px)/1.04 'Dela Gothic One', sans-serif; white-space: pre-line;
}
.say p { margin: 10px 0 0; width: 212px; font-size: 16px; line-height: 1.38; font-weight: 500; }

/*
  Сцена стоит на верхнем краю чёрной полосы: полоска земли уходит под него. Верх
  обрезается, и это задумано — труба приходит из-за края экрана.
*/
.scene {
  position: absolute; right: 0; bottom: 0; width: min(100%, 560px);
  aspect-ratio: 780 / 1280; transform: translateY(calc(3.125% + 2px));
}

.dock {
  flex: none; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px;
  padding: 16px 20px max(10px, env(safe-area-inset-bottom)); background: var(--black); color: #fff;
}
.dock button { font: inherit; cursor: pointer; }
.go {
  grid-column: 1 / -1; min-height: 54px; padding: 6px 16px; border: 0; border-radius: 8px;
  background: var(--yellow); color: var(--black); font-size: 18px !important; font-weight: 650 !important;
}
.go:hover { background: #ffd763; }
.go small { display: block; font-size: 13px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.side {
  min-height: 46px; padding: 0 12px; border: 2px solid var(--dock-line); border-radius: 8px;
  background: transparent; color: #fff; font-size: 16px !important; font-weight: 600 !important;
}
.side:hover { border-color: var(--yellow); }
.rest { grid-column: 1 / -1; margin: 0; display: flex; gap: 22px; }
.quiet { min-height: 40px; padding: 0; border: 0; background: none; color: #ffdf85; font-size: 15px !important; }
.quiet:hover { text-decoration: underline; }
.dock button:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }
.err { grid-column: 1 / -1; margin: 0; font-size: 14px; color: #ffb4a3; }

/* С «Продолжить» кнопок сбоку три: последняя занимает ряд, а не висит одна. */
.go + .side + .side + .side { grid-column: 1 / -1; }

/* Вернувшемуся кнопок на одну больше. Третий ряд отнимал бы высоту у башни, и
   она упиралась в подпись, поэтому на стоящем телефоне боковые идут в один. */
@media (max-width: 699px) and (orientation: portrait) {
  .dock.back { grid-template-columns: repeat(3, 1fr); }
  .dock.back .side { grid-column: auto !important; padding: 4px; font-size: 15px !important; line-height: 1.15; }
}

@media (min-width: 700px) and (min-height: 521px) {
  .say h1 { font-size: 76px; }
  .say p { width: 330px; margin-top: 16px; font-size: 19px; }
}

/* Низкий экран: телефон лёжа. Сверху вниз не помещается, ставим рядом. */
@media (max-height: 520px) and (orientation: landscape) {
  .home { display: grid; grid-template-columns: minmax(280px, 40%) 1fr; }
  .site { order: 2; }
  .dock { align-content: center; overflow-y: auto; }
  .say h1 { font-size: 30px; }
  .say p { width: 200px; font-size: 14px; }
  .scene { width: min(100%, 400px); }
}

@media (min-width: 900px) and (min-height: 521px) {
  .top { left: 6vw; top: 24px; }
  .name { font-size: 28px; }
  .say { left: 6vw; top: 104px; }
  .say h1 { font-size: clamp(56px, 7vw, 104px); }
  .say p { width: 380px; margin-top: 18px; font-size: 20px; }
  .scene { right: 6vw; }
  .dock { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 20px 6vw; }
  .go { min-width: 220px; }
  .side { min-height: 54px; padding: 0 22px; }
  .rest { margin-left: auto; }
}
</style>
