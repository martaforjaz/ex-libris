import { test } from 'node:test'
import assert from 'node:assert/strict'
import '../public/isbn.js'

const { normalize, scan } = globalThis.BookISBN
const first = '9780306406157'
const second = '9791234567896'

// Encode pixel fixtures with the EAN-13 bit alphabet independently of the reader.
function encode(code) {
  const left = ['0001101', '0011001', '0010011', '0111101', '0100011',
    '0110001', '0101111', '0111011', '0110111', '0001011']
  const right = left.map(bits => bits.replace(/[01]/g, bit => bit === '1' ? '0' : '1'))
  const parity = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
    'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'][code[0]]
  let bits = '101'
  for (let i = 0; i < 6; i++) {
    const digit = code[i + 1]
    bits += parity[i] === 'L' ? left[digit] : [...right[digit]].reverse().join('')
  }
  return bits + '01010' + [...code.slice(7)].map(digit => right[digit]).join('') + '101'
}

function fixture(codes, { angle = 0, inverted = false, scale = 3, shadow = false } = {}) {
  const symbols = codes.map(encode)
  const width = 432, height = 384
  const data = new Uint8ClampedArray(width * height * 4)
  const sin = Math.sin(angle * Math.PI / 180), cos = Math.cos(angle * Math.PI / 180)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = (x - width / 2) * cos + (y - height / 2) * sin
      const v = (y - height / 2) * cos - (x - width / 2) * sin
      const dark = symbols.some((symbol, i) =>
        Math.abs(v - 130 * (i - (symbols.length - 1) / 2)) < 41 &&
        symbol[Math.floor(u / scale + 47.5)] === '1')
      const light = shadow ? (dark ? 20 : 125) + 125 * x / width : (dark ? 12 : 240)
      const offset = 4 * (y * width + x)
      data.fill(inverted ? 255 - light : light, offset, offset + 3)
      data[offset + 3] = 255
    }
  }
  return { width, height, getContext: () => ({ getImageData: () => ({ data }) }) }
}

test('validates both ISBN formats and converts ISBN-10 including X', () => {
  assert.equal(normalize('ISBN 0-306-40615-2'), first)
  assert.equal(normalize('0 8044 2957 x'), '9780804429573')
  assert.equal(normalize('ISBN-13: 978–0–306–40615–7'), first)
  assert.equal(normalize(second), second)
  for (const invalid of ['0000000000', '9780306406156', '0306406151', '4006381333931', 'bad', '', null]) {
    assert.equal(normalize(invalid), '')
  }
})

test('reads both prefixes and rotated, inverted, skewed and shaded barcodes', async () => {
  for (const options of [{}, { angle: 90 }, { angle: 180, inverted: true }, { angle: 270 },
    { angle: 16, scale: 2.45 }, { angle: -32, inverted: true }, { angle: 7, shadow: true }]) {
    assert.equal(await scan(fixture([first], options)), first, JSON.stringify(options))
  }
  assert.equal(await scan(fixture([second])), second)
})

test('declines non-book codes, invalid checksums, blank images and ambiguous results', async () => {
  for (const codes of [[], ['4006381333931'], ['9780306406156'], [first, second]]) {
    assert.equal(await scan(fixture(codes)), '')
  }
  assert.equal(await scan(null), '')
})

test('recovers from moderate optical blur and sensor noise', async () => {
  const image = fixture([first], { angle: 8, shadow: true, scale: 2.36 })
  const { data } = image.getContext('2d').getImageData()
  const pixels = data.slice()
  let seed = 103
  for (let i = 4; i < pixels.length - 4; i += 4) {
    seed = seed * 16807 % 2147483647
    const noise = (seed / 2147483647 - 0.5) * 24
    const blur = (pixels[i - 4] + pixels[i] * 3 + pixels[i + 4]) / 5
    data.fill(blur + noise, i, i + 3)
  }
  assert.equal(await scan(image), first)
})

test('prefers native EAN-13 detection, deduplicates and falls back on failure', async t => {
  const original = globalThis.BarcodeDetector
  t.after(() => {
    if (original) globalThis.BarcodeDetector = original
    else delete globalThis.BarcodeDetector
  })
  let hits = [first, first]
  globalThis.BarcodeDetector = class {
    constructor({ formats }) { assert.deepEqual(formats, ['ean_13']) }
    detect() { return hits.map(rawValue => ({ rawValue })) }
  }
  const image = fixture([second])
  assert.equal(await scan(image), first)
  hits = [first, second]
  assert.equal(await scan(image), '')
  hits = ['9780306406156']
  assert.equal(await scan(image), second)
  globalThis.BarcodeDetector = class { detect() { throw new Error('Unavailable') } }
  assert.equal(await scan(image), second)
})
