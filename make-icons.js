// Generates simple Krikbuzz icons as PNG (green rounded square with white cricket ball)
const fs = require('fs');
const zlib = require('zlib');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function makePNG(size) {
  // RGBA raw scanlines
  const raw = Buffer.alloc(size * (1 + size * 4));
  const cx = size / 2, cy = size / 2;
  const radius = size * 0.42;

  for (let y = 0; y < size; y++) {
    raw[y * (1 + size * 4)] = 0; // filter type
    for (let x = 0; x < size; x++) {
      const off = y * (1 + size * 4) + 1 + x * 4;
      const dx = x - cx, dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Outer circle (green)
      if (dist <= radius) {
        // White ring
        if (dist >= radius * 0.85 && dist <= radius * 0.95) {
          raw[off] = 255; raw[off+1] = 255; raw[off+2] = 255; raw[off+3] = 255;
        } else {
          raw[off] = 16; raw[off+1] = 185; raw[off+2] = 129; raw[off+3] = 255;
        }
      } else {
        // Background: transparent
        raw[off] = 0; raw[off+1] = 0; raw[off+2] = 0; raw[off+3] = 0;
      }
    }
  }

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

fs.writeFileSync('public/icon-192.png', makePNG(192));
fs.writeFileSync('public/icon-512.png', makePNG(512));
console.log('Icons generated: public/icon-192.png, public/icon-512.png');