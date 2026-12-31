<template>
  <span class="share">
    <input v-if="address" class="address" readonly :value="address" :aria-label="t.share.label" @focus="$event.target.select()" />
    <button class="btn small" :disabled="busy" @click="share">{{ copied ? t.share.copied : t.share.copy }}</button>
    <span v-if="error" class="err">{{ error }}</span>
  </span>
</template>

<script setup>
import { words as t } from '../core/words.js'
import { ref } from 'vue'
import { linkTo } from '../core/links.js'

const props = defineProps({
  releaseId: { type: String, required: true },
  levelId: { type: String, required: true },
  // Already known when the level itself was opened by a link.
  known: { type: String, default: null },
})

const address = ref(props.known)
const busy = ref(false)
const copied = ref(false)
const error = ref(null)

async function share() {
  busy.value = true
  error.value = null

  try {
    address.value ||= await linkTo(props.releaseId, props.levelId)
  } catch (e) {
    error.value = e.message
    busy.value = false

    return
  }

  // The clipboard may be refused — no permission, or a page not served over
  // https. The address is on screen either way, so it can be copied by hand.
  try {
    await navigator.clipboard.writeText(address.value)
    copied.value = true
  } catch {
    copied.value = false
  }

  busy.value = false
}
</script>

<style scoped>
.share { display: inline-flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: center; }
.address {
  width: 260px; padding: 6px 9px; font: 11px var(--font-mono); color: var(--text);
  background: rgba(16, 26, 32, 0.8); border: 1px solid var(--line); border-radius: 7px;
}
.err { width: 100%; font-size: 11.5px; color: #e0736b; }
</style>
