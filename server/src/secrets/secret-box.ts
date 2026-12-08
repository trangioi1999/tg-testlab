import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALG = 'aes-256-gcm';

/** AES-256-GCM, 12-byte random IV. Output: `v1:<iv b64>:<tag b64>:<ciphertext b64>`. */
export function encrypt(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALG, key, iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), ct.toString('base64')].join(':');
}

/** Throws if the box is malformed, the key is wrong or the data was tampered with. */
export function decrypt(box: string, key: Buffer): string {
  const [v, iv, tag, ct] = box.split(':');
  if (v !== 'v1' || !iv || !tag || ct === undefined) throw new Error('Định dạng bí mật không hợp lệ');
  const decipher = createDecipheriv(ALG, key, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(ct, 'base64')), decipher.final()]).toString('utf8');
}
