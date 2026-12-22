import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import sharp from 'sharp'

const frontend = new URL('../frontend/', import.meta.url)
const logo = await readFile(new URL('src/brand.svg', frontend), 'utf8')

// Use the favicon artwork for all launchers. Leave a safe margin for circular masks.
for (const [name, size, padding] of [['192',192,0], ['512',512,0], ['180',180,0], ['maskable-512',512,38]]) {
  const edge = size - 2 * padding
  const svg = logo.replace('<svg ', '<svg width="'+edge*3+'" height="'+edge*3+'" ')
  const image = sharp(Buffer.from(svg)).resize(edge, edge)
  if (padding || size === 180) image.flatten({background:'#fff1a2'})
  if (padding) image.extend({top:padding,bottom:padding,left:padding,right:padding,background:'#fff1a2'})
  await image.png().toFile(fileURLToPath(new URL('public/icon-'+name+'.png', frontend)))
}
