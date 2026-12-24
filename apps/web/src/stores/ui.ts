import { defineStore } from 'pinia';
import { ref } from 'vue';

/** État d'interface (pas de données serveur : elles passent par TanStack Query). */
export const useUiStore = defineStore('ui', () => {
  const textScale = ref(1);

  function setTextScale(value: number): void {
    textScale.value = Math.min(1.5, Math.max(1, value));
    document.documentElement.style.setProperty('--text-scale', String(textScale.value));
  }

  return { textScale, setTextScale };
});
