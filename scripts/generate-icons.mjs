import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function renderIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const bg = [0x14, 0x14, 0x13, 0xff]; // #141413 ink
  const border = [0x2a, 0x2a, 0x27, 0xff]; // #2A2A27 rule
  const accent = [0xb9, 0x38, 0x2c, 0xff]; // #B9382C crimson
  const headline = [0xfa, 0xf9, 0xf6, 0xff]; // #FAF9F6 warm paper
  const body = [0x9a, 0x98, 0x90, 0xff]; // #9A9890 muted ink

  const s = (v) => Math.round((v / 512) * size);

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < size; x++) {
      let color = bg;

      // Subtle inset frame
      const m = s(56);
      const t = Math.max(1, s(4));
      if (
        x >= m &&
        x <= size - m &&
        y >= m &&
        y <= size - m &&
        (x < m + t || x > size - m - t || y < m + t || y > size - m - t)
      ) {
        color = border;
      }

      // Editorial crimson category bar
      if (x >= s(112) && x <= s(232) && y >= s(132) && y <= s(148)) {
        color = accent;
      }
      // Two bold headline bars
      if (x >= s(112) && x <= s(400) && y >= s(182) && y <= s(212)) {
        color = headline;
      }
      if (x >= s(112) && x <= s(348) && y >= s(232) && y <= s(262)) {
        color = headline;
      }
      // Three inverted-pyramid body lines
      if (x >= s(112) && x <= s(400) && y >= s(296) && y <= s(308)) {
        color = body;
      }
      if (x >= s(112) && x <= s(368) && y >= s(326) && y <= s(338)) {
        color = body;
      }
      if (x >= s(112) && x <= s(304) && y >= s(356) && y <= s(368)) {
        color = body;
      }

      const px = rowStart + 1 + x * 4;
      raw[px] = color[0];
      raw[px + 1] = color[1];
      raw[px + 2] = color[2];
      raw[px + 3] = color[3];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

const outDir = path.resolve(process.cwd(), "public/icons");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "icon-192.png"), renderIconPng(192));
fs.writeFileSync(path.join(outDir, "icon-512.png"), renderIconPng(512));
console.log("Generated public/icons/icon-192.png and icon-512.png");
