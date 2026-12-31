import fs from 'node:fs';

// Open once. Inspect the same descriptor that supplies the bytes, and never
// read past the approved length even if the producer keeps writing.
export function readLiveFile(file, limit, validate) {
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
  const fd = fs.openSync(file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  try {
    const info = fs.fstatSync(fd);
    if (!info.isFile() || info.nlink !== 1) throw Error('Invalid 2D Live file.');
    if (info.size > limit) throw Object.assign(Error('Invalid or oversized 2D Live file.'), { code: 'EFBIG' });
    validate?.(info);
    const bytes = Buffer.alloc(info.size);
    for (let offset = 0; offset < bytes.length;) {
      const count = fs.readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (!count) throw Error('Incomplete 2D Live file.');
      offset += count;
    }
    return bytes;
  } finally {
    fs.closeSync(fd);
  }
}
