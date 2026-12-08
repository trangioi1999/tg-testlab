import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LocalConfigSchema, parseYaml, stringifyStable, type LocalConfig } from '@tg/shared';
import { StoreError } from './store/store.js';

/** .testlab/: per-machine settings and the team key. Gitignored. */
export class LocalConfigFile {
  constructor(readonly dir: string) {}

  async get(): Promise<LocalConfig> {
    try {
      const r = parseYaml(LocalConfigSchema, await readFile(join(this.dir, 'local.yaml'), 'utf8'));
      if (r.ok) return r.data;
    } catch {
      // missing → defaults
    }
    return LocalConfigSchema.parse({});
  }

  async save(input: unknown): Promise<LocalConfig> {
    const parsed = LocalConfigSchema.safeParse(input);
    if (!parsed.success) throw new StoreError('VALIDATION', parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
    await mkdir(this.dir, { recursive: true });
    await writeFile(join(this.dir, 'local.yaml'), stringifyStable(LocalConfigSchema, parsed.data), 'utf8');
    return parsed.data;
  }

  async readKey(): Promise<string | undefined> {
    try {
      return (await readFile(join(this.dir, 'key'), 'utf8')).trim() || undefined;
    } catch {
      return undefined;
    }
  }

  async writeKey(keyB64: string): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    const p = join(this.dir, 'key');
    await writeFile(p, keyB64 + '\n', { mode: 0o600 });
    await chmod(p, 0o600);
  }

  path(...parts: string[]): string {
    return join(this.dir, ...parts);
  }
}
