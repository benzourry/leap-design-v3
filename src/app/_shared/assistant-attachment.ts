/**
 * File types both assistants accept. The backend validates the bytes and extracts the text of
 * Office documents, so the browser only has to agree on the MIME type it sends.
 */
const MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

const SUPPORTED_TYPES = new Set(Object.values(MIME_BY_EXTENSION));
/** Browsers report these for Office files when the platform has no MIME mapping. */
const GENERIC_TYPES = new Set(['', 'application/octet-stream', 'binary/octet-stream']);

/** `accept` for the assistant file pickers; extensions keep Windows pickers reliable. */
export const ASSISTANT_ATTACHMENT_ACCEPT = '.pdf,.doc,.docx,.xlsx,.pptx,.png,.jpg,.jpeg,.gif,.webp';

export const ASSISTANT_ATTACHMENT_TYPES = 'PDF, Word, Excel, PowerPoint, PNG, JPEG, GIF, or WebP';

/** Returns the MIME type to send, or an empty string when the file cannot be attached. */
export function assistantAttachmentType(file: File): string {
  const type = file.type.trim().toLowerCase();
  if (SUPPORTED_TYPES.has(type)) return type;
  if (!GENERIC_TYPES.has(type)) return '';
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  return MIME_BY_EXTENSION[extension] ?? '';
}
