import type { TypedSchema, TypedSchemaError } from 'vee-validate';
import type { ZodType, input, output } from 'zod';

/**
 * Adaptateur VeeValidate ↔ Zod 4. Le paquet officiel `@vee-validate/zod` ne gère pas Zod 4 ;
 * VeeValidate n'exige que cette petite interface.
 */
export function zodSchema<S extends ZodType>(schema: S): TypedSchema<input<S>, output<S>> {
  return {
    __type: 'VVTypedSchema',
    async parse(values) {
      const result = await schema.safeParseAsync(values);
      if (result.success) return { value: result.data as output<S>, errors: [] };

      const byPath = new Map<string, TypedSchemaError>();
      for (const issue of result.error.issues) {
        const path = issue.path.map(String).join('.');
        const entry = byPath.get(path) ?? { path, errors: [] };
        entry.errors.push(issue.message);
        byPath.set(path, entry);
      }
      return { errors: [...byPath.values()] };
    },
  };
}
