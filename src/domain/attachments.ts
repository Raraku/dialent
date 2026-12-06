import { z } from 'zod';

export const attachmentCountLimit = 5;
export const attachmentNameLimit = 160;
export const savedAttachmentTextLimit = 20_000;

export const savedAttachmentsSchema = z
  .array(
    z.strictObject({
      name: z.string().trim().min(1).max(attachmentNameLimit),
      text: z
        .string()
        .trim()
        .min(1)
        .max(savedAttachmentTextLimit)
        .refine((text) => !text.includes('\0')),
      excerpt: z.boolean(),
    }),
  )
  .max(attachmentCountLimit);

export type SavedAttachment = z.infer<typeof savedAttachmentsSchema>[number];
