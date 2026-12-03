import {
  ASSISTANT_ATTACHMENT_ACCEPT,
  ASSISTANT_ATTACHMENT_TYPES,
  assistantAttachmentType,
} from './assistant-attachment';

describe('assistantAttachmentType', () => {
  it('maps Word, Excel, and PowerPoint extensions when the browser reports a generic type', () => {
    const files = [
      new File(['x'], 'contract.doc', { type: '' }),
      new File(['x'], 'contract.docx', { type: 'application/octet-stream' }),
      new File(['x'], 'budget.xlsx', { type: 'binary/octet-stream' }),
      new File(['x'], 'deck.pptx', { type: '' }),
    ];

    expect(files.map(assistantAttachmentType)).toEqual([
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ]);
  });

  it('keeps a known MIME type even when the extension disagrees or is missing', () => {
    expect(assistantAttachmentType(new File(['x'], 'scan', { type: 'image/PNG' }))).toBe('image/png');
    expect(assistantAttachmentType(new File(['x'], 'notes.txt', { type: 'application/pdf' }))).toBe('application/pdf');
  });

  it('rejects unsupported extensions and unknown types', () => {
    expect(assistantAttachmentType(new File(['x'], 'notes.txt', { type: 'text/plain' }))).toBe('');
    expect(assistantAttachmentType(new File(['x'], 'archive.zip', { type: '' }))).toBe('');
    expect(assistantAttachmentType(new File(['x'], 'legacy.xls', { type: '' }))).toBe('');
  });

  it('advertises every supported format', () => {
    for (const extension of ['pdf', 'doc', 'docx', 'xlsx', 'pptx', 'png', 'jpg', 'jpeg', 'gif', 'webp']) {
      expect(ASSISTANT_ATTACHMENT_ACCEPT).toContain(`.${extension}`);
    }
    for (const label of ['PDF', 'Word', 'Excel', 'PowerPoint']) {
      expect(ASSISTANT_ATTACHMENT_TYPES).toContain(label);
    }
  });
});
