import { VueQueryPlugin } from '@tanstack/vue-query';
import { createPinia } from 'pinia';
import { createApp } from 'vue';
import { registerSW } from 'virtual:pwa-register';
import App from './app/App.vue';
import { createAppRouter } from './app/router';
import { createAppI18n } from './locales';
import { useUiStore } from './stores/ui';
import './styles/main.css';

const pinia = createPinia();
const app = createApp(App)
  .use(pinia)
  .use(VueQueryPlugin)
  .use(createAppRouter())
  .use(createAppI18n());

// Thème et taille du texte appliqués avant l'affichage, pour éviter un éclair de mauvais thème.
useUiStore(pinia).apply();
app.mount('#app');

registerSW({ immediate: true });
