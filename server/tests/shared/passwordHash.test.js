import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateTemporaryPassword,
  hashPassword,
  verifyPassword
} from '../../src/shared/passwordHash.js';

test('hashPassword creates valid scrypt format <= 255 chars and unique salts', async () => {
  const sampleInput = 'Bvlk@Itam#2026!';
  const hashA = await hashPassword(sampleInput);
  const hashB = await hashPassword(sampleInput);

  assert.equal(typeof hashA, 'string');
  assert.ok(hashA.startsWith('scrypt$16384$8$1$'), 'Hash should encode scrypt parameters');
  assert.ok(hashA.length <= 255, `Hash length (${hashA.length}) must fit VARCHAR(255)`);
  assert.notEqual(hashA, hashB, 'Two hashes of the same input must have different random salts');

  assert.equal(await verifyPassword(sampleInput, hashA), true);
  assert.equal(await verifyPassword(sampleInput, hashB), true);
});

test('verifyPassword rejects wrong input, tampered hash, and malformed values', async () => {
  const sampleInput = 'Correct#Input99';
  const stored = await hashPassword(sampleInput);

  assert.equal(await verifyPassword('Wrong#Input99', stored), false);
  assert.equal(await verifyPassword('', stored), false);
  assert.equal(await verifyPassword(null, stored), false);
  assert.equal(await verifyPassword(sampleInput, ''), false);
  assert.equal(await verifyPassword(sampleInput, 'not-a-valid-hash'), false);
  assert.equal(await verifyPassword(sampleInput, 'scrypt$bad$8$1$aa$bb'), false);

  // Flip last character of stored hash
  const lastChar = stored.slice(-1);
  const tampered = stored.slice(0, -1) + (lastChar === 'a' ? 'b' : 'a');
  assert.equal(await verifyPassword(sampleInput, tampered), false);
});

test('hashPassword rejects empty or non-string inputs', async () => {
  await assert.rejects(() => hashPassword(''), TypeError);
  await assert.rejects(() => hashPassword(null), TypeError);
  await assert.rejects(() => hashPassword(12345), TypeError);
});

test('generateTemporaryPassword produces strong random passwords with all char classes', () => {
  const temp1 = generateTemporaryPassword(14);
  const temp2 = generateTemporaryPassword(14);

  assert.equal(temp1.length, 14);
  assert.notEqual(temp1, temp2);
  assert.match(temp1, /[A-Z]/, 'Must contain uppercase');
  assert.match(temp1, /[a-z]/, 'Must contain lowercase');
  assert.match(temp1, /[0-9]/, 'Must contain digit');
  assert.match(temp1, /[@#$%&*!?]/, 'Must contain symbol');
});
