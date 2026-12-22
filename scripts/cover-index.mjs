// Run from the project root after revising the bundled covers.
// The detector compares 12 x 18 RGB samples, keyed by versioned asset URL.
import {writeFile} from 'node:fs/promises'
import sharp from 'sharp'
import {baseCovers} from '../lib/catalog.ts'

const samples={}
for(const {pic} of baseCovers) {
  const pathname=new URL(pic,'https://localhost/').pathname
  if(!pathname.startsWith('/covers/')) throw Error('Unrecognised cover path')
  const grid=await sharp('public'+pathname).resize(12,18,{fit:'fill'})
    .removeAlpha().toColourspace('srgb').raw().toBuffer()
  if(grid.length!==12*18*3)throw Error('Unexpected cover dimensions')
  samples[pic]=grid.toString('base64')
}
await writeFile('public/restore/fingerprints.json',JSON.stringify(samples,null,1)+'\n')
