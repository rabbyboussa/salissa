import { defineStore } from 'pinia';
import { ref } from 'vue';

export type ThemeChoice = 'auto' | 'light' | 'dark';
export const TEXT_SCALES = [1, 1.25, 1.5] as const;
export type TextScale = (typeof TEXT_SCALES)[number];

const STORAGE_KEY = 'salissa.preferences';

interface StoredPreferences {
  theme: ThemeChoice;
  textScale: TextScale;
}

function readStored(): StoredPreferences {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<StoredPreferences>;
    return {
      theme: raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : 'auto',
      textScale: TEXT_SCALES.find((scale) => scale === raw.textScale) ?? 1,
    };
  } catch {
    return { theme: 'auto', textScale: 1 };
  }
}

/**
 * Préférences d'affichage (thème, taille du texte). Non sensibles : le stockage local suffit.
 * Les données du serveur ne passent jamais ici (elles passent par TanStack Query).
 */
export const useUiStore = defineStore('ui', () => {
  const initial = readStored();
  const theme = ref<ThemeChoice>(initial.theme);
  const textScale = ref<TextScale>(initial.textScale);

  function apply(): void {
    const root = document.documentElement;
    const dark =
      theme.value === 'dark' ||
      (theme.value === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    root.dataset['theme'] = dark ? 'dark' : 'light';
    root.style.setProperty('--text-scale', String(textScale.value));
  }

  function persist(): void {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ theme: theme.value, textScale: textScale.value }),
      );
    } catch {
      // stockage indisponible (navigation privée) : la préférence vaut pour la session
    }
  }

  function setTheme(value: ThemeChoice): void {
    theme.value = value;
    persist();
    apply();
  }

  function setTextScale(value: TextScale): void {
    textScale.value = value;
    persist();
    apply();
  }

  return { theme, textScale, apply, setTheme, setTextScale };
});
