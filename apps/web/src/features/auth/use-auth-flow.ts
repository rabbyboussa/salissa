import { useRouter, useRoute } from 'vue-router';
import { useSessionStore } from '@/stores/session';
import type { AuthOutcome } from './auth-api';

/** N'accepte qu'un chemin interne : jamais d'adresse externe (redirection ouverte). */
export function safeRedirect(value: unknown): string | null {
  return typeof value === 'string' && /^\/(?![/\\])/.test(value) ? value : null;
}

/** Applique le résultat d'une connexion ou d'une inscription, puis va à l'écran suivant. */
export function useAuthFlow() {
  const router = useRouter();
  const route = useRoute();
  const session = useSessionStore();

  return async function finish(outcome: AuthOutcome): Promise<void> {
    const next = session.applyOutcome(outcome);
    if (next === 'totp') await router.replace({ name: 'totp-verify' });
    else if (next === 'enroll') await router.replace({ name: 'totp-enroll' });
    else await router.replace(safeRedirect(route.query['redirect']) ?? { name: 'home' });
  };
}
