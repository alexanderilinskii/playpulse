import { build } from 'esbuild'
import { mkdir, cp, readFile } from 'node:fs/promises'
const client = await build({
  entryPoints: ['web/app.js'],
  bundle: true,
  format: 'esm',
  write: false,
  minify: true,
})
await build({
  entryPoints: ['worker/index.js'],
  bundle: true,
  format: 'esm',
  outfile: 'dist/server/index.js',
  loader: { '.html': 'text', '.css': 'text' },
  plugins: [
    {
      name: 'client',
      setup(b) {
        b.onResolve({ filter: /models[.]js[?]raw$/ }, () => ({ path: 'models', namespace: 'raw' }))
        b.onLoad({ filter: /.*/, namespace: 'raw' }, async () => ({
          contents: await readFile('web/models.js', 'utf8'),
          loader: 'text',
        }))
        b.onResolve({ filter: /^playpulse:client$/ }, () => ({ path: 'app', namespace: 'web' }))
        b.onLoad({ filter: /.*/, namespace: 'web' }, () => ({
          contents: client.outputFiles[0].text,
          loader: 'text',
        }))
      },
    },
  ],
})
await mkdir('dist/.openai', { recursive: true })
await cp('.openai/hosting.json', 'dist/.openai/hosting.json')
await cp('drizzle', 'dist/drizzle', { recursive: true })
console.log('Worker built with web assets and migrations')
