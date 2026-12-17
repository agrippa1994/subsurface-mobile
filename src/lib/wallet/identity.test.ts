// AI-generated (Claude)
import { beforeEach, expect, it, vi } from 'vitest';
import { deletePassIdentity, readPassIdentity, savePassIdentity } from './identity';

const store = vi.hoisted(() => ({ data: new Map<string, string>(), fail: '' }));
vi.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device',
  getItemAsync: async (name: string) => store.data.get(name) ?? null,
  setItemAsync: async (name: string, value: string) => {
    if (name === store.fail) throw new Error('interrupted');
    store.data.set(name, value);
  },
  deleteItemAsync: async (name: string) => {
    if (name === store.fail) throw new Error('interrupted');
    store.data.delete(name);
  },
}));
vi.mock('./signing', () => ({
  importPassIdentity: (id: string) => ({ keyPem: id + '-key', certPem: id + '-cert' }),
  describeIdentity: ({ keyPem }: { keyPem: string }) => {
    if (keyPem === 'corrupt') throw new Error('invalid pair');
    return {};
  },
}));

beforeEach(() => {
  store.data.clear();
  store.fail = '';
});

it.each(['wallet-pass-key-b', 'wallet-pass-cert-b', 'wallet-pass-active'])(
  'keeps the active identity if writing %s fails', async name => {
    const old = await savePassIdentity('old', '');
    store.fail = name;
    await expect(savePassIdentity('new', '')).rejects.toThrow('interrupted');
    expect(await readPassIdentity()).toEqual(old);
  },
);

it('migrates the legacy pair and can resume interrupted deletion', async () => {
  store.data.set('wallet-pass-key', 'old-key');
  store.data.set('wallet-pass-cert', 'old-cert');
  expect(await readPassIdentity()).toMatchObject({ keyPem: 'old-key', certPem: 'old-cert' });
  expect(store.data.has('wallet-pass-key')).toBe(false);
  store.fail = 'wallet-pass-key-a';
  await expect(deletePassIdentity()).rejects.toThrow('interrupted');
  expect(await readPassIdentity()).toBeNull();
  store.fail = '';
  await deletePassIdentity();
  expect(store.data.size).toBe(0);
});

it.each([null, 'invalid-slot'])('deletes unreadable storage with pointer %s', async pointer => {
  if (pointer) store.data.set('wallet-pass-active', pointer);
  store.data.set('wallet-pass-key', 'corrupt');
  store.data.set('wallet-pass-cert', 'old-cert');
  store.data.set('wallet-pass-key-b', 'abandoned');
  await expect(readPassIdentity()).rejects.toThrow();
  await deletePassIdentity();
  expect(store.data.size).toBe(0);
});
