import { confirm as dialogConfirm, message, open, save } from '@tauri-apps/plugin-dialog';
import { exists, mkdir, open as openDiskFile, readDir, readFile, readTextFile, stat, writeFile, type FileInfo } from '@tauri-apps/plugin-fs';
import { invoke, Resource } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { joinPath, type FileFilter, type PlatformHost } from './host.js';

async function writeGuarded(path: string, bytes: Uint8Array, protectedPaths: string[]): Promise<void> {
  let lock: number | null;
  let protectedFiles: FileInfo[] = [];
  try {
    lock = await invoke<number | null>('protect_bins', { paths: protectedPaths });
    if (lock === null) protectedFiles = await Promise.all(protectedPaths.map(p => stat(p)));
  } catch {
    // The source may have moved. A brand-new file can still recover the user's edits.
    return writeFile(path, bytes, { createNew: true });
  }
  if (lock !== null) {
    try {
      await writeFile(path, bytes);
    } catch (error) {
      if (/os error 32\b/i.test(String(error))) {
        throw new Error('This file is in use or points to your BIN. Choose a different filename.');
      }
      throw error;
    } finally {
      await new Resource(lock).close();
    }
    return;
  }

  // POSIX exposes the device and inode of an open file. Check the same handle we write.
  const file = await openDiskFile(path, { write: true, create: true });
  try {
    const target = await file.stat();
    for (const bin of protectedFiles) {
      if (target.dev === null || target.ino === null || bin.dev === null || bin.ino === null ||
          (target.dev === bin.dev && target.ino === bin.ino)) {
        throw new Error('Choose a different filename to keep your BIN intact.');
      }
    }
    await file.truncate(0);
    for (let offset = 0; offset < bytes.length;) {
      const written = await file.write(bytes.subarray(offset));
      if (written === 0) throw new Error('Could not finish writing the file.');
      offset += written;
    }
  } finally {
    await file.close();
  }
}

/**
 * Real PlatformHost on Tauri 2 (plugin APIs verified against the v2 docs +
 * plugin sources, 2026-07-08). Paths picked via the dialog plugin are
 * auto-added to the fs scope; dropped paths rely on the fs:scope wildcard in
 * capabilities/default.json (task 5.1).
 */
export const tauriHost: PlatformHost = {
  async openFile(title: string, filters: FileFilter[]): Promise<string | null> {
    const picked = await open({ title, filters, multiple: false, directory: false });
    return typeof picked === 'string' ? picked : null;
  },

  async saveFile(title: string, defaultName: string, filters: FileFilter[]): Promise<string | null> {
    return await save({ title, defaultPath: defaultName, filters });
  },

  readBinary: (path: string) => readFile(path),
  readText: (path: string) => readTextFile(path),
  writeText: (path, contents, protectedPaths) => writeGuarded(path, new TextEncoder().encode(contents), protectedPaths),
  writeBinary: writeGuarded,
  exists: (path: string) => exists(path),
  async readDir(path: string): Promise<string[]> {
    try {
      const entries = await readDir(path);
      return entries.filter((e) => e.isFile).map((e) => joinPath(path, e.name));
    } catch {
      // Absent directory, or a platform that refuses to list it: an empty list
      // is the honest answer and keeps startup non-fatal.
      return [];
    }
  },
  async mkdirp(path: string): Promise<void> {
    try {
      await mkdir(path, { recursive: true });
    } catch {
      /* Already there, or not creatable — the caller's readDir will report []. */
    }
  },
  /** Missing or unreadable handshake files cause the co-pilot dial to retry. */
  readTextIfExists: async (path: string): Promise<string | null> => {
    try {
      return (await exists(path)) ? await readTextFile(path) : null;
    } catch {
      return null;
    }
  },

  confirm: (message: string, title: string) => dialogConfirm(message, { title, kind: 'warning' }),

  async projectDecision(prompt) {
    const answer = await message(prompt, {
      title: 'Unsaved project changes', kind: 'warning',
      buttons: { yes: 'Save Project', no: 'Discard', cancel: 'Cancel' },
    });
    if (answer === 'Save Project' || answer === 'Yes') return 'save';
    if (answer === 'Discard' || answer === 'No') return 'discard';
    return 'cancel';
  },

  async onFileDrop(handler: (paths: string[]) => void): Promise<() => void> {
    return await getCurrentWebview().onDragDropEvent((event) => {
      if (event.payload.type === 'drop') handler(event.payload.paths);
    });
  },

  /**
   * Tauri's own onCloseRequested destroys the window when the handler does not
   * call preventDefault (see @tauri-apps/api window.js), so this listener is
   * what actually closes the app — hence `core:window:allow-destroy` in
   * capabilities/default.json. Deny that permission and the app stops being
   * closable at all.
   */
  async onCloseRequested(handler: () => Promise<boolean>): Promise<() => void> {
    let deciding = false;
    return await getCurrentWindow().onCloseRequested(async (event) => {
      if (deciding) { event.preventDefault(); return; }
      deciding = true;
      try {
        if (!(await handler())) event.preventDefault();
      } finally {
        deciding = false;
      }
    });
  },
};
