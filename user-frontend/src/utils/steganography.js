/**
 * Browser LSB steganography with AES password protection.
 * Compatible with backend/src/utils/steganography.js
 */

const MAGIC = new TextEncoder().encode('GPS1');
const SALT_LEN = 16;
const IV_LEN = 16;
const KEY_LEN = 32;
const PBKDF2_ITERATIONS = 100000;

async function deriveKey(password, salt) {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    baseKey,
    KEY_LEN * 8
  );
  return crypto.subtle.importKey('raw', bits, { name: 'AES-CBC' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

async function encryptPayload(plainText, password) {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LEN));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LEN));
  const key = await deriveKey(password, salt);
  const enc = new TextEncoder();
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, key, enc.encode(plainText))
  );
  const out = new Uint8Array(SALT_LEN + IV_LEN + encrypted.length);
  out.set(salt, 0);
  out.set(iv, SALT_LEN);
  out.set(encrypted, SALT_LEN + IV_LEN);
  return out;
}

async function decryptPayload(cipherBlob, password) {
  const salt = cipherBlob.subarray(0, SALT_LEN);
  const iv = cipherBlob.subarray(SALT_LEN, SALT_LEN + IV_LEN);
  const data = cipherBlob.subarray(SALT_LEN + IV_LEN);
  const key = await deriveKey(password, salt);
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, key, data);
  return new TextDecoder().decode(decrypted);
}

function bytesToBits(bytes) {
  const bits = [];
  for (let i = 0; i < bytes.length; i++) {
    for (let b = 7; b >= 0; b--) {
      bits.push((bytes[i] >> b) & 1);
    }
  }
  return bits;
}

function bitsToBytes(bits) {
  const bytes = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < bytes.length; i++) {
    let val = 0;
    for (let b = 0; b < 8; b++) {
      val = (val << 1) | bits[i * 8 + b];
    }
    bytes[i] = val;
  }
  return bytes;
}

function embedBits(imageData, bits) {
  const { data, width, height } = imageData;
  const capacity = width * height;
  if (bits.length > capacity) {
    throw new Error(`Payload too large for image (${bits.length} bits > ${capacity})`);
  }
  for (let i = 0; i < bits.length; i++) {
    const idx = i * 4;
    data[idx] = (data[idx] & 0xfe) | bits[i];
  }
}

function extractBits(imageData, bitCount) {
  const { data } = imageData;
  const bits = [];
  for (let i = 0; i < bitCount; i++) {
    bits.push(data[i * 4] & 1);
  }
  return bits;
}

/**
 * Draw lat/lng text in the bottom-right corner of the canvas.
 */
export function drawCoordinatesOverlay(canvas, latitude, longitude, capturedAt) {
  const ctx = canvas.getContext('2d');
  const lat = Number(latitude).toFixed(6);
  const lng = Number(longitude).toFixed(6);
  const time = new Date(capturedAt).toLocaleString();
  const lines = [`Lat: ${lat}`, `Lng: ${lng}`, time];

  const fontSize = Math.max(14, Math.floor(canvas.width * 0.028));
  ctx.font = `bold ${fontSize}px Consolas, Monaco, monospace`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';

  const padding = fontSize * 0.6;
  const lineHeight = fontSize * 1.35;
  let maxWidth = 0;
  lines.forEach((line) => {
    maxWidth = Math.max(maxWidth, ctx.measureText(line).width);
  });

  const boxW = maxWidth + padding * 2;
  const boxH = lineHeight * lines.length + padding;
  const x = canvas.width - padding;
  const y = canvas.height - padding;
  const boxX = canvas.width - boxW - padding * 0.3;
  const boxY = canvas.height - boxH - padding * 0.3;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.fillRect(boxX, boxY, boxW, boxH);

  ctx.fillStyle = '#00ff88';
  lines.forEach((line, i) => {
    const ly = y - (lines.length - 1 - i) * lineHeight;
    ctx.fillText(line, x, ly);
  });
}

/**
 * Encode GPS payload into canvas ImageData with password, return PNG Blob.
 * Call AFTER drawing the visible coordinate overlay.
 */
export async function encodeStegoOnCanvas(canvas, payloadObj, password) {
  const ctx = canvas.getContext('2d');
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

  const plain = JSON.stringify(payloadObj);
  const encrypted = await encryptPayload(plain, password);

  const lenBuf = new Uint8Array(4);
  new DataView(lenBuf.buffer).setUint32(0, encrypted.length, false);

  const full = new Uint8Array(MAGIC.length + 4 + encrypted.length);
  full.set(MAGIC, 0);
  full.set(lenBuf, MAGIC.length);
  full.set(encrypted, MAGIC.length + 4);

  embedBits(imageData, bytesToBits(full));
  ctx.putImageData(imageData, 0, 0);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Failed to export PNG'));
        else resolve(blob);
      },
      'image/png',
      1
    );
  });
}

/** Decode stego payload from an ImageBitmap / HTMLImageElement / canvas */
export async function decodeStegoFromImageSource(source, password) {
  const canvas = document.createElement('canvas');
  const w = source.naturalWidth || source.width;
  const h = source.naturalHeight || source.height;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, 0, 0);
  const imageData = ctx.getImageData(0, 0, w, h);

  const headerBits = extractBits(imageData, 64);
  const header = bitsToBytes(headerBits);

  const magicOk =
    header[0] === MAGIC[0] &&
    header[1] === MAGIC[1] &&
    header[2] === MAGIC[2] &&
    header[3] === MAGIC[3];
  if (!magicOk) {
    throw new Error('No GPS steganography data found in this image');
  }

  const payloadLen = new DataView(header.buffer).getUint32(4, false);
  if (payloadLen <= 0 || payloadLen > 100000) {
    throw new Error('Invalid steganography payload length');
  }

  const totalBits = (8 + payloadLen) * 8;
  const allBits = extractBits(imageData, totalBits);
  const allBytes = bitsToBytes(allBits);
  const encrypted = allBytes.subarray(8, 8 + payloadLen);

  try {
    const plain = await decryptPayload(encrypted, password);
    return JSON.parse(plain);
  } catch {
    throw new Error('Wrong steganography password or corrupted data');
  }
}
