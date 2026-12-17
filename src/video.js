import { extract } from './insights.js'

export async function videoSummary(source, env, reference) {
  const { segments, reason, ...info } = source
  if (reference?.id === info.id && reference?.reject)
    return { state: 'no-match', searched: info.searched }
  if (reference?.id === info.id && reference?.silent) return { ...info, state: 'silent' }
  if (!segments?.length) return { ...info, state: /Blocked|429/i.test(reason) ? 'limited' : info.state }
  const checked = (x) =>
    typeof x?.text === 'string' &&
    x.text.length >= 12 &&
    x.text.length <= 240 &&
    Number.isInteger(x.sec) &&
    segments.some((s) => s.sec === x.sec)
  const pack = (x, method) => ({
    ...info,
    state: 'ready',
    method,
    text: x.text,
    sec: x.sec,
    extra: segments.some((s) => s.sec === x.extra) ? x.extra : null,
  })
  if (reference?.id === info.id && checked(reference)) return pack(reference, 'reference')
  // Sample across the entire video, with preference for first-person observations.
  const speech = segments.filter(
    (s) => /\b(i |we |my |i'm |me |я |мне )/i.test(s.text) || /мне |я думаю/i.test(s.text),
  )
  for (const { text, sec } of speech) {
    const clause = text
      .split(/[.!?]/)
      .find((s) =>
        /\bi (love|like|hate|enjoy|really like|really love|did not enjoy)|мне (не )?нравится/i.test(s),
      )
    if (!clause) continue
    const { pro, con } = extract([{ text: clause }])
    const line = pro?.[0] || con?.[0]
    if (line)
      return pack(
        {
          text: line.replace('Хвалят', 'Автор хвалит').replace('Критикуют', 'Автор критикует'),
          sec,
        },
        'local',
      )
  }
  return { ...info, state: 'silent' }
}
