<!--
  Полка медиа: выбрать уже залитое или залить новое.

  Раньше выбора не было вовсе — только загрузка. Пока файлов было по одному на
  обложку, это не мешало. Перестало, когда у шара появились части: одна и та же
  связка стоит у полусотни шаров, и заливать её полсотни раз — не неудобство, а
  преграда. Плюс звук, которого у шара два десятка на события.

  Полка не заменяет загрузку, а становится перед ней: сначала посмотри, нет ли
  уже такого, и только потом неси новое. Порядок именно такой, потому что
  обратный приводит к десяти копиям одного файла под разными именами.
-->
<template>
  <div class="backdrop" @click.self="$emit('close')">
    <div class="sheet">
      <header>
        <h3>{{ title }}</h3>
        <button class="btn ghost small" @click="$emit('close')">Close</button>
      </header>

      <p v-if="error" class="err">{{ error }}</p>
      <p v-else-if="loading" class="sub">Looking at what you have already…</p>
      <p v-else-if="!shown.length" class="sub">
        Nothing here yet. Whatever you upload shows up on this shelf, so the next ball can reuse it.
      </p>

      <div v-else class="grid">
        <button
          v-for="m in shown" :key="m.id"
          class="item" :class="{ on: m.url === current }"
          :title="m.name || m.id"
          @click="$emit('pick', m.url)"
        >
          <img v-if="m.kind === 'image'" :src="m.url" alt="" />
          <span v-else class="glyph">{{ m.kind === 'sound' ? '♪' : '▶' }}</span>
          <span class="name">{{ m.name || m.id }}</span>
        </button>
      </div>

      <footer>
        <button class="btn wide" :disabled="busy" @click="upload">
          {{ busy ? 'Uploading…' : 'Upload a new file' }}
        </button>
      </footer>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { listMedia, pickMedia } from '../core/media.js'

const props = defineProps({
  kind: { type: String, default: 'image' },
  current: { type: String, default: '' },
})
const emit = defineEmits(['pick', 'close'])

const all = ref([])
const loading = ref(true)
const busy = ref(false)
const error = ref('')

const title = computed(() => ({
  image: 'Pictures you have uploaded',
  sound: 'Sounds you have uploaded',
  video: 'Videos you have uploaded',
}[props.kind] || 'Your files'))

// Показываем только подходящее по виду: звук в поле картинки выбрать нельзя, и
// показывать его там значит предлагать ошибку.
const shown = computed(() => all.value.filter((m) => m.kind === props.kind))

onMounted(async () => {
  try {
    all.value = await listMedia()
  } catch (e) {
    error.value = e?.message || 'Could not read your files'
  } finally {
    loading.value = false
  }
})

async function upload() {
  busy.value = true
  error.value = ''
  try {
    const url = await pickMedia({ kind: props.kind })
    if (url) emit('pick', url)
  } catch (e) {
    error.value = e?.message || 'Could not upload that file'
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.backdrop {
  position: fixed; inset: 0; z-index: 60;
  background: rgba(6, 12, 16, 0.72);
  display: flex; align-items: center; justify-content: center; padding: 20px;
}
.sheet {
  background: var(--panel, #16242b); border: 1px solid var(--line); border-radius: 12px;
  width: min(680px, 100%); max-height: 80vh; display: flex; flex-direction: column; padding: 14px;
}
header { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
h3 { margin: 0; font-size: 14px; }
.sub { color: var(--muted); font-size: 12px; }
.err { color: var(--bad, #e2704a); font-size: 12px; }
.grid {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
  gap: 8px; overflow: auto; margin: 10px 0; padding: 2px;
}
.item {
  display: flex; flex-direction: column; align-items: center; gap: 4px;
  background: #101a20; border: 1px solid var(--line); border-radius: 8px;
  padding: 6px; cursor: pointer; color: var(--muted); font-size: 10px;
}
.item.on { border-color: var(--pipe); }
.item img { width: 100%; height: 56px; object-fit: contain; }
.glyph { font-size: 28px; line-height: 56px; }
.name { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
footer { margin-top: auto; }
</style>
