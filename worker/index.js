import models from '../web/models.js?raw'
import { api } from '../src/api.js'
import sample from '../sample/catalog.json'
import html from '../web/index.html'
import script from 'playpulse:client'
import css from '../web/main.css'

export default {
  async fetch(req, env, ctx) {
    try {
      const path = new URL(req.url).pathname
      if (path.startsWith('/api/')) return await api(req, env, ctx, sample)
      const resource = {
        '/': [html, 'text/html'],
        '/models.js': [models, 'application/javascript'],
        '/app.js': [script, 'application/javascript'],
        '/main.css': [css, 'text/css'],
      }[path]
      if (!resource) return new Response('404', { status: 404 })
      return new Response(resource[0], {
        headers: {
          'Content-Type': resource[1] + '; charset=UTF-8',
          'Content-Security-Policy':
            path === '/models.js'
              ? "default-src 'none'; script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net blob:; worker-src 'self' blob:; connect-src 'self' https://cdn.jsdelivr.net https://huggingface.co https://*.huggingface.co https://*.hf.co blob: data:"
              : "media-src 'self' https://raw.githubusercontent.com; default-src 'self'; img-src 'self' data: https://www.metacritic.com https://assets-jpcust.jwpsrv.com; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'",
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
          'Cache-Control': 'no-cache',
        },
      })
    } catch (error) {
      console.error(error.message)
      return Response.json({ error: 'Не удалось выполнить запрос' }, { status: 500 })
    }
  },
}
