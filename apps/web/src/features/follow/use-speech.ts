import { onBeforeUnmount, ref } from 'vue';

/**
 * Lecture à voix haute avec la synthèse vocale de l'appareil (aucun service extérieur : le texte ne quitte pas
 * l'appareil). La voix et sa qualité dépendent du téléphone ; quand elle manque, on le dit.
 */
export function useSpeech() {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const speaking = ref(false);

  function speak(text: string): void {
    if (!supported) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'fr-FR';
    utterance.onend = () => {
      speaking.value = false;
    };
    utterance.onerror = () => {
      speaking.value = false;
    };
    speaking.value = true;
    window.speechSynthesis.speak(utterance);
  }

  function stop(): void {
    if (!supported) return;
    window.speechSynthesis.cancel();
    speaking.value = false;
  }

  onBeforeUnmount(stop);
  return { supported, speaking, speak, stop };
}
