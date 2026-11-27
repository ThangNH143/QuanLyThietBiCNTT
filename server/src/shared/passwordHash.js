/**
 * server/src/shared/passwordHash.js
 * Secure password hashing and verification using built-in Node.js crypto.scrypt + timingSafeEqual.
 * Format: scrypt$<N>$<r>$<p>$<saltHex>$<derivedKeyHex> (fits comfortably in VARCHAR(255)).
 */

import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;
const SALT_BYTES = 16;

/**
 * Hashes a plain-text secret using scrypt with a random 16-byte salt.
 * @param {string} plainText
 * @returns {Promise<string>}
 */
export async function hashPassword(plainText) {
  if (typeof plainText !== 'string' || plainText.length === 0) {
    throw new TypeError('Password input must be a non-empty string.');
  }
  const salt = crypto.randomBytes(SALT_BYTES);
  const derivedKey = await scryptAsync(plainText, salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${Buffer.from(derivedKey).toString('hex')}`;
}

/**
 * Verifies a plain-text secret against a stored scrypt hash in constant time.
 * @param {string} plainText
 * @param {string} storedHash
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(plainText, storedHash) {
  if (typeof plainText !== 'string' || typeof storedHash !== 'string' || plainText.length === 0) {
    return false;
  }

  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false;
  }

  const N = Number.parseInt(parts[1], 10);
  const r = Number.parseInt(parts[2], 10);
  const p = Number.parseInt(parts[3], 10);
  const saltHex = parts[4];
  const keyHex = parts[5];

  if (
    !Number.isInteger(N) || N <= 0 ||
    !Number.isInteger(r) || r <= 0 ||
    !Number.isInteger(p) || p <= 0 ||
    !/^[0-9a-f]+$/i.test(saltHex) ||
    !/^[0-9a-f]+$/i.test(keyHex) ||
    saltHex.length % 2 !== 0 ||
    keyHex.length % 2 !== 0
  ) {
    return false;
  }

  const salt = Buffer.from(saltHex, 'hex');
  const expectedKey = Buffer.from(keyHex, 'hex');
  if (expectedKey.length === 0) {
    return false;
  }

  try {
    const derivedKey = Buffer.from(
      await scryptAsync(plainText, salt, expectedKey.length, { N, r, p })
    );
    if (derivedKey.length !== expectedKey.length) {
      return false;
    }
    return crypto.timingSafeEqual(derivedKey, expectedKey);
  } catch {
    return false;
  }
}

/**
 * Generates a cryptographically strong temporary password containing
 * uppercase, lowercase, digits, and safe special characters.
 * @param {number} [length=14]
 * @returns {string}
 */
export function generateTemporaryPassword(length = 14) {
  const targetLen = Math.max(12, Math.floor(length));
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%&*!?';
  const all = upper + lower + digits + symbols;

  const chars = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
    symbols[crypto.randomInt(symbols.length)]
  ];

  for (let i = chars.length; i < targetLen; i += 1) {
    chars.push(all[crypto.randomInt(all.length)]);
  }

  // Fisher-Yates shuffle using crypto.randomInt
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}
