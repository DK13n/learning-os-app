import { readdirSync, readFileSync } from 'node:fs'
import { crc32, deflateRawSync } from 'node:zlib'
import type { Plugin } from 'vite'

const SOURCE = 'skills'
/** Every skill with the instructions, for people who set up an agent by themselves. */
export const PACK = 'learning-os-skills'

export interface Entry {
  path: string
  data: Buffer
}

/** 1 January 2026 in the format of DOS, so that the same skills always give the same file. */
const DATE = ((2026 - 1980) << 9) | (1 << 5) | 1

/** A plain ZIP file. Names must be ASCII. */
export function zip(entries: Entry[]): Buffer {
  const files: Buffer[] = []
  const directory: Buffer[] = []
  let offset = 0
  for (const { path, data } of entries) {
    const name = Buffer.from(path, 'ascii')
    const packed = deflateRawSync(data)
    // From "version needed" to "extra field length", the same in both headers.
    const common = Buffer.alloc(26)
    common.writeUInt16LE(20, 0)
    common.writeUInt16LE(8, 4)
    common.writeUInt16LE(DATE, 8)
    common.writeUInt32LE(crc32(data), 10)
    common.writeUInt32LE(packed.length, 14)
    common.writeUInt32LE(data.length, 18)
    common.writeUInt16LE(name.length, 22)
    const file = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), common, name, packed])
    const tail = Buffer.alloc(14)
    tail.writeUInt32LE(offset, 10)
    directory.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, tail, name]))
    files.push(file)
    offset += file.length
  }
  const list = Buffer.concat(directory)
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06', 'latin1')
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(list.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...files, list, end])
}

export const skillNames = () =>
  readdirSync(SOURCE, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)

/** The same bytes on every system, whatever line ends Git checked out. */
const text = (path: string) => Buffer.from(readFileSync(path, 'utf8').replace(/\r\n/g, '\n'))
const skillFile = (name: string, folder = ''): Entry => ({
  path: `${folder}${name}/SKILL.md`,
  data: text(`${SOURCE}/${name}/SKILL.md`),
})

/** One ZIP for each skill, as Gemini and Claude take them, and one with everything. */
export function skillArchives(): Record<string, Buffer> {
  const names = skillNames()
  return Object.fromEntries([
    ...names.map((name) => [`${name}.zip`, zip([skillFile(name)])]),
    [
      `${PACK}.zip`,
      zip([
        { path: `${PACK}/README.md`, data: text(`${SOURCE}/README.md`) },
        ...names.map((name) => skillFile(name, `${PACK}/`)),
      ]),
    ],
  ]) as Record<string, Buffer>
}

/** Serves the archives at `/skills/`, always made from the skills in this repository. */
export const skillPack = (): Plugin => ({
  name: 'skill-pack',
  configureServer(server) {
    server.middlewares.use('/skills', (request, response, next) => {
      const file = skillArchives()[request.url?.split('?')[0]?.slice(1) ?? '']
      if (!file) return next()
      response.setHeader('Content-Type', 'application/zip')
      response.end(file)
    })
  },
  generateBundle() {
    for (const [name, source] of Object.entries(skillArchives())) {
      this.emitFile({ type: 'asset', fileName: `skills/${name}`, source })
    }
  },
})
