import { z } from "zod";

export const becomeHostSchema = z.object({
  businessName: z.string().min(1, "businessNameRequired").max(255),
  taxId: z.string().regex(/^\d{13}$/, "taxIdFormat"),
  payoutProvider: z.enum(["opn", "stripe"], {
    error: "payoutRequired",
  }),
});

export type BecomeHostInput = z.infer<typeof becomeHostSchema>;
