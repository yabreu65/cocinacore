import { z } from 'zod';

export const shoppingPurchaseSchema = z
  .object({
    groupKey: z.string().min(1).max(240),
    rows: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            ingredientName: z.string().min(1).max(200),
            quantity: z.string().max(128).nullable(),
          })
          .strict()
      )
      .min(1)
      .max(250),
    actualQuantity: z.string().min(3).max(64),
    purchasePrice: z
      .object({ amount: z.string().max(16), currency: z.string().max(3) })
      .strict()
      .optional(),
  })
  .strict();
