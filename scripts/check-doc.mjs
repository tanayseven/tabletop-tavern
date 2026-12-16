// Checks one design doc page (or several) against the house rules for docs/.
//
//   node scripts/check-doc.mjs docs/<id>.html [...]
//
// Static checks: the palette, dark and roles blocks match docs/tic-tac-toe.html
// byte for byte; no literal colours outside them; no <pre>/<code>; the required
// sections exist; the inline script parses. Then it loads the page in jsdom,
// clicks every test-case button, and fails on any uncaught error.
import { readFileSync } from 'node:fs'
import { JSDOM, VirtualConsole } from 'jsdom'

const REQUIRED_HEADINGS = [
  'Goal',
  'Scope',
  'Game rules',
  'Interactive mockup',
  'Testing',
  'Open questions',
]

const template = readFileSync('docs/tic-tac-toe.html', 'utf8')
const paletteOf = (html) => {
  const start = html.indexOf('      :root {')
  const end = html.indexOf('      *,')
  return start < 0 || end < 0 ? null : html.slice(start, end)
}
// The template's roles block ends before its first base rule; later pages may
// append roles to it, so compare only up to the template's end of roles.
const templatePalette = paletteOf(template)
const templatePrefix = templatePalette.slice(
  0,
  templatePalette.indexOf('--muted-cell'),
)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const text = (s) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z]+;|&#\d+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
const key = (s) =>
  text(s)
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, '')
    .split(' ')
    .slice(0, 6)
    .join(' ')

// Every item in the "Out of scope" list needs a plan of its own: an <h3> with
// the item's text in the "Out-of-scope plans" section, which comes after
// Testing and before Open questions.
function checkOutOfScopePlans(html) {
  const problems = []
  const list = html.match(/Out of scope[^<]*<\/p>\s*<ul>([\s\S]*?)<\/ul>/)
  if (!list)
    return [
      'could not find the "Out of scope" <ul> (a <p> containing "Out of scope" followed by a <ul>)',
    ]
  const items = [...list[1].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => m[1])
  if (items.length === 1 && /nothing at present/i.test(text(items[0])))
    return []

  const start = html.search(/<h2[^>]*>\s*Out-of-scope plans/)
  if (start < 0) return ['missing <h2> section "Out-of-scope plans"']
  const rest = html.slice(start + 4)
  const section = rest.slice(0, rest.search(/<h2[\s>]/))
  const h3s = [...section.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/g)].map((m) =>
    key(m[1]),
  )
  for (const item of items)
    if (!h3s.includes(key(item)))
      problems.push(
        `"Out-of-scope plans" has no <h3> for the out-of-scope item "${text(item).slice(0, 70)}" (use the item's own wording)`,
      )
  for (const part of ['Behaviour', 'Testing'])
    if (h3s.length && !new RegExp(part).test(section))
      problems.push(`"Out-of-scope plans" entries need a "${part}" part`)

  const order = [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map((m) =>
    text(m[1]),
  )
  const plans = order.findIndex((h) => h.startsWith('Out-of-scope plans'))
  const testing = order.findIndex((h) => h.startsWith('Testing'))
  const open = order.findIndex((h) => h.startsWith('Open questions'))
  if (!(testing < plans && plans < open))
    problems.push(
      '"Out-of-scope plans" must sit after Testing and before Open questions',
    )
  return problems
}

async function check(path) {
  const problems = []
  const html = readFileSync(path, 'utf8')

  const palette = paletteOf(html)
  if (!palette || !palette.startsWith(templatePrefix))
    problems.push(
      'palette/dark/roles blocks differ from docs/tic-tac-toe.html (copy them byte for byte; add new roles after the existing ones)',
    )

  const withoutPalette = html
    .replace(/:root \{[^}]*\}/, '')
    .replace(/@media \(prefers-color-scheme: dark\) \{[^}]*\}\s*\}/, '')
  const literal = withoutPalette.match(
    /#[0-9a-fA-F]{3,8}\b(?![\w-])|\b(rgba?|hsla?)\(/,
  )
  if (literal)
    problems.push(
      `literal colour outside the palette blocks: "${literal[0]}" (use role variables / color-mix)`,
    )

  if (/<(pre|code)\b/.test(html)) problems.push('contains <pre> or <code>')

  const headings = [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map((m) =>
    m[1].replace(/<[^>]+>/g, '').trim(),
  )
  for (const h of REQUIRED_HEADINGS)
    if (!headings.some((x) => x.startsWith(h)))
      problems.push(`missing <h2> section "${h}"`)
  if (!/Out of scope/.test(html)) problems.push('missing "Out of scope" list')
  problems.push(...checkOutOfScopePlans(html))
  if (!/Status:/.test(html)) problems.push('missing Status line')
  if (!/test[ -]cases?/i.test(html)) problems.push('missing "Test cases" panel')

  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  if (scripts.length !== 1)
    problems.push(
      `expected exactly one inline <script>, found ${scripts.length}`,
    )
  for (const [, body] of scripts) {
    try {
      new Function(body)
    } catch (e) {
      problems.push(`script does not parse: ${e.message}`)
    }
  }

  // Run it.
  const errors = []
  const vc = new VirtualConsole()
  vc.on('jsdomError', (e) => errors.push(e.message))
  vc.on('error', (...a) => errors.push(a.join(' ')))
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
    url: 'http://localhost/doc.html',
    beforeParse(window) {
      window.matchMedia ??= () => ({
        matches: false,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
      })
      window.HTMLCanvasElement.prototype.getContext = function () {
        return new Proxy(
          {},
          {
            get: (_, k) =>
              k === 'measureText' ? () => ({ width: 0 }) : () => {},
            set: () => true,
          },
        )
      }
      window.AudioContext = undefined
      window.webkitAudioContext = undefined
      window.scrollTo = () => {}
      window.HTMLElement.prototype.scrollIntoView = () => {}
    },
  })
  await sleep(100)
  const doc = dom.window.document
  const cases = [
    ...doc.querySelectorAll(
      '.cases button, .tests button, [id*="case"] button, [class*="case"] button',
    ),
  ]
  const unique = [...new Set(cases)]
  if (unique.length === 0)
    problems.push('no test-case buttons found in the Test cases panel')
  for (const btn of unique) {
    try {
      btn.click()
    } catch (e) {
      errors.push(
        `clicking "${btn.textContent.trim().slice(0, 60)}": ${e.message}`,
      )
    }
    await sleep(5)
  }
  await sleep(200)
  dom.window.close()
  for (const e of errors.slice(0, 5)) problems.push(`runtime error: ${e}`)

  return { path, caseButtons: unique.length, problems }
}

let failed = false
for (const path of process.argv.slice(2)) {
  const r = await check(path)
  if (r.problems.length) failed = true
  console.log(
    `${r.problems.length ? 'FAIL' : 'OK  '} ${r.path} (${r.caseButtons} case buttons)`,
  )
  for (const p of r.problems) console.log(`     - ${p}`)
}
process.exit(failed ? 1 : 0)
