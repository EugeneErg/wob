import { createApp } from 'vue'
import './style.css'
import './entities/index.js'   // registers the entities
import App from './App.vue'
import { language } from './core/words.js'

// Читалка с экрана выбирает по этому голос, браузер — переносы и перевод.
document.documentElement.lang = language

createApp(App).mount('#app')
