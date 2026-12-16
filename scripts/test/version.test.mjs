// Runs scripts/release/version.sh and checks each form against the table in
// DEPLOYMENT.md, and that it refuses anything that isn't a date tag.
//
//   pnpm test:scripts
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const script = fileURLToPath(new URL('../release/version.sh', import.meta.url))
const run = (...args) =>
  spawnSync('bash', [script, ...args], { encoding: 'utf8' })

test('gives each form of the version for a date tag', () => {
  for (const [tag, code, semver] of [
    ['2026.01.01', '1', '26.1.101'],
    ['2026.12.16', '34901', '26.12.1601'],
    ['2026.12.16.2', '34902', '26.12.1602'],
    ['2027.03.05.10', '42810', '27.3.510'],
  ]) {
    assert.equal(run(tag).stdout.trim(), code, `${tag}'s code, by default`)
    assert.equal(run(tag, 'code').stdout.trim(), code, `${tag}'s code`)
    assert.equal(run(tag, 'semver').stdout.trim(), semver, `${tag}'s semver`)
  }
})

test("keeps every release's code above the one before", () => {
  const codes = ['2026.12.31', '2026.12.31.2', '2027.01.01'].map((tag) =>
    Number(run(tag).stdout),
  )
  assert.deepEqual(
    [...codes].sort((a, b) => a - b),
    codes,
  )
})

test("keeps the semver inside the MSI's limits of 255.255.65535", () => {
  const [major, minor, patch] = run('2026.12.31.99', 'semver')
    .stdout.trim()
    .split('.')
    .map(Number)
  assert.ok(major <= 255 && minor <= 255 && patch <= 65535)
})

test("refuses what isn't a date tag, or a day that doesn't exist", () => {
  for (const args of [
    ['v0.5.0'],
    ['2026.1.5'],
    ['2026.12.16.100'],
    ['2026.12.16.0'],
    ['2026.02.30', 'semver'],
    ['2026.12.16', 'build'],
  ]) {
    const result = run(...args)
    assert.notEqual(result.status, 0, `${args.join(' ')} refused`)
    assert.equal(result.stdout, '', `nothing printed for ${args.join(' ')}`)
  }
})
