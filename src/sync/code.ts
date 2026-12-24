/**
 * The sync code is the only secret. Everything else, the name of the vault on the server, the
 * token that opens it and the key that locks each record, is made from it and cannot be turned back.
 */
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O or U, which are easy to misread
const LENGTH = 26, encoder = new TextEncoder(), decoder = new TextDecoder();

/** One more letter that depends on all the others, so a slip while typing is caught here. */
const check = (body: string) => LETTERS[[...body].reduce((sum, letter, i) => (sum + (LETTERS.indexOf(letter) + 1) * (i + 1)) % 31, 0)];

/** 130 random bits, far too many to guess. */
export function newCode() {
  const body = [...crypto.getRandomValues(new Uint8Array(LENGTH))].map((byte) => LETTERS[byte & 31]).join('');
  return body + check(body);
}
/** "ABCD-EFGH-…", easier to read out and to type. */
export const showCode = (code: string) => code.match(/.{1,4}/g)?.join('-') ?? code;
/** What someone typed, or undefined if it cannot be a code. */
export function readCode(text: string) {
  const clean = text.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
  return clean.length === LENGTH + 1 && [...clean].every((letter) => LETTERS.includes(letter)) && check(clean.slice(0, LENGTH)) === clean[LENGTH] ? clean : undefined;
}

export const toBase64 = (bytes: Uint8Array) => { let text = ''; for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const fromBase64 = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (letter) => letter.charCodeAt(0));

export interface Keys { vault: string; token: string; lock: CryptoKey; names: CryptoKey }
export async function keysOf(code: string): Promise<Keys> {
  const root = await crypto.subtle.importKey('raw', encoder.encode(code), 'HKDF', false, ['deriveBits']);
  const derive = async (use: string, bits: number) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: encoder.encode('lifexp-sync-v1'), info: encoder.encode(use) }, root, bits));
  const [vault, token, lock, names] = await Promise.all([derive('vault', 192), derive('token', 256), derive('lock', 256), derive('names', 256)]);
  return {
    vault: toBase64(vault), token: toBase64(token),
    lock: await crypto.subtle.importKey('raw', lock, 'AES-GCM', false, ['encrypt', 'decrypt']),
    names: await crypto.subtle.importKey('raw', names, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
  };
}

/** The same record gets the same name every time, and the name says nothing about the record. */
export const nameOf = async (keys: Keys, key: string) => toBase64(new Uint8Array(await crypto.subtle.sign('HMAC', keys.names, encoder.encode(key))).subarray(0, 18));

/** The name and the time are sealed in as well, so the server cannot pass one record off as another. */
const seal = (name: string, stamp: string) => encoder.encode(`${name} ${stamp}`);
export async function lock(keys: Keys, name: string, stamp: string, value: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: seal(name, stamp) }, keys.lock, encoder.encode(JSON.stringify(value))));
  const out = new Uint8Array(12 + body.length);
  out.set(iv); out.set(body, 12);
  return toBase64(out);
}
export async function unlock(keys: Keys, name: string, stamp: string, data: string): Promise<unknown> {
  const bytes = fromBase64(data);
  return JSON.parse(decoder.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: seal(name, stamp) }, keys.lock, bytes.subarray(12))));
}
