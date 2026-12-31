<template>
  <div class="screen">
    <header class="head">
      <button class="btn ghost" @click="$emit('back')">← {{ t.common.menu }}</button>
      <h2>{{ t.settings }}</h2>
    </header>

    <section class="block">
      <h3>{{ t.prefs.sound }}</h3>

      <label class="field">
        <span>{{ t.prefs.volume }} — {{ Math.round(volume * 100) }}%</span>
        <input type="range" min="0" max="1" step="0.05" :value="volume" @input="setVolume(+$event.target.value)" />
      </label>
    </section>

    <section class="block">
      <h3>{{ t.prefs.display }}</h3>

      <label class="field">
        <span>{{ t.prefs.fps }}</span>
        <select :value="fpsCap" @change="setFps(+$event.target.value)">
          <option v-for="f in FPS_OPTIONS" :key="f" :value="f">{{ fpsLabel(f, t.prefs.unlimited) }}</option>
        </select>
      </label>

      <p class="note">{{ t.prefs.fpsNote }}</p>
    </section>

    <section class="block">
      <h3>{{ t.prefs.language }}</h3>

      <label class="field">
        <select :value="settings().language" :aria-label="t.prefs.language" @change="setLanguage($event.target.value)">
          <option v-for="[code, name] in LANGUAGES" :key="code" :value="code">{{ name || t.prefs.auto }}</option>
        </select>
      </label>

      <p class="note">{{ t.prefs.languageNote }}</p>
    </section>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { LANGUAGES, words as t } from '../core/words.js'
import { settings, setSetting, FPS_OPTIONS, fpsLabel } from '../core/settings.js'

defineEmits(['back'])

const fpsCap = ref(settings().fpsCap)
const setFps = (v) => {
  fpsCap.value = v
  setSetting('fpsCap', v)
}

const volume = ref(settings().volume)
const setVolume = (v) => {
  volume.value = v
  setSetting('volume', v)
}

// The words are chosen once, when the page loads.
const setLanguage = (code) => {
  setSetting('language', code)
  window.location.reload()
}
</script>

<style scoped>
.screen {
  position: absolute; inset: 0; overflow-y: auto;
  padding: clamp(20px, 5vw, 56px); background: var(--ink);
}
.head { display: flex; align-items: center; gap: 14px; margin-bottom: 26px; }
.head h2 { font-family: var(--font-display); font-size: 30px; margin: 0; }

.block {
  max-width: 520px; margin-bottom: 18px; padding: 18px 20px;
  border: 1px solid var(--line); border-radius: 14px; background: rgba(16, 26, 32, 0.6);
}
.block h3 {
  margin: 0 0 12px; font-family: var(--font-mono); font-size: 11px;
  letter-spacing: 0.16em; text-transform: uppercase; color: var(--muted);
}

.note { margin: 0 0 12px; font-size: 12.5px; line-height: 1.55; color: var(--muted); }
.note code { font-size: 11.5px; }

.field { display: block; font-size: 12.5px; color: var(--muted); margin-bottom: 12px; }
.field span { display: block; margin-bottom: 6px; }
.field select {
  font: inherit; font-size: 13px; padding: 7px 12px; min-width: 190px;
  background: rgba(11, 16, 20, 0.9); color: var(--text);
  border: 1px solid var(--line); border-radius: 9px;
}
</style>
