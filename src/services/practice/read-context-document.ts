import { unzipSync } from 'fflate';
import { SaxesParser } from 'saxes';
import {
  attachmentTextLimit,
  fileExtension,
  prepareAttachment,
  textFileExtensions,
} from './attachments';

const wordDocument = 'word/document.xml';
const wordXmlLimit = 2 * 1024 * 1024;
const wordNamespaces = new Set([
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'http://purl.oclc.org/ooxml/wordprocessingml/main',
]);

function decodeText(bytes: Uint8Array) {
  const encoding =
    bytes[0] === 255 && bytes[1] === 254
      ? 'utf-16le'
      : bytes[0] === 254 && bytes[1] === 255
        ? 'utf-16be'
        : 'utf-8';
  return new TextDecoder(encoding, { fatal: true }).decode(bytes);
}

function readWordText(bytes: Uint8Array, textLimit: number) {
  let documentFound = false;
  const entries = unzipSync(bytes, {
    filter({ name, size, originalSize }) {
      if (name !== wordDocument) return false;
      if (documentFound || originalSize < 1 || originalSize > wordXmlLimit || size > wordXmlLimit)
        throw new Error('Invalid document body');
      documentFound = true;
      return true;
    },
  });
  const body = entries[wordDocument];
  if (!body) throw new Error('Missing document body');

  let text = '';
  let partial = false;
  let inBody = false;
  let inText = false;
  const append = (part: string) => {
    const value = text ? part : part.trimStart();
    const available = textLimit + 1 - text.length;
    text += value.slice(0, available);
    if (value.length > available && value.slice(available).trim()) partial = true;
  };
  const parser = new SaxesParser({ xmlns: true });
  parser.on('doctype', () => {
    throw new Error('Unexpected document type definition');
  });
  parser.on('opentag', ({ uri, local }) => {
    if (!wordNamespaces.has(uri)) return;
    if (local === 'body') inBody = true;
    if (inBody && local === 't') inText = true;
    if (inBody && local === 'tab') append('\t');
    if (inBody && (local === 'br' || local === 'cr')) append('\n');
  });
  parser.on('text', (part) => {
    if (inText) append(part);
  });
  parser.on('closetag', ({ uri, local }) => {
    if (!wordNamespaces.has(uri)) return;
    if (local === 't') inText = false;
    if (inBody && local === 'p') append('\n');
    if (local === 'body') inBody = false;
  });
  parser.write(decodeText(body)).close();
  return { text, partial };
}

export function readContextDocument(
  name: string,
  bytes: Uint8Array,
  textLimit = attachmentTextLimit,
) {
  const extension = fileExtension(name);
  if (extension === 'docx') {
    let extracted: ReturnType<typeof readWordText>;
    try {
      extracted = readWordText(bytes, textLimit);
    } catch {
      throw new Error('Could not read this Word document. Try exporting it as plain text.');
    }
    return prepareAttachment(name, extracted.text, extracted.partial, textLimit);
  }
  if (!textFileExtensions.includes(extension))
    throw new Error('Choose one of the supported file formats.');
  let text: string;
  try {
    text = decodeText(bytes);
  } catch {
    throw new Error('Could not read this text file. Save it in UTF-8 and try again.');
  }
  return prepareAttachment(name, text, false, textLimit);
}
