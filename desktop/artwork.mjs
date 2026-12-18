import sharp from 'sharp'
import { mkdir, readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'

const folder = 'tmp/mac'
await mkdir(folder + '/FrameWork.iconset', { recursive: true })
const icon = await readFile('desktop/app-icon.svg')
for (const point of [16, 32, 128, 256, 512]) {
  for (const scale of [1, 2]) {
    const file = folder + '/FrameWork.iconset/icon_' + point + 'x' + point + (scale === 2 ? '@2x' : '') + '.png'
    await sharp(icon)
      .resize(point * scale)
      .png()
      .toFile(file)
  }
}
if (process.platform === 'darwin')
  execFileSync('iconutil', ['-c', 'icns', folder + '/FrameWork.iconset', '-o', folder + '/FrameWork.icns'])

const cover = await sharp('public/film/eclipse.webp').resize(1300, 312, { position: 'centre' }).png().toBuffer()
const title = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1300" height="312" viewBox="0 0 650 156">' +
    '<defs><linearGradient id="shade"><stop stop-color="#13111f"/><stop offset=".42" stop-color="#171522" stop-opacity=".8"/><stop offset="1" stop-color="#1a1731" stop-opacity=".04"/></linearGradient></defs>' +
    '<path d="M0 0h650v156H0z" fill="url(#shade)"/>' +
    '<g transform="translate(38 41) scale(1.22)"><path d="M3 9.2C3 7.8 3.8 6.7 5.2 6.3L27 1v6.8L3 14z" fill="#dccaff"/><path d="M3 16.9 24.4 11.4v6.7L3 23.6z" fill="#b194ff"/><path d="M3 26.5 12.8 24v4.1c0 1-.6 1.7-1.6 2L3 32z" fill="#926cf5"/></g>' +
    '<g font-family="Helvetica Neue,Arial,sans-serif"><text x="85" y="73" font-size="33" font-weight="bold" fill="white" letter-spacing="-.8">FrameWork</text>' +
    '<text x="42" y="109" font-size="15" fill="#e0daee">Drag FrameWork to Applications to install.</text></g></svg>',
)
const art = await sharp(cover)
  .composite([{ input: title }])
  .png()
  .toBuffer()
const base = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 650 410" width="1300" height="820">' +
    '<rect width="650" height="410" fill="#eae8f3"/>' +
    '<path d="M279 267H371M353 249L371 267L353 285" stroke="#8765d9" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>',
)
const backing = await sharp(base)
  .composite([{ input: art, top: 0, left: 0 }])
  .png()
  .toBuffer()
await sharp(backing)
  .png()
  .toFile(folder + '/install@2x.png')
await sharp(backing)
  .resize(650, 410)
  .png()
  .toFile(folder + '/install.png')
