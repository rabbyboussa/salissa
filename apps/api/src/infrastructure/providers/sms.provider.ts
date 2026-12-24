export const SMS_PROVIDER = Symbol('SMS_PROVIDER');

export interface SendSmsInput {
  /** Numéro au format E.164. Ne jamais le journaliser en clair. */
  to: string;
  /** Texte neutre : jamais de donnée de santé dans un SMS. */
  body: string;
}

export interface SmsProvider {
  send(input: SendSmsInput): Promise<{ providerMessageId: string }>;
}
