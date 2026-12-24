import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import {
  authApi,
  type AuthOutcome,
  type PublicUser,
  type RoleName,
} from '@/features/auth/auth-api';
import { offlineStore } from '@/features/intakes/offline-store';
import { ApiError } from '@/shared/api/http';
import { useSyncStore } from './sync';

type SessionStatus = 'unknown' | 'anonymous' | 'authenticated';

/**
 * Session de l'utilisateur. Les jetons sont dans des cookies HttpOnly : l'interface ne les voit
 * jamais et ne garde ici que l'identité affichable.
 */
export const useSessionStore = defineStore('session', () => {
  const user = ref<PublicUser | null>(null);
  const status = ref<SessionStatus>('unknown');
  /** Vrai tant que le second facteur n'est pas validé (session limitée). */
  const mfaPending = ref(false);
  /** Jeton à usage unique de la vérification en deux étapes, gardé en mémoire seulement. */
  const challengeToken = ref<string | null>(null);

  const isAuthenticated = computed(() => status.value === 'authenticated');

  function hasRole(role: RoleName): boolean {
    return user.value?.roles.includes(role) ?? false;
  }

  function setAnonymous(): void {
    user.value = null;
    mfaPending.value = false;
    challengeToken.value = null;
    status.value = 'anonymous';
  }

  /** Mémorise de quoi rouvrir l'application sans réseau ; change de compte = on efface les données locales. */
  async function remember(next: PublicUser): Promise<void> {
    const previous = await offlineStore.getSession();
    if (previous && previous.id !== next.id) await offlineStore.clear();
    await offlineStore.putSession({ id: next.id, firstName: next.firstName, roles: next.roles });
  }

  /**
   * Charge l'état de la session au démarrage. Sans réseau, on rouvre la dernière session connue
   * (les données du téléphone restent lisibles) ; le serveur reste l'autorité dès que le réseau revient.
   */
  async function load(): Promise<void> {
    try {
      const me = await authApi.me();
      user.value = me.user;
      mfaPending.value = me.session.mfaPending;
      status.value = 'authenticated';
      if (!me.session.mfaPending) void remember(me.user);
    } catch (error) {
      if (error instanceof ApiError && error.status === 0) {
        if (status.value === 'unknown') {
          const hint = await offlineStore.getSession();
          if (hint) {
            user.value = {
              id: hint.id,
              firstName: hint.firstName,
              lastName: null,
              roles: hint.roles,
              status: 'ACTIVE',
              phoneMasked: '',
            };
            status.value = 'authenticated';
          } else {
            status.value = 'anonymous';
          }
        }
        return;
      }
      setAnonymous();
    }
  }

  /** Applique le résultat d'une connexion ou d'une inscription. Renvoie la suite à suivre. */
  function applyOutcome(outcome: AuthOutcome): 'done' | 'totp' | 'enroll' {
    if (outcome.status === 'totp_required') {
      challengeToken.value = outcome.challengeToken;
      return 'totp';
    }
    user.value = outcome.user;
    challengeToken.value = null;
    status.value = 'authenticated';
    mfaPending.value = outcome.status === 'totp_enrollment_required';
    if (outcome.status === 'ok') void remember(outcome.user);
    return outcome.status === 'ok' ? 'done' : 'enroll';
  }

  function markMfaDone(): void {
    mfaPending.value = false;
    if (user.value) void remember(user.value);
  }

  async function logout(): Promise<void> {
    try {
      await authApi.logout();
    } catch {
      // La session locale est effacée dans tous les cas : le serveur expire de toute façon le jeton.
    }
    // Déconnexion voulue : plus aucune donnée de santé ne reste sur ce téléphone.
    await offlineStore.clear();
    useSyncStore().reset();
    setAnonymous();
  }

  return {
    user,
    status,
    mfaPending,
    challengeToken,
    isAuthenticated,
    hasRole,
    load,
    applyOutcome,
    markMfaDone,
    setAnonymous,
    logout,
  };
});
