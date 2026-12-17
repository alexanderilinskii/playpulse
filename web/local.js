import { videoSummary } from '../src/video.js'
let stop
export function cancelModel() {
  stop?.()
}
function compute(button, output, payload) {
  cancelModel()
  const node = new Worker('/models.js', { type: 'module' })
  const label = button.textContent
  button.textContent = 'Остановить'
  output.textContent = 'Подготовка модели…'
  return new Promise((resolve, reject) => {
    const finish = (err, data) => {
      node.terminate()
      button.textContent = label
      stop = null
      err ? reject(Error(err)) : resolve(data)
    }
    stop = () => finish('Остановлено')
    node.onerror = () => finish('Не удалось запустить модель в этом браузере.')
    node.onmessage = ({ data }) => {
      if (data.status) output.textContent = data.status
      else finish(data.error, data)
    }
    node.postMessage(payload, payload.audio ? [payload.audio.buffer] : [])
  })
}
export function generation(button, output, question, docs) {
  button.onclick = async () => {
    if (stop) {
      stop()
      return
    }
    const records = docs
      .slice(0, 4)
      .map((d, i) => ({
        id: i + 1,
        title: d.game.title,
        platform: d.platform,
        claim: d.text,
        quote: d.quote,
      }))
    try {
      const { index } = await compute(button, output, { question, records })
      const hit = records[index]
      output.textContent = hit
        ? 'Выбор Qwen · [' +
          hit.id +
          '] ' +
          hit.title +
          ' — ' +
          hit.claim +
          (hit.quote ? ' «' + hit.quote + '»' : '')
        : 'Нет подходящих источников.'
    } catch (e) {
      output.textContent = e.message
    }
  }
}

export const whisperPanel =
  '<details class="asr labbox"><summary>Распознать свой фрагмент · Whisper</summary><p>Выберите аудио или видео с разрешением на обработку. До 5 минут и 100 МБ. Файл остаётся в браузере. При первом запуске загружается модель и среда выполнения, около 60 МБ.</p><div class="asr-controls"><input aria-label="Файл с речью" type="file" accept="audio/*,video/*"><select aria-label="Язык речи"><option value="english">Английский</option><option value="russian">Русский</option></select><button class="primary">Распознать</button></div><div class="transcript" role="status"></div></details>'
export function bindWhisper(root) {
  const panel = root.querySelector('.asr')
  if (!panel) return
  const button = panel.querySelector('button'),
    out = panel.querySelector('.transcript')
  button.onclick = async () => {
    if (stop) {
      stop()
      return
    }
    const file = panel.querySelector('input').files[0]
    if (!file || file.size > 100 * 1024 ** 2) {
      out.textContent = 'Выберите файл до 100 МБ.'
      return
    }
    try {
      button.disabled = true
      out.textContent = 'Читаем звуковую дорожку…'
      const decoder = new OfflineAudioContext(1, 1, 16000)
      const buffer = await decoder.decodeAudioData(await file.arrayBuffer()).catch(() => null)
      if (!buffer) throw Error('Браузер не смог прочитать дорожку. Попробуйте WAV или MP3.')
      if (buffer.duration > 300) throw Error('Файл длиннее пяти минут. Выберите короткий фрагмент.')
      const mix = new OfflineAudioContext(1, buffer.length, 16000)
      const source = mix.createBufferSource()
      source.buffer = buffer
      source.connect(mix.destination)
      source.start()
      const audio = (await mix.startRendering()).getChannelData(0).slice()
      if (!panel.isConnected) return
      button.disabled = false
      const { segments } = await compute(button, out, {
        task: 'asr',
        audio,
        language: panel.querySelector('select').value,
      })
      const summary = await videoSummary({ segments }, {})
      out.textContent = segments.length
        ? [
            summary.text || 'Мнение автора в тексте не установлено.',
            ...segments.map(
              (s) => Math.floor(s.sec / 60) + ':' + String(s.sec % 60).padStart(2, '0') + '  ' + s.text,
            ),
          ].join('\n')
        : 'Речь не обнаружена.'
    } catch (e) {
      out.textContent = e.message
    } finally {
      button.disabled = false
    }
  }
}
