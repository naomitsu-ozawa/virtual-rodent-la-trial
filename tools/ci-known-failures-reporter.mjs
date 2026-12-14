import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { relative, sep } from 'node:path'

// Keep the exceptions narrow: exact test names present in the main baseline (PR #51).
// Every test still runs. This reporter only tells CI whether exit code 1 is known-only.
const known = new Set(JSON.parse(readFileSync(new URL('./ci-known-failures.json', import.meta.url), 'utf8')))

export default class CiKnownFailuresReporter {
  onTestRunEnd(modules, unhandledErrors, reason) {
    const remaining = new Set(known)
    const expected = []
    const recovered = []
    const blocking = []
    let ran = 0

    if (reason === 'interrupted') blocking.push('Vitest was interrupted')
    if (unhandledErrors.length) blocking.push(`${unhandledErrors.length} unhandled Vitest error(s)`)

    for (const module of modules) {
      const file = relative(process.cwd(), module.moduleId).split(sep).join('/')
      if (module.errors().length) blocking.push(`${file}: module error`)
      for (const suite of module.children.allSuites()) {
        if (suite.errors().length) blocking.push(`${file} > ${suite.fullName}: suite error`)
      }
      for (const test of module.children.allTests()) {
        const result = test.result()
        const name = `${file} > ${test.fullName}`
        if (result.state === 'passed' || result.state === 'failed') ran++
        if (result.state === 'passed' && known.has(name)) recovered.push(name)
        if (result.state !== 'failed') continue
        if (result.errors?.length === 1 && result.errors[0].name === 'AssertionError' && remaining.delete(name)) {
          expected.push(name)
        } else {
          blocking.push(name)
        }
      }
    }
    if (!ran) blocking.push('No tests completed')
    if (reason === 'failed' && !expected.length && !blocking.length) blocking.push('Unclassified Vitest failure')

    const missing = [...remaining].filter(name => !recovered.includes(name))
    const lines = [
      '### Vitest: known failures and regressions',
      '',
      `Known assertion failures: ${expected.length}; blocking failures: ${blocking.length}.`,
      ...expected.map(name => `- Known: ${name}`),
      ...blocking.map(name => `- Blocking: ${name}`),
      ...recovered.map(name => `- Now passing (remove from the known list): ${name}`),
      ...missing.map(name => `- Not observed (review the known list): ${name}`),
      '',
    ]
    console.log(lines.join('\n'))
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n')
    if (reason === 'failed' && expected.length && !blocking.length && process.env.VRL_KNOWN_ONLY_FILE) {
      writeFileSync(process.env.VRL_KNOWN_ONLY_FILE, 'known-only\n')
    }
  }
}
