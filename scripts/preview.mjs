// Run with node scripts/preview.mjs to redraw the README illustration.
import { writeFile } from 'node:fs/promises'
import { baseBooks, baseCovers } from '../lib/catalog.ts'

const highlight = 'Charles Dickens'
const width = 1100
const bottom = 308
const margin = 38
const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

// Keep title breaks on whole words and balance the two lines.
function splitTitle(title, available) {
  if (title.length * 8.5 < available) return [title]
  const words = title.split(' ')
  if (words.length === 1) return [title]
  const breaks = words.slice(1).map((_, i) => [
    words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')
  ])
  const longest = lines => Math.max(...lines.map(line => line.length))
  return breaks.sort((a, b) => longest(a) - longest(b))[0]
}

const total = baseCovers.reduce((n, cover) => n + Number(cover.sp[3]), 0)
const scale = (width - 2 * margin) / total
let offset = 0
let first, last

function drawBook([author, title], i) {
  const [paper, ink, accent, size, height] = baseCovers[i].sp
  const x = margin + Math.round(offset * scale)
  offset += Number(size)
  const w = margin + Math.round(offset * scale) - x
  const selected = author === highlight
  if (selected) {
    first ??= x
    last = x + w
  }
  const h = Number(height) + (selected ? 22 : 0)
  const lines = splitTitle(title, h - 54)
  const type = lines.length === 1 ? (title.length > 14 ? 15 : 16) : 14
  const label = lines.map((line, j) => {
    const baseline = (j - (lines.length - 1)/2) * 15 + type * .31
    return `<text y="${baseline.toFixed(1)}">${escape(line)}</text>`
  }).join('')
  const band = `<path d="M3 8H${w-3}M3 11H${w-3}" stroke="#${accent}" stroke-width="1"/>`
  const ornament = [
    '<path d="M0 -8Q1 -1 7 0Q1 1 0 8Q-1 1 -7 0Q-1 -1 0 -8Z"/>',
    '<path d="M0 -6L5 0L0 6L-5 0Z"/>',
    '<circle r="5" fill="none" stroke="currentColor" stroke-width="1.5"/><circle r="1.8"/>'
  ][i % 3]
  return `<g transform="translate(${x} ${bottom - h})">
    <rect width="${w}" height="${h}" rx="3" fill="#${paper}"/>
    ${i%3!==0 ? band : ''}
    <g fill="#${ink}" font-size="${type}" font-weight="bold" transform="translate(${w/2} ${h/2-6}) rotate(-90)">${label}</g>
    <g transform="translate(${w/2} ${h-16})" fill="#${accent}" color="#${accent}">${ornament}</g>
    <rect width="${w}" height="${h}" rx="3" fill="url(#cloth)" stroke="#191810" stroke-opacity=".16"/>
  </g>`
}

if (!baseBooks.length) throw Error('Enable the demo catalog before drawing the preview.')
const books = baseBooks.map(drawBook).join('\n')
const center = (first + last) / 2
const featured = first == null ? '' : `<g transform="translate(${center} 0)">
  <text y="33" fill="#164e41" font-size="23" font-weight="bold">${escape(highlight.split(' ').at(-1))}</text>
  <path d="M-105 25H-57M57 25H105" stroke="#b98a46" stroke-width="1.25"/>
  <path d="M0 42L5 47L0 52L-5 47Z" fill="#aa7937"/>
</g>
<rect x="${first}" y="${bottom+2}" width="${last-first}" height="6" rx="1" fill="#216453"/>`

const poster = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="340" viewBox="0 0 ${width} 340" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif">
<title>Ex Libris demo shelf</title>
<desc>Illustration of the demo books, grouped by author, with the novels of ${escape(highlight)} highlighted.</desc>
<defs>
  <linearGradient id="cloth">
    <stop stop-opacity=".26"/>
    <stop offset=".09" stop-color="#fff" stop-opacity=".13"/>
    <stop offset=".24" stop-color="#fff" stop-opacity=".025"/>
    <stop offset=".83" stop-opacity="0"/>
    <stop offset=".97" stop-opacity=".12"/>
    <stop offset="1" stop-opacity=".34"/>
  </linearGradient>
  <linearGradient id="shelf" x1="0" y1="0" x2="0" y2="1">
    <stop stop-color="#e6dfce"/>
    <stop offset=".72" stop-color="#ded6c2"/>
    <stop offset="1" stop-color="#cdc2aa"/>
  </linearGradient>
  <linearGradient id="shadow" x1="0" y1="0" x2="0" y2="1">
    <stop stop-color="#432c12" stop-opacity=".13"/>
    <stop offset="1" stop-opacity="0"/>
  </linearGradient>
</defs>
<rect width="${width}" height="340" rx="12" fill="#faf8f1"/>
<rect x="30" y="${bottom+9}" width="${width-60}" height="13" fill="url(#shadow)"/>
<rect x="21" y="${bottom}" width="${width-42}" height="10" rx="3" fill="url(#shelf)"/>
${books}
${featured}
</svg>\n`
await writeFile(new URL('../docs/bookshelf.svg', import.meta.url), poster.replace(/[ \t]+$/gm, ''))
