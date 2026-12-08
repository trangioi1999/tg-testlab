import { execFile } from 'node:child_process';
import { StoreError } from '../store/store.js';

export interface ClaudeOptions { cwd?: string; timeoutMs: number; bin?: string }

/** Extract the first JSON object or array from a model reply (plain, or inside a ```json fence). */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const candidate = fenced ? fenced[1]! : text;
  const start = candidate.search(/[[{]/);
  if (start < 0) throw new Error('không có JSON trong câu trả lời');
  for (let end = candidate.length; end > start; end--) {
    const ch = candidate[end - 1];
    if (ch !== '}' && ch !== ']') continue;
    try { return JSON.parse(candidate.slice(start, end)); } catch { /* shrink */ }
  }
  throw new Error('JSON trong câu trả lời không hợp lệ');
}

/**
 * Run `claude -p <prompt> --output-format json` headless (spec §3.3) and return the JSON the model put in its reply.
 * Missing CLI, timeout, non-zero exit or unparsable output → AI_UNAVAILABLE; nothing is written by callers then.
 */
export function runClaude(prompt: string, opts: ClaudeOptions): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const child = execFile(opts.bin ?? process.env['TESTLAB_CLAUDE_BIN'] ?? 'claude', ['-p', prompt, '--output-format', 'json'],
      { cwd: opts.cwd, timeout: opts.timeoutMs, maxBuffer: 20 * 1024 * 1024 },
      (err, stdout) => {
        if (err) {
          const missing = (err as NodeJS.ErrnoException).code === 'ENOENT';
          return reject(new StoreError('AI_UNAVAILABLE', missing ? 'Chưa tìm thấy claude CLI trên máy này.' : `claude CLI lỗi: ${err.message.split('\n')[0]}`));
        }
        try {
          const envelope = JSON.parse(stdout) as { result?: string; is_error?: boolean };
          if (envelope.is_error || typeof envelope.result !== 'string') throw new Error('claude trả lỗi');
          resolve(extractJson(envelope.result));
        } catch (e) {
          reject(new StoreError('AI_UNAVAILABLE', `Không đọc được câu trả lời của claude: ${(e as Error).message}`));
        }
      });
    child.stdin?.end();
  });
}
