import { createI18n } from 'vue-i18n';
import fr from './fr';

/** Le lingala et le kituba s'ajouteront ici comme nouvelles locales (même structure que fr). */
export type MessageSchema = typeof fr;

export function createAppI18n() {
  return createI18n<[MessageSchema], 'fr'>({
    legacy: false,
    locale: 'fr',
    fallbackLocale: 'fr',
    messages: { fr },
  });
}
