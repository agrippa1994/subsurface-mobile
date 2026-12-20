// AI-generated (Claude)
import { beforeEach, expect, it, vi } from 'vitest';
import { pickAttachment } from './equipment-photo';
const mock = vi.hoisted(() => ({
  gallery: vi.fn(),
  document: vi.fn(),
  decode: vi.fn(),
  save: vi.fn(),
  release: vi.fn(),
  close: vi.fn(),
}));
vi.mock('expo-document-picker', () => ({ getDocumentAsync: mock.document }));
vi.mock('expo-image-picker', () => ({ launchImageLibraryAsync: mock.gallery }));
vi.mock('expo-image-manipulator', () => ({
  ImageManipulator: { manipulate: mock.decode },
  SaveFormat: { JPEG: 'jpeg' },
}));
beforeEach(() => {
  vi.resetAllMocks();
  mock.decode.mockReturnValue({
    renderAsync: async () => ({ saveAsync: mock.save, release: mock.release }),
    release: mock.close,
  });
  mock.save.mockResolvedValue({ uri: 'file:///encoded.jpg' });
});
it.each(['files', 'photos'] as const)('decodes and saves JPEG from %s', async (source) => {
  const picker = source === 'photos' ? mock.gallery : mock.document;
  picker.mockResolvedValue({ assets: [{ name: 'original.heic', uri: 'file:///original.heic' }] });
  expect(await pickAttachment(source)).toEqual({ uri: 'file:///encoded.jpg', extension: '.jpg' });
  expect(mock.decode).toHaveBeenCalledWith('file:///original.heic', {
    maxWidth: 2560,
    maxHeight: 2560,
  });
  expect(mock.save).toHaveBeenCalledWith({ format: 'jpeg', compress: 0.88 });
  expect(mock.release).toHaveBeenCalledOnce();
  expect(mock.close).toHaveBeenCalledOnce();
});
it('leaves receipts untouched and cancellation empty', async () => {
  mock.document.mockResolvedValue({
    assets: [{ name: 'receipt.pdf', uri: 'file:///receipt.pdf' }],
  });
  expect(await pickAttachment('receipt')).toEqual({
    uri: 'file:///receipt.pdf',
    extension: '.pdf',
  });
  mock.gallery.mockResolvedValue({ canceled: true });
  expect(await pickAttachment('photos')).toBeUndefined();
  expect(mock.decode).not.toHaveBeenCalled();
});
it('releases the decoded image on encoding failure', async () => {
  mock.gallery.mockResolvedValue({ assets: [{ uri: 'file:///img.png' }] });
  mock.save.mockRejectedValue(new Error('disk'));
  await expect(pickAttachment('photos')).rejects.toThrow('disk');
  expect(mock.release).toHaveBeenCalledOnce();
  expect(mock.close).toHaveBeenCalledOnce();
});
