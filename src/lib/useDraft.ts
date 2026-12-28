import { useState, type FormEvent } from 'react';
import type { z } from 'zod';

export type Errors = Record<string, string>;

/** The first problem for each field, keyed by its path: "from.name". */
export function schemaErrors(schema: z.ZodType, value: unknown): Errors {
  const errors: Errors = {};
  for (const issue of schema.safeParse(value).error?.issues ?? []) errors[issue.path.join('.')] ??= issue.message;
  return errors;
}

/** Form state. Checked from the first save attempt on, so each error clears as it is fixed. */
export function useDraft<T extends object>(initial: () => T, check: (draft: T) => Errors) {
  const [draft, setDraft] = useState(initial);
  const [tried, setTried] = useState(false);
  const [failed, setFailed] = useState('');
  const errors = tried ? check(draft) : {};
  const patch = (changes: Partial<T>) => setDraft((d) => ({ ...d, ...changes }));

  const onSubmit = (save: (draft: T) => Promise<unknown>) => async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(check(draft)).length > 0) {
      requestAnimationFrame(() => {
        const field = document.querySelector<HTMLElement>('form [aria-invalid="true"]');
        field?.closest('details')?.setAttribute('open', '');
        field?.focus();
      });
      return;
    }
    try {
      await save(draft);
    } catch (error) {
      setFailed(`This did not save: ${error instanceof Error ? error.message : 'unknown error'}. Your entries are still here.`);
    }
  };
  return { draft, setDraft, patch, errors, failed, onSubmit };
}
