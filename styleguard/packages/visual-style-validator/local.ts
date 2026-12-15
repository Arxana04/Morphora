import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { z } from 'zod'
import { categories } from '../shared-types/index.ts'
import type { Analysis } from './analysis.ts'
const input = z.strictObject({
  category: z.enum(categories),
  assetHash: z.string().regex(/^[a-f0-9]{64}$/),
  preset: z.string().regex(/^(male|female)_[a-z_]{1,40}$/),
  frames: z
    .array(
      z.strictObject({
        mode: z.enum(['Production', 'Geometry']),
        view: z.string().max(16),
        data: z.string().max(1600000).startsWith('data:image/png;base64,'),
      }),
    )
    .length(12),
})
export async function analyze(root: string, payload: unknown): Promise<Analysis> {
  const data = input.parse(payload)
  const python = path.join(
    root,
    '.vision-env',
    process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python',
  )
  if (!existsSync(python)) throw Error('Local vision environment unavailable. Run npm run setup:vision.')
  return new Promise((resolve, reject) => {
    const proc = spawn(python, ['-B', 'optional/vision/reviewer.py'], {
      cwd: root,
      env: {
        PATH: process.env.PATH,
        PYTHONNOUSERSITE: '1',
        TOKENIZERS_PARALLELISM: 'false',
        OPENBLAS_NUM_THREADS: '1',
      },
    })
    const timer = setTimeout(() => {
      proc.kill('SIGKILL')
      reject(Error('Local vision timeout.'))
    }, 60000)
    let output = ''
    proc.on('error', () => reject(Error('Cannot start local vision. Run npm run setup:vision.')))
    proc.stdin.on('error', () => {})
    proc.stdout.on('data', (chunk) => {
      output += chunk
      if (output.length > 65536) proc.kill('SIGKILL')
    })
    proc.stderr.resume()
    proc.once('close', (code) => {
      clearTimeout(timer)
      if (code !== 0)
        return reject(
          Error('Local inference failed. Verify npm run setup:vision and the category model.'),
        )
      try {
        const result = JSON.parse(output)
        if (result.error) reject(Error(result.error))
        else resolve(result)
      } catch {
        reject(Error('Invalid local inference response.'))
      }
    })
    proc.stdin.end(JSON.stringify(data))
  })
}
// Only the local dashboard may submit bounded image data. Never accept paths,
// instructions, labels or model weights through the HTTP handler.
export function visionEndpoint(root: string) {
  let busy = false
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (req.url !== '/api/styleguard/vision') return next()
    res.setHeader('content-type', 'application/json')
    res.setHeader('cache-control', 'no-store')
    const reply = (status: number, error: string) => {
      res.statusCode = status
      res.end(JSON.stringify({ error }))
    }
    const host = req.headers.host ?? ''
    if (
      req.method !== 'POST' ||
      !/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host) ||
      req.headers.origin !== 'http://' + host ||
      req.headers['content-type'] !== 'application/json' ||
      !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')
    )
      return reply(403, 'Local dashboard requests only.')
    if (busy) return reply(429, 'Another review is running. Please retry.')
    const size = Number(req.headers['content-length'])
    if (!Number.isSafeInteger(size) || size <= 0 || size > 20_000_000)
      return reply(413, 'Image payload too large.')
    busy = true
    try {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk)
      const body = JSON.parse(Buffer.concat(chunks).toString())
      res.end(JSON.stringify(await analyze(root, body)))
    } catch (e) {
      reply(
        422,
        e instanceof SyntaxError || e instanceof z.ZodError
          ? 'Invalid style evidence.'
          : (e as Error).message,
      )
    } finally {
      busy = false
    }
  }
}
