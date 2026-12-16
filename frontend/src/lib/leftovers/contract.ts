import { z } from 'zod';
export const createLeftoverSchema = z
  .object({
    id: z.string().uuid(),
    name: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .refine((s) => !/[\u0000-\u001f\u007f]/.test(s)),
    portions: z.number().int().min(1).max(50),
    preparedAt: z.iso.datetime({ offset: true }),
    storage: z.enum(['fridge', 'freezer']),
    coldChainConfirmed: z.boolean(),
  })
  .strict();
export const changeLeftoverSchema = z
  .object({
    id: z.string().uuid(),
    actionId: z.string().uuid(),
    revision: z.number().int().min(0).max(50),
    reason: z.enum(['used', 'discarded']),
    portions: z.number().int().min(1).max(50),
  })
  .strict();
export type CreateLeftover = z.infer<typeof createLeftoverSchema>;
export type ChangeLeftover = z.infer<typeof changeLeftoverSchema>;
