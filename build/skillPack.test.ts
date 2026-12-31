import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import { expect, it } from 'vitest'
import { installedSkills, SKILLS_UPDATED } from '../src/lib/skills'
import { PACK, skillArchives, skillNames } from './skillPack'

/** Reads the first files of an archive, up to its directory. */
function unzip(file: Buffer): Record<string, string> {
  const found: Record<string, string> = {}
  let at = 0
  while (file.readUInt32LE(at) === 0x04034b50) {
    const size = file.readUInt32LE(at + 18)
    const start = at + 30 + file.readUInt16LE(at + 26)
    const name = file.toString('ascii', at + 30, start)
    found[name] = inflateRawSync(file.subarray(start, start + size)).toString('utf8')
    at = start + size
  }
  return found
}

it('packs each skill in a folder of its own name', () => {
  const archives = skillArchives()
  for (const name of skillNames()) {
    const files = unzip(archives[`${name}.zip`]!)
    expect(Object.keys(files)).toEqual([`${name}/SKILL.md`])
    expect(files[`${name}/SKILL.md`]).toContain(`name: ${name}\n`)
  }
  expect(Object.keys(unzip(archives[`${PACK}.zip`]!))).toEqual([
    `${PACK}/README.md`,
    ...skillNames().map((name) => `${PACK}/${name}/SKILL.md`),
  ])
})

it('keeps within what Gemini and Claude accept', () => {
  for (const name of skillNames()) {
    const text = readFileSync(`skills/${name}/SKILL.md`, 'utf8')
    expect(name).toMatch(/^[a-z0-9-]{1,64}$/)
    expect(/^description: (.+)$/m.exec(text)![1]!.length).toBeLessThanOrEqual(1024)
  }
})

it('offers every skill in the guide, with the date of the last change', () => {
  expect(installedSkills.map((skill) => skill.name).sort()).toEqual(skillNames().sort())
  const latest = /^\| (\d{4}-\d\d-\d\d) \|/m.exec(readFileSync('skills/README.md', 'utf8'))![1]
  expect(SKILLS_UPDATED).toBe(latest)
})
