<template>
  <div v-if="offered" class="prompt">
    <p class="ask"><slot /></p>
    <div v-if="clientId" ref="host" class="google" />
    <button v-if="devLogin" class="btn small" @click="signInAsDeveloper()">Войти как разработчик</button>
    <p v-if="session.error" class="err">{{ session.error }}</p>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { clientId, devLogin, renderSignInButton, session, signInAsDeveloper } from '../core/session.js'

const host = ref(null)

// With nothing to sign in with, asking would be a question without an answer.
const offered = computed(() => session.status !== 'signed-in' && (!!clientId || devLogin))

onMounted(async () => {
  if (!host.value) return

  try {
    await renderSignInButton(host.value)
  } catch (e) {
    session.error = e.message
  }
})
</script>

<style scoped>
.prompt { margin: 16px 0 0; }
.ask { margin: 0 0 10px; font-size: 13px; color: var(--text); }
.google { width: 260px; min-height: 40px; margin: 0 auto 8px; }
.err { margin: 8px 0 0; font-size: 11.5px; color: #e0736b; }
</style>
