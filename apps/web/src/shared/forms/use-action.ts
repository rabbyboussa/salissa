import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ApiError } from '@/shared/api/http';

/** Texte d'erreur lisible pour un code d'erreur stable de l'API. */
export function useErrorMessage() {
  const { t, te } = useI18n();
  return (error: unknown): string => {
    if (error instanceof ApiError) {
      if (error.isNetwork) return t('errors.network');
      if (te(`errors.${error.code}`)) return t(`errors.${error.code}`);
      if (error.status === 429) return t('errors.too_many_attempts');
    }
    return t('errors.unknown');
  };
}

/** Exécute une action asynchrone en suivant l'attente et l'erreur (la saisie n'est jamais effacée). */
export function useAction() {
  const message = useErrorMessage();
  const pending = ref(false);
  const error = ref<string | null>(null);
  const errorCode = ref<string | null>(null);

  async function run<T>(action: () => Promise<T>): Promise<T | undefined> {
    pending.value = true;
    error.value = null;
    errorCode.value = null;
    try {
      return await action();
    } catch (caught) {
      error.value = message(caught);
      errorCode.value = caught instanceof ApiError ? caught.code : null;
      return undefined;
    } finally {
      pending.value = false;
    }
  }

  return { pending, error, errorCode, run };
}
