import { z } from 'zod';

type Translate = (key: string) => string;

export const phoneSchema = (t: Translate) =>
  z.object({
    phone: z
      .string()
      .trim()
      .min(1, t('validation.phoneRequired'))
      .refine((value) => value.replace(/\D/g, '').length >= 8, t('validation.phoneFormat'))
      .refine((value) => /^[+\d\s().-]+$/.test(value), t('validation.phoneFormat')),
  });

export const codeSchema = (t: Translate) =>
  z.object({ code: z.string().regex(/^\d{6}$/, t('validation.codeFormat')) });

export const firstNameSchema = (t: Translate) =>
  z.object({
    firstName: z
      .string()
      .trim()
      .min(1, t('validation.firstNameRequired'))
      .max(60, t('validation.firstNameLength')),
  });

export const roleSchema = (t: Translate) =>
  z.object({ role: z.enum(['PATIENT', 'CAREGIVER'], t('validation.roleRequired')) });

export const credentialTypeSchema = (t: Translate) =>
  z.object({ type: z.enum(['PIN', 'PASSWORD'], t('validation.roleRequired')) });

/** Saisie du secret : le serveur applique la règle complète ; on vérifie ici le format et la confirmation. */
export const secretSchema = (t: Translate, type: 'PIN' | 'PASSWORD') =>
  z.object({ value: z.string(), confirm: z.string() }).superRefine((data, ctx) => {
    if (type === 'PIN') {
      if (!/^\d{6}$/.test(data.value)) {
        ctx.addIssue({ code: 'custom', path: ['value'], message: t('validation.pinFormat') });
      }
    } else if (data.value.length < 8) {
      ctx.addIssue({ code: 'custom', path: ['value'], message: t('validation.passwordShort') });
    }
    if (data.confirm !== data.value) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirm'],
        message: t(type === 'PIN' ? 'validation.pinMismatch' : 'validation.passwordMismatch'),
      });
    }
  });

/** Connexion : un seul champ secret, sans confirmation. */
export const loginSchema = (t: Translate, type: 'PIN' | 'PASSWORD') =>
  z.object({
    phone: phoneSchema(t).shape.phone,
    value:
      type === 'PIN'
        ? z.string().regex(/^\d{6}$/, t('validation.pinFormat'))
        : z.string().min(1, t('validation.secretRequired')),
  });

export const consentSchema = (t: Translate) =>
  z.object({
    healthData: z.boolean().refine((value) => value, t('validation.consentRequired')),
    notifications: z.boolean(),
    caregiverSharing: z.boolean(),
  });

export const totpCodeSchema = (t: Translate) =>
  z.object({ code: z.string().regex(/^\d{6}$/, t('validation.codeFormat')) });

export const recoveryCodeSchema = (t: Translate) =>
  z.object({ recoveryCode: z.string().trim().min(1, t('validation.recoveryRequired')) });

export const assistedStartSchema = (t: Translate) =>
  z.object({
    firstName: firstNameSchema(t).shape.firstName,
    phone: phoneSchema(t).shape.phone,
  });
