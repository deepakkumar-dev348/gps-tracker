/**
 * Quick self-test for encode/decode roundtrip.
 * Run: node src/utils/test-stego.js
 */
const { PNG } = require('pngjs');
const { encodeToPngBuffer, decodeFromPngBuffer } = require('./steganography');

const png = new PNG({ width: 64, height: 64 });
for (let i = 0; i < png.data.length; i += 4) {
  png.data[i] = 120;
  png.data[i + 1] = 80;
  png.data[i + 2] = 40;
  png.data[i + 3] = 255;
}
const buf = PNG.sync.write(png);

const payload = {
  latitude: 28.6139,
  longitude: 77.209,
  accuracy: 12.5,
  capturedAt: new Date().toISOString(),
  userId: 'test-user',
};

const password = 'secret123';
const encoded = encodeToPngBuffer(buf, payload, password);
const decoded = decodeFromPngBuffer(encoded, password);

console.log('Decoded:', decoded);
if (decoded.latitude !== payload.latitude || decoded.longitude !== payload.longitude) {
  console.error('FAIL');
  process.exit(1);
}
console.log('PASS: steganography roundtrip OK');
