import { encoder, decoder } from '../src/planner.js'
import { synthesize } from '../src/answer.js'
// Standalone module worker. Only model files and the runtime are downloaded.
// The user's question and decoded audio buffers never leave the device.
self.onmessage = async ({ data }) => {
  try {
    const runtime = await import(
      'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js'
    )
    const { env, pipeline } = runtime
    env.allowLocalModels = false
    env.backends.onnx.wasm.numThreads = 1
    const totals = new Map()
    const opts = {
      device: 'wasm',
      dtype: 'q8',
      progress_callback(p) {
        if (p.status !== 'progress') return
        totals.set(p.file, p.loaded)
        self.postMessage({
          status:
            'Загружено ' + Math.floor([...totals.values()].reduce((a, b) => a + b, 0) / 1048576) + ' МБ',
        })
      },
    }
    if (data.task === 'asr') {
      const run = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-tiny', opts)
      self.postMessage({ status: 'Распознаём речь на устройстве…' })
      const r = await run(data.audio, {
        chunk_length_s: 30,
        stride_length_s: 5,
        language: data.language,
        task: 'transcribe',
        return_timestamps: true,
      })
      const segments = (r.chunks || [])
        .map((c) => ({ sec: Math.floor(c.timestamp[0] || 0), text: c.text.trim() }))
        .filter((s) => s.text)
      self.postMessage({
        segments: segments.length ? segments : r.text.trim() ? [{ sec: 0, text: r.text.trim() }] : [],
      })
    } else {
      const progress = (status) => self.postMessage({ status })
      if (data.task === 'embed') {
        const embed = await encoder(runtime, opts)
        progress('MiniLM кодирует вопрос…')
        self.postMessage({ vector: await embed(data.question) })
        return
      }
      const choose = await decoder(runtime, opts)
      if (data.task === 'qa') {
        progress('Qwen3 проверяет сценарии…')
        self.postMessage({ choice: await choose(data.request) })
      } else {
        const plan = await synthesize(data.question, data.records, choose, progress)
        self.postMessage({ plan })
      }
    }
  } catch {
    self.postMessage({
      error:
        'Модель недоступна. Проверьте доступ к Hugging Face, свободную память и поддержку WebAssembly.',
    })
  }
}
