import { readdir, mkdir, rm } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import sharp from 'sharp'

const output = 'src/generated-wall'
await rm(output, { recursive: true, force: true })
await mkdir(output)
sharp.concurrency(1)
sharp.cache(false)
const files = (await readdir('src/photos', { withFileTypes: true }))
  .filter(entry => entry.isFile() && /\.(png|jpe?g|webp|gif)$/i.test(entry.name))
let count = 0
for (const { name } of files) {
  const id = createHash('sha256').update(name).digest('hex')
  const target = output + '/' + id + '.webp'
  // Serialize large camera files to limit peak memory on the small VPS.
  try {
    const input = sharp('src/photos/' + name)
    const { pages } = await input.metadata()
    const image = pages > 1 ? sharp('src/photos/' + name, { animated: true }) : input.rotate()
    await image.resize(700, 700, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 }).toFile(target)
    count++
  } catch (error) {
    if (error.code || !/corrupt|unsupported image|invalid image|premature end/i.test(error.message)) throw error
    console.warn('跳过损坏图片', name)
    await rm(target, { force: true })
  }
}
if (files.length && !count) throw Error('No usable photos')
