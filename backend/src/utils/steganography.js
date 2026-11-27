/**
 * Password-protected LSB steganography for PNG images.
 * Payload is AES-encrypted with the password, then embedded in image LSBs.
 */
const crypto = require('crypto');
const fs = require('fs');
const { PNG } = require('pngjs');

const MAGIC = Buffer.from('GPS1');
const SALT_LEN = 16;
const IV_LEN = 16;
const KEY_LEN = 32;

function deriveKey(password, salt) {
  return crypto.pbkdf2Sync(password, salt, 100000, KEY_LEN, 'sha256');
}

function encryptPayload(plainText, password) {
  const salt = crypto.randomBytes(SALT_LEN);
  const iv = crypto.randomBytes(IV_LEN);
  const key = deriveKey(password, salt);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  // [salt][iv][encrypted]
  return Buffer.concat([salt, iv, encrypted]);
}

function decryptPayload(cipherBlob, password) {
  const salt = cipherBlob.subarray(0, SALT_LEN);
  const iv = cipherBlob.subarray(SALT_LEN, SALT_LEN + IV_LEN);
  const data = cipherBlob.subarray(SALT_LEN + IV_LEN);
  const key = deriveKey(password, salt);
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

/** Embed bit stream into PNG RGBA LSBs (R channel only for simplicity + capacity). */
function embedBits(png, bits) {
  const { data, width, height } = png;
  const capacity = width * height; // 1 bit per pixel via R LSB
  if (bits.length > capacity) {
    throw new Error(`Payload too large for image (${bits.length} bits > ${capacity} capacity)`);
  }

  for (let i = 0; i < bits.length; i++) {
    const idx = i * 4; // R channel
    data[idx] = (data[idx] & 0xfe) | bits[i];
  }
}

function extractBits(png, bitCount) {
  const { data } = png;
  const bits = [];
  for (let i = 0; i < bitCount; i++) {
    bits.push(data[i * 4] & 1);
  }
  return bits;
}

function bytesToBits(buf) {
  const bits = [];
  for (let i = 0; i < buf.length; i++) {
    for (let b = 7; b >= 0; b--) {
      bits.push((buf[i] >> b) & 1);
    }
  }
  return bits;
}

function bitsToBytes(bits) {
  const bytes = Buffer.alloc(Math.floor(bits.length / 8));
  for (let i = 0; i < bytes.length; i++) {
    let val = 0;
    for (let b = 0; b < 8; b++) {
      val = (val << 1) | bits[i * 8 + b];
    }
    bytes[i] = val;
  }
  return bytes;
}

/**
 * Encode GPS payload into a PNG file with password protection.
 * @returns {Buffer} PNG buffer
 */
function encodeToPngBuffer(pngBuffer, payloadObj, password) {
  const png = PNG.sync.read(pngBuffer);
  const plain = JSON.stringify(payloadObj);
  const encrypted = encryptPayload(plain, password);

  // Header: MAGIC (4) + payload length uint32 BE (4) + encrypted blob
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(encrypted.length, 0);
  const full = Buffer.concat([MAGIC, lenBuf, encrypted]);
  const bits = bytesToBits(full);

  embedBits(png, bits);
  return PNG.sync.write(png);
}

/**
 * Decode password-protected GPS payload from a PNG file.
 */
function decodeFromPngBuffer(pngBuffer, password) {
  const png = PNG.sync.read(pngBuffer);

  // Read header: 8 bytes = 64 bits
  const headerBits = extractBits(png, 64);
  const header = bitsToBytes(headerBits);

  if (!header.subarray(0, 4).equals(MAGIC)) {
    throw new Error('No GPS steganography data found in this image');
  }

  const payloadLen = header.readUInt32BE(4);
  if (payloadLen <= 0 || payloadLen > 100000) {
    throw new Error('Invalid steganography payload length');
  }

  const totalBits = (8 + payloadLen) * 8;
  const allBits = extractBits(png, totalBits);
  const allBytes = bitsToBytes(allBits);
  const encrypted = allBytes.subarray(8, 8 + payloadLen);

  try {
    const plain = decryptPayload(encrypted, password);
    return JSON.parse(plain);
  } catch {
    throw new Error('Wrong steganography password or corrupted data');
  }
}

function encodeFile(inputPath, outputPath, payloadObj, password) {
  const input = fs.readFileSync(inputPath);
  const out = encodeToPngBuffer(input, payloadObj, password);
  fs.writeFileSync(outputPath, out);
  return out;
}

function decodeFile(inputPath, password) {
  const input = fs.readFileSync(inputPath);
  return decodeFromPngBuffer(input, password);
}

module.exports = {
  encodeToPngBuffer,
  decodeFromPngBuffer,
  encodeFile,
  decodeFile,
};
