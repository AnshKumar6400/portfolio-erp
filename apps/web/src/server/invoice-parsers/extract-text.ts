import { extractText, getDocumentProxy } from 'unpdf';

/**
 * Extract all text from a PDF given as raw bytes.
 * Pages are merged into a single string separated by spaces.
 */
export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const doc = await getDocumentProxy(bytes);
  const { text } = await extractText(doc, { mergePages: true });
  return text;
}
