import type { PlatformHost } from '../src/platform/host.js';

/** In-memory host: scripted dialog answers + a fake filesystem. */
export class FakeHost implements PlatformHost {
  files = new Map<string, Uint8Array | string>();
  openAnswers: Array<string | null> = [];
  saveAnswers: Array<string | null> = [];
  projectAnswer: 'save' | 'discard' | 'cancel' = 'cancel';
  async projectDecision(message: string) {
    this.confirmMessages.push(message);
    return this.projectAnswer;
  }
  confirmAnswers: boolean[] = [];
  confirmMessages: string[] = [];
  existsError: Error | null = null;
  writeBinaryError: Error | null = null;

  async openFile(): Promise<string | null> {
    return this.openAnswers.shift() ?? null;
  }
  async saveFile(): Promise<string | null> {
    return this.saveAnswers.shift() ?? null;
  }
  async readBinary(path: string): Promise<Uint8Array> {
    const f = this.files.get(path);
    if (!(f instanceof Uint8Array)) throw new Error(`no binary at ${path}`);
    return f;
  }
  async readText(path: string): Promise<string> {
    const f = this.files.get(path);
    if (typeof f !== 'string') throw new Error(`no text at ${path}`);
    return f;
  }
  async writeText(path: string, contents: string): Promise<void> {
    this.files.set(path, contents);
  }
  async writeBinary(path: string, bytes: Uint8Array): Promise<void> {
    if (this.writeBinaryError) throw this.writeBinaryError;
    // Copy: the flow hands us its buffer, and a real filesystem does not alias it.
    this.files.set(path, Uint8Array.from(bytes));
  }
  async exists(path: string): Promise<boolean> {
    if (this.existsError) throw this.existsError;
    return this.files.has(path);
  }
  async readDir(path: string): Promise<string[]> {
    const prefix = path.endsWith('/') ? path : `${path}/`;
    return [...this.files.keys()].filter(
      (k) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/')
    );
  }
  async mkdirp(): Promise<void> {
    /* The fake filesystem is a flat map; directories are implied by keys. */
  }
  async readTextIfExists(path: string): Promise<string | null> {
    const f = this.files.get(path);
    return typeof f === 'string' ? f : null;
  }
  async confirm(message: string): Promise<boolean> {
    this.confirmMessages.push(message);
    return this.confirmAnswers.shift() ?? false;
  }
  async onFileDrop(): Promise<() => void> {
    return () => {};
  }
  async onCloseRequested(): Promise<() => void> {
    return () => {};
  }
}
