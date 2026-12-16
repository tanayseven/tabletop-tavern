import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { GAMES } from './lib/games'
import { menuSections } from './lib/menu-search'

/**
 * The design docs in docs/ are standalone HTML pages -- they open straight from
 * disk, so each carries its own copy of the palette rather than linking
 * app.css. These tests keep those copies honest, and keep one doc per game.
 */

// Read from the project root: under jsdom, `import.meta.url` is an http: URL.
const css = readFileSync('src/app.css', 'utf8')
const DOCS = 'docs'

/** The custom properties declared directly in the block opened by `selector`. */
function declarations(source: string, selector: string) {
  const start = source.indexOf(selector)
  expect(start, `${selector} is missing`).toBeGreaterThan(-1)

  const body = source.slice(start + selector.length)
  return Object.fromEntries(
    [...body.slice(0, body.indexOf('}')).matchAll(/(--[\w-]+):\s*([^;]+);/g)]
      .filter((m) => /^--(tavern|game)-/.test(m[1]))
      .filter((m) => m[2].trim().startsWith('#'))
      .map((m) => [m[1], m[2].trim()]),
  )
}

const LIGHT = declarations(css, ':root {')
const DARK = declarations(css, ":root[data-theme='dark'] {")

const DARK_QUERY = '@media (prefers-color-scheme: dark) {\n'

const pages = readdirSync(DOCS)
  .filter((name) => name.endsWith('.html'))
  .map((name) => [name, readFileSync(`${DOCS}/${name}`, 'utf8')] as const)

describe('design docs', () => {
  // Without this, two parses that both came back empty would compare equal.
  it('reads the whole palette from app.css', () => {
    expect(Object.keys(LIGHT)).toHaveLength(13)
    expect(Object.keys(DARK).sort()).toEqual(Object.keys(LIGHT).sort())
  })

  it('has one page per game in the registry, and nothing else', () => {
    expect(pages.map(([name]) => name).sort()).toEqual(
      [...GAMES.map((game) => `${game.id}.html`), 'index.html'].sort(),
    )
  })

  it('keeps no markdown copies alongside the HTML', () => {
    expect(readdirSync(DOCS).filter((name) => name.endsWith('.md'))).toEqual([])
  })

  it('links every game from the index, in menu order', () => {
    const index = readFileSync(`${DOCS}/index.html`, 'utf8')
    const links = [...index.matchAll(/href="([\w-]+)\.html"/g)].map((m) => m[1])

    expect(links).toEqual(
      menuSections(GAMES, '').flatMap((s) => s.games.map((game) => game.id)),
    )
  })

  describe.each(pages)('%s', (_name, html) => {
    it('carries the light palette from app.css', () => {
      expect(declarations(html, ':root {')).toEqual(LIGHT)
    })

    it('carries the dark palette from app.css', () => {
      const dark = html.slice(html.indexOf(DARK_QUERY) + DARK_QUERY.length)
      expect(declarations(dark, ':root {')).toEqual(DARK)
    })

    // Outside the two palette blocks, a literal colour would ignore dark mode.
    it('uses tokens, not literal colours, everywhere else', () => {
      const withoutPalette = html
        .replace(/:root \{[^}]*\}/, '')
        .replace(/@media \(prefers-color-scheme: dark\) \{[^}]*\}\s*\}/, '')

      expect(withoutPalette).not.toMatch(
        /#[0-9a-fA-F]{3,8}\b(?![\w-])|\b(rgba?|hsla?)\(/,
      )
    })

    // Design docs describe behaviour for readers who don't read code.
    it('contains no code blocks', () => {
      expect(html).not.toMatch(/<(pre|code)\b/)
    })
  })
})
