import { requireNativeModule } from 'expo';
import {
  attachmentFileLimit,
  attachmentTextLimit,
  documentFileExtensions,
  prepareAttachment,
  type PickedAttachment,
} from './attachments';
import { readContextDocument } from './read-context-document';

export const attachmentFormats =
  'PDF, Word (.docx), JPEG, PNG, HEIC, TXT, Markdown, CSV, TSV, JSON, YAML, XML and log files.';

type NativeFile =
  | { name: string; bytes: Uint8Array }
  | { name: string; text: string; partial: boolean }
  | { error: string };

type NativePicker = {
  pickContextFile(
    documentExtensions: string[],
    byteLimit: number,
    textLimit: number,
  ): Promise<NativeFile | null>;
};

export async function pickContextFile(
  textLimit = attachmentTextLimit,
): Promise<PickedAttachment | null> {
  const storage = requireNativeModule<NativePicker>('ReparteeStorage');
  if (!storage.pickContextFile) throw new Error('Update the iPhone app to add attachments.');
  const file = await storage.pickContextFile(
    documentFileExtensions,
    attachmentFileLimit,
    textLimit,
  );
  if (!file) return null;
  if ('error' in file) throw new Error(file.error);
  return 'text' in file
    ? prepareAttachment(file.name, file.text, file.partial, textLimit)
    : readContextDocument(file.name, file.bytes, textLimit);
}
