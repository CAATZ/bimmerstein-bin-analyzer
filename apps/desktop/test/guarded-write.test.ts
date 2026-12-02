import { afterEach, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { open, stat, writeFile } from '@tauri-apps/plugin-fs';
import { tauriHost } from '../src/platform/tauri.js';

vi.mock('@tauri-apps/api/core', async importOriginal => ({
  ...await importOriginal<typeof import('@tauri-apps/api/core')>(), invoke: vi.fn(),
}));
vi.mock('@tauri-apps/plugin-fs', async importOriginal => ({
  ...await importOriginal<typeof import('@tauri-apps/plugin-fs')>(),
  open: vi.fn(), stat: vi.fn(), writeFile: vi.fn(),
}));
afterEach(() => vi.resetAllMocks());

it('requires a new destination when the BIN cannot be protected', async () => {
  vi.mocked(invoke).mockRejectedValue(new Error('source moved'));
  await tauriHost.writeText('project', 'data', ['source']);
  expect(writeFile).toHaveBeenCalledWith('project', new TextEncoder().encode('data'), { createNew: true });
});

it.each([true, false])('checks the open POSIX file before truncation (alias %s)', async alias => {
  vi.mocked(invoke).mockResolvedValue(null);
  vi.mocked(stat).mockResolvedValue({ dev: 10, ino: 20 } as Awaited<ReturnType<typeof stat>>);
  const file = {
    stat: async () => ({ dev: 10, ino: alias ? 20 : 21 }),
    truncate: vi.fn(), write: vi.fn().mockResolvedValue(1), close: vi.fn(),
  };
  vi.mocked(open).mockResolvedValue(file as unknown as Awaited<ReturnType<typeof open>>);
  const save = tauriHost.writeBinary('target', Uint8Array.of(1, 2), ['source']);
  if (alias) {
    await expect(save).rejects.toThrow(/different filename/);
    expect(file.truncate).not.toHaveBeenCalled();
    expect(file.write).not.toHaveBeenCalled();
  } else {
    await save;
    expect(file.truncate).toHaveBeenCalledWith(0);
    expect(file.write.mock.calls.map(([bytes]) => [...bytes])).toEqual([[1, 2], [2]]);
  }
  expect(file.close).toHaveBeenCalledOnce();
});
