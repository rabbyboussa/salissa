import { ref, watch } from 'vue';
import type { GlucoseUnit } from './scaled';

const KEY = 'salissa.glucoseUnit';
const unit = ref<GlucoseUnit>(read());

function read(): GlucoseUnit {
  try {
    return localStorage.getItem(KEY) === 'G_L' ? 'G_L' : 'MG_DL';
  } catch {
    return 'MG_DL';
  }
}

watch(unit, (value) => {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    // stockage indisponible : le choix vaut pour cette visite seulement
  }
});

/** Unité d'affichage de la glycémie : un simple confort d'affichage, gardé sur l'appareil (aucune donnée de santé). */
export function useGlucoseUnit() {
  return unit;
}
