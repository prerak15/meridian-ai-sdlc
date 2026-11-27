import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { router } from './router'
import { vuetify } from './plugins/vuetify'
import './styles.css'

const app = createApp(App)

app.use(createPinia())
app.use(router)
app.use(vuetify)

app.config.errorHandler = (err, _instance, info) => {
  console.error(`[Meridian] Unhandled error (${info})`, err)
}

app.mount('#app')
