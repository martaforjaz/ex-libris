// Read book barcodes on device, including browsers without BarcodeDetector.
;(() => {
  'use strict'

  function checkDigit(firstTwelve) {
    let sum = 0
    for (let i = 0; i < 12; i++) sum += Number(firstTwelve[i]) * (i % 2 ? 3 : 1)
    return String((10 - sum % 10) % 10)
  }

  function normalize(value) {
    if (typeof value !== 'string') return ''
    const digits = value.trim().replace(/^ISBN(?:[- ]?1[03](?=\s|:))?\s*:?\s*/i, '')
      .replace(/[\s\u2010-\u2015-]/g, '').toUpperCase()
    if (/^97[89]\d{10}$/.test(digits)) {
      return digits[12] === checkDigit(digits) ? digits : ''
    }
    if (!/^\d{9}[\dX]$/.test(digits)) return ''
    let sum = 0
    for (let i = 0; i < 10; i++) {
      sum += (digits[i] === 'X' ? 10 : Number(digits[i])) * (10 - i)
    }
    if (/^0+$/.test(digits) || sum % 11) return ''
    const prefix = '978' + digits.slice(0, 9)
    return prefix + checkDigit(prefix)
  }

  // An EAN-13 digit is four alternating runs, seven modules in total.
  // The first digit is encoded by left-side parity. Both ISBN prefixes
  // start with 9, giving L G G L G L. G reverses the L run widths.
  const patterns = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112']
    .map(code => Array.from(code, Number))

  function readDigits(runs, start, step, unit) {
    let code = '9'
    for (let i = 0; i < 12; i++) {
      const offset = start + step * ((i < 6 ? 3 : 8) + 4 * i)
      const backwards = i === 1 || i === 2 || i === 4
      const first = backwards ? offset + 3 * step : offset
      const stride = backwards ? -step : step
      const a = runs[first], b = runs[first + stride]
      const c = runs[first + 2 * stride], d = runs[first + 3 * stride]
      const scale = (a + b + c + d) / 7
      if (scale < unit * 0.62 || scale > unit * 1.45) return ''
      let digit = -1, best = 1.25, next = Infinity
      for (let n = 0; n < 10; n++) {
        const p = patterns[n]
        const score = (a / scale - p[0]) ** 2 + (b / scale - p[1]) ** 2 +
          (c / scale - p[2]) ** 2 + (d / scale - p[3]) ** 2
        if (score < best) {
          next = best
          digit = n
          best = score
        } else if (score < next) next = score
      }
      if (digit < 0 || next - best < 0.04) return ''
      if (i === 0 && digit !== 7) return ''
      if (i === 1 && digit !== 8 && digit !== 9) return ''
      code += digit
    }
    return normalize(code)
  }

  function guard(runs, offset, count, unit) {
    let total = 0
    for (let i = 0; i < count; i++) {
      const width = runs[offset + i]
      if (width < unit * 0.33 || width > unit * 1.85) return false
      total += width
    }
    return Math.abs(total / count - unit) < 0.43 * unit
  }

  function findCodes(runs, count, matches) {
    // 59 runs span the complete 95-module symbol, including three guards.
    // Ignore polarity and try both directions for inverted or rotated photos.
    if (count < 59) return
    let width = 0
    for (let i = 0; i < 59; i++) width += runs[i]
    for (let i = 0; i <= count - 59; i++) {
      if (i) width += runs[i + 58] - runs[i - 1]
      const unit = width / 95
      if (unit < 0.96 || (i && runs[i - 1] < 1.5 * unit) ||
          (i + 59 < count && runs[i + 59] < 1.5 * unit)) continue
      if (!guard(runs, i, 3, unit) || !guard(runs, i + 27, 5, unit) ||
          !guard(runs, i + 56, 3, unit)) continue
      const forward = readDigits(runs, i, 1, unit)
      const reverse = readDigits(runs, i + 58, -1, unit)
      if (forward) matches.add(forward)
      if (reverse) matches.add(reverse)
    }
  }

  function fallback(canvas) {
    // Limit pixel memory on phones without mutating the camera preview.
    let { width, height } = canvas
    if (Math.min(width, height) < 2 || Math.max(width, height) < 92) return ''
    const longest = Math.max(width, height)
    if (longest > 2200 && globalThis.document) {
      const copy = document.createElement('canvas')
      copy.width = width = Math.max(1, Math.round(width * 2200 / longest))
      copy.height = height = Math.max(1, Math.round(height * 2200 / longest))
      copy.getContext('2d').drawImage(canvas, 0, 0, width, height)
      canvas = copy
    }
    const rgba = canvas.getContext('2d').getImageData(0, 0, width, height).data
    const gray = new Uint8Array(width * height)
    for (let i = 0; i < gray.length; i++) {
      const j = 4 * i
      gray[i] = (77 * rgba[j] + 150 * rgba[j + 1] + 29 * rgba[j + 2]) >> 8
    }

    const size = Math.max(width, height)
    const line = new Uint8Array(size)
    const sums = new Uint32Array(size + 1)
    const runs = new Float32Array(size)
    const matches = new Set()
    const votes = new Map()

    function inspect(length) {
      let low = 255, high = 0
      for (let i = 0; i < length; i++) {
        const light = line[i]
        if (light < low) low = light
        if (light > high) high = light
        sums[i + 1] = sums[i] + light
      }
      if (high - low < 22) return
      matches.clear()
      // Try flat lighting and local contrast for shadows. Interpolate
      // crossings so narrow bars need not have an integer pixel width.
      const radius = Math.max(16, Math.round(length / 28))
      for (let pass = 0; pass < 2; pass++) {
        let previous = 0, lastEdge = 0, count = 0
        for (let i = 0; i < length; i++) {
          let threshold = (low + high) * 0.5
          if (pass) {
            const left = Math.max(0, i - radius), right = Math.min(length, i + radius + 1)
            threshold = (sums[right] - sums[left]) / (right - left)
          }
          const delta = line[i] - threshold
          if (i && (delta >= 0) !== (previous >= 0)) {
            const edge = i - 0.5 + previous / (previous - delta)
            runs[count++] = edge - lastEdge
            lastEdge = edge
          }
          previous = delta
        }
        runs[count++] = length - lastEdge
        findCodes(runs, count, matches)
      }
      for (const code of matches) votes.set(code, (votes.get(code) || 0) + 1)
    }

    // Four axes and intermediate slopes keep a scan inside even short bars.
    for (const vertical of [false, true]) {
      const across = vertical ? height : width, down = vertical ? width : height
      if (across < 92) continue
      const spacing = Math.max(1, Math.floor(down / 120))
      for (const slope of [0, 0.4142, -0.4142, vertical ? -1 : 1]) {
        const shift = slope * (across - 1)
        const start = Math.floor(Math.min(0, -shift)), end = Math.ceil(down + Math.max(0, -shift))
        for (let origin = start; origin < end; origin += spacing) {
          let length = 0
          for (let x = 0; x < across; x++) {
            const y = Math.round(origin + x * slope)
            if (y >= 0 && y < down) line[length++] = gray[vertical ? x * width + y : y * width + x]
          }
          if (length >= 92) inspect(length)
        }
      }
    }
    // Require corroboration from separate lines and never pick between books.
    const candidates = [...votes].filter(([, count]) => count >= 2)
    return candidates.length === 1 ? candidates[0][0] : ''
  }

  async function scan(canvas) {
    if (!canvas?.width || !canvas?.height) return ''
    if (globalThis.BarcodeDetector) {
      try {
        const detector = new globalThis.BarcodeDetector({ formats: ['ean_13'] })
        const hits = await detector.detect(canvas)
        const codes = new Set(hits.map(hit => normalize(hit.rawValue)).filter(Boolean))
        if (codes.size) return codes.size === 1 ? [...codes][0] : ''
      } catch {
        // Some browsers expose BarcodeDetector without EAN-13 support.
      }
    }
    try { return fallback(canvas) }
    catch { return '' }
  }

  globalThis.BookISBN = { normalize, scan }
})()
