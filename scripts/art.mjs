// Draw the demo jackets and the home-screen icons from vector primitives.
import { mkdir, writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import { baseBooks, baseCovers } from '../lib/catalog.ts'

const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <title>Ex Libris</title>
  <rect width="512" height="512" fill="#103d36"/>
  <path fill="#f2be6d" d="M256 91Q260 145 303 149Q260 154 256 204Q252 154 209 149Q252 145 256 91Z"/>
  <g fill="#fff1d5">
    <path d="M100 170Q177 155 245 224V362Q175 300 100 310Z"/>
    <path d="M412 170Q335 155 267 224V362Q337 300 412 310Z"/>
  </g>
  <path d="M87 335Q169 313 247 386H265Q343 313 425 335" stroke="#f2be6d" stroke-width="13" stroke-linecap="round" fill="none"/>
</svg>\n`
await writeFile('public/icon.svg', icon)
for (const [name, size] of [['apple-touch-icon',180], ['icon-192',192], ['icon-512',512], ['icon-maskable',512]]) {
  await sharp(Buffer.from(icon)).resize(size).png().toFile(`public/${name}.png`)
}

const xml = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const repeat = (count, draw) => Array.from({length:count}, (_, i) => draw(i)).join('\n')
const spin = (n, content) => repeat(n, i => `<g transform="rotate(${i * 360 / n})">${content}</g>`)
const star = 'M0 -28Q2 -2 23 0Q2 2 0 28Q-2 2 -23 0Q-2 -2 0 -28Z'
const ring = (r, stroke, weight = 2) => `<circle r="${r}" stroke="${stroke}" stroke-width="${weight}" fill="none"/>`

function plate(i, bg, ink, accent) {
  const petals = 7 + i % 6
  const sun = `<circle cx="${i % 2 ? -52 : 52}" cy="-55" r="74" fill="${accent}"/>`
  const stars = `<path d="${star}" fill="${ink}" transform="translate(-84 -84) scale(.6)"/>
    <path d="${star}" fill="${ink}" transform="translate(98 -24) scale(.38)"/>`
  switch ([0,5,4,2,3,1,4,0,1,5,2,3,0,4,1,2,5,3,1,3,0,2,4,5][i] ?? i % 6) {
    case 0: // Rosette
      return spin(petals, `<ellipse cy="-78" rx="31" ry="82" fill="none" stroke="${ink}" stroke-width="3"/>
        <path d="M0 -134Q-30 -85 0 -40Q30 -85 0 -134" fill="${accent}"/>`) +
        `<circle r="34" fill="${bg}" stroke="${ink}" stroke-width="3"/><path fill="${ink}" d="${star}"/>`
    case 1: // Mountains
      return sun + stars + `<path d="M-170 66L-70 -72L10 15L85 -47L182 58V174H-170Z" fill="${ink}"/>
        <path d="M-155 65L-70 -72L-18 73Z M20 117L85 -47L156 124Z" fill="${bg}" opacity=".33"/>` +
        repeat(10, j => `<path d="M-172 ${110+j*10}L8 ${32+j*10}L172 ${93+j*10}" stroke="${bg}" stroke-width="3" fill="none"/>`)
    case 2: // Cut gem
      return spin(8, `<path fill="${accent}" d="M0 -158L31 -76L0 -36Z"/>
        <path fill="${ink}" d="M0 -158L-31 -76L0 -36Z"/>`) +
        spin(8, `<path transform="rotate(22.5) translate(0 -128) scale(.55)" d="${star}" fill="${ink}"/>`) + ring(26,ink,4)
    case 3: // Tidal lines
      return sun + stars + repeat(15, j => `<path d="M-172 ${24+j*12}Q-100 ${-48+j*15} 0 ${24+j*12}T172 ${24+j*12}V210H-172Z"
        fill="${bg}" stroke="${j%3===2 ? accent : ink}" stroke-width="4"/>`)
    case 4: // Planetary orbits
      return spin(5, `<ellipse rx="156" ry="${50+i%4*8}" fill="none" stroke="${ink}" stroke-width="2.2"/>
        <circle cx="-156" r="7" fill="${accent}"/>`) +
        `<circle r="34" fill="${accent}"/><path d="${star}" fill="${bg}"/>`
    case 5: // Leaves around a flower
      return spin(3, `<path d="M0 0Q-5 -66 32 -138" fill="none" stroke="${ink}" stroke-width="4"/>
        <path d="M11 -77Q-42 -95 -26 -145Q10 -128 11 -77M7 -46Q36 -111 82 -88Q51 -47 7 -46" fill="${ink}"/>
        <circle cx="31" cy="-136" r="16" fill="${accent}"/>`) +
        `<circle r="44" fill="${bg}"/>` + spin(8, `<ellipse cy="-23" rx="7" ry="18" fill="${accent}"/>`) +
        `<circle r="9" fill="${ink}"/>`
  }
}

function drawJacket([author, title], {lines, sp}, i) {
  const [paper, ink, accent] = sp.slice(0,3).map(s => '#' + s)
  const size = Math.min(lines.length === 3 ? 61 : 84, Math.floor(817 / Math.max(...lines.map(s => s.length))))
  const byline = author.toUpperCase()
  const font = Math.min(32, Math.floor(585 / byline.length))
  const labels = lines.map((line,j) => {
    const y = 193 + (j - (lines.length-1)/2) * size * 1.04 + size*.32
    return `<text y="${y.toFixed(1)}" font-size="${size}">${xml(line)}</text>`
  }).join('\n')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" viewBox="0 0 600 900">
<title>${xml(title)} by ${xml(author)}</title>
<defs><clipPath id="medallion"><circle r="166"/></clipPath></defs>
<rect width="600" height="900" fill="${paper}"/>
<g fill="none" stroke="${accent}">
  <rect x="20" y="20" width="560" height="860" stroke-width="3"/>
  <rect x="28" y="28" width="544" height="844"/>
  <path d="M104 69H190M410 69H496M112 817H488" stroke-width="2"/>
</g>
<g transform="translate(300 0)" fill="${ink}" text-anchor="middle" font-family="Georgia, serif">
  <text y="76" font-size="19" letter-spacing="6">EX LIBRIS</text>
  ${labels}
  <g transform="translate(0 511)">
    ${ring(177,accent,3)}${ring(168,ink,1.5)}
    <g clip-path="url(#medallion)">${plate(i,paper,ink,accent)}</g>
  </g>
  <text y="777" font-size="${font}" letter-spacing="2">${xml(byline)}</text>
  <text y="853" fill="${ink}" font-size="19" letter-spacing="4">${String(i+1).padStart(2,'0')}</text>
</g>
</svg>\n`
}

await mkdir('public/covers', {recursive:true})
for (const [i, cover] of baseCovers.entries()) {
  await writeFile('public' + cover.pic, drawJacket(baseBooks[i], cover, i))
}
