import { attachmentCountLimit, attachmentNameLimit } from '@/domain/attachments';

export type ContextAttachment = { name: string; text: string };

export const attachmentTextLimit = 2800;
export const attachmentsTextLimit = 4000;
export const attachmentFileLimit = 10 * 1024 * 1024;

export const textFileExtensions = [
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'yaml',
  'yml',
  'xml',
  'log',
];

export const documentFileExtensions = ['docx', ...textFileExtensions];

export function fileExtension(name: string) {
  return name.includes('.') ? name.split('.').at(-1)!.toLowerCase() : '';
}

function prefix(value: string, length: number) {
  return value.slice(0, length).replace(/[\uD800-\uDBFF]$/, '');
}

export function prepareAttachment(
  name: string,
  extractedText: string,
  partial = false,
  textLimit = attachmentTextLimit,
) {
  const text = extractedText.replace(/\r\n?/g, '\n').trim();
  if (!text || text.includes('\0')) throw new Error('This file has no readable text to add.');
  return {
    name: prefix(name.replace(/\p{Cc}/gu, '').trim(), attachmentNameLimit) || 'Attachment',
    text: prefix(text, textLimit).trimEnd(),
    excerpt: partial || text.length > textLimit,
  };
}

export type PickedAttachment = ReturnType<typeof prepareAttachment>;

export function attachmentProblem(files: readonly ContextAttachment[]) {
  if (files.length > attachmentCountLimit)
    return `Add up to ${attachmentCountLimit} attachments per conversation.`;
  if (
    files.some(
      ({ name, text }) =>
        !name.trim() ||
        name.length > attachmentNameLimit ||
        !text.trim() ||
        text.length > attachmentTextLimit,
    )
  )
    return 'Give each attachment some text or remove it before starting.';
  if (files.reduce((total, { text }) => total + text.trim().length, 0) > attachmentsTextLimit)
    return `Shorten the attachment text to ${attachmentsTextLimit.toLocaleString()} characters total.`;
  return null;
}
