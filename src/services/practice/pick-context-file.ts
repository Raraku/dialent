import {
  attachmentFileLimit,
  attachmentTextLimit,
  documentFileExtensions,
  type PickedAttachment,
} from './attachments';
import { readContextDocument } from './read-context-document';

export const attachmentFormats =
  'Word (.docx), TXT, Markdown, CSV, TSV, JSON, YAML, XML and log files.';

export async function pickContextFile(
  textLimit = attachmentTextLimit,
): Promise<PickedAttachment | null> {
  const file = await new Promise<File | null>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = documentFileExtensions.map((extension) => `.${extension}`).join(',');
    input.hidden = true;
    const finish = (file: File | null) => {
      input.remove();
      resolve(file);
    };
    input.addEventListener('change', () => finish(input.files?.[0] ?? null), { once: true });
    input.addEventListener('cancel', () => finish(null), { once: true });
    document.body.append(input);
    try {
      input.click();
    } catch (error) {
      input.remove();
      throw error;
    }
  });
  if (!file) return null;
  if (file.size > attachmentFileLimit) throw new Error('Choose a file under 10 MB.');
  return readContextDocument(file.name, new Uint8Array(await file.arrayBuffer()), textLimit);
}
