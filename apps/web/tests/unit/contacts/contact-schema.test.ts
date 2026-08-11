import { contactInputSchema } from '@/server/schemas/contact';
import { describe, expect, it } from 'vitest';

describe('contactInputSchema', () => {
  it('requires a name', () => {
    expect(contactInputSchema.safeParse({ email: 'a@b.com' }).success).toBe(false);
  });
  it('accepts a valid contact and coerces empty email to undefined', () => {
    const r = contactInputSchema.safeParse({
      name: 'Ravi',
      email: '',
      phone: '+91-99',
      isPrimary: true,
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.email).toBeUndefined();
  });
  it('rejects an invalid email', () => {
    expect(contactInputSchema.safeParse({ name: 'Ravi', email: 'nope' }).success).toBe(false);
  });
});
