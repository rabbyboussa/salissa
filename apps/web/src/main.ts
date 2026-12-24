import { VueQueryPlugin } from '@tanstack/vue-query';
import { createPinia } from 'pinia';
import { createApp } from 'vue';
import { registerSW } from 'virtual:pwa-register';
import App from './app/App.vue';
import { createAppRouter } from './app/router';
import { createAppI18n } from './locales';
import './styles/main.css';

createApp(App)
  .use(createPinia())
  .use(VueQueryPlugin)
  .use(createAppRouter())
  .use(createAppI18n())
  .mount('#app');

registerSW({ immediate: true });
