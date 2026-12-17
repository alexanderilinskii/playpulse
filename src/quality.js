import cases from '../sample/eval.json' with { type: 'json' }
import { detect } from './signals.js'

// The original generic technical-error and frame-drop expressions, frozen for comparison.
function baseline(text) {
  return (
    !/no (bugs|crashes|issues)|без баг/i.test(text) &&
    /\b(crash(es|ing)?|bugs?|buggy|glitches|broken|freezes)\b|вылет|баг[иа]|frame (rate )?drops|stutter|performance (dips|issues)|просадк/i.test(
      text,
    )
  )
}
export function evaluate(split = 'check') {
  const trials = cases
    .filter((t) => t.split === split)
    .map((t) => ({
      ...t,
      old: baseline(t.text),
      first: [...detect(t.text, { firstPass: true }).keys()],
      actual: [...detect(t.text).keys()],
    }))
  const score = (key) => {
    let tp = 0,
      fp = 0,
      fn = 0,
      tn = 0
    for (const t of trials) {
      const pred = key === 'old' ? t.old : t[key].length > 0
      if (t.expected.length) pred ? tp++ : fn++
      else pred ? fp++ : tn++
    }
    const ratio = (a, b) => (b ? a / b : null)
    return {
      tp,
      fp,
      fn,
      tn,
      precision: ratio(tp, tp + fp),
      recall: ratio(tp, tp + fn),
      f1: ratio(2 * tp, 2 * tp + fp + fn),
    }
  }
  const same = (t) => [...t.actual].sort().join() === [...t.expected].sort().join()
  return {
    trials,
    before: score('old'),
    initial: score('first'),
    now: score('actual'),
    correct: trials.filter(same).length,
  }
}
