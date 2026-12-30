// Mux the lossily encoded canvas frames without resampling the portraits.
export function blinkRecording(frames) {
  const bytes = (n, length) => {
    const b = Buffer.alloc(length)
    b.writeUIntLE(n, 0, length)
    return b
  }
  const chunk = (id, b) => Buffer.concat([Buffer.from(id), bytes(b.length, 4), b, Buffer.alloc(b.length % 2)])
  const size = bytes(399, 3) // 400px review frames
  const payload = Buffer.concat([
    Buffer.from('WEBP'),
    chunk('VP8X', Buffer.concat([bytes(2, 4), size, size])),
    chunk('ANIM', Buffer.alloc(6)),
    ...frames.map((frame, i) => {
      // Chromium may prefix the compressed image with VP8X and ICCP metadata.
      let offset = 12
      while (
        offset < frame.length &&
        !['VP8 ', 'VP8L'].includes(frame.toString('ascii', offset, offset + 4))
      ) {
        const length = frame.readUInt32LE(offset + 4)
        offset += 8 + length + (length % 2)
      }
      if (offset >= frame.length) throw Error('Missing WebP payload')
      return chunk(
        'ANMF',
        Buffer.concat([
          Buffer.alloc(6),
          size,
          size,
          bytes(i === 10 ? 1400 : 20, 3),
          bytes(2, 1),
          frame.subarray(offset),
        ]),
      )
    }),
  ])
  return chunk('RIFF', payload)
}
