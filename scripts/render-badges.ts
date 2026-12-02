import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

function crc(buf: Buffer): Buffer {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let bit = 0; bit < 8; bit += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  const out = Buffer.alloc(4);
  out.writeUInt32BE(~c >>> 0);
  return out;
}

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const name = Buffer.from(type);
  return Buffer.concat([head, name, data, crc(Buffer.concat([name, data]))]);
}

function png(width: number, height: number, rgb: [number, number, number]): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x += 1) {
    row[1 + x * 3] = rgb[0];
    row[2 + x * 3] = rgb[1];
    row[3 + x * 3] = rgb[2];
  }
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

writeFileSync("apps/game/public/badges/0.png", png(512, 512, [245, 250, 255]));
writeFileSync("apps/game/public/badges/1.png", png(512, 512, [127, 216, 245]));
writeFileSync("apps/game/public/badges/2.png", png(512, 512, [245, 185, 66]));
writeFileSync("apps/game/public/logo-1024.png", png(1024, 1024, [27, 42, 74]));
console.log("badges rendered");
