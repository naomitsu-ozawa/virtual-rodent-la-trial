import { describe, expect, it } from 'vitest';
import { ESLint } from 'eslint';
import { fileURLToPath } from 'node:url';

// Stage 8: a name read in docs/vr-view.js must be visible where it is read. The dedicated-section tick of the parts read the part-resources variable of a later block (not in scope there: a
// ReferenceError the moment a dedicated section is on the body); the hooks declared at the top of the session (partBakeOn, partBakeMade) are what that code reads now.
// This test EXECUTES the repo's own linter (ESLint, eslint.config.js: no-undef, no-redeclare, ...) on the real source file; it matches no text of vr-view.js, so it fails on any such read, not only this one.
const root = fileURLToPath(new URL('../../', import.meta.url));

describe('docs/vr-view.js: no read of a name outside its scope (ESLint no-undef and the other rules of eslint.config.js)', () => {
  it('has no lint error', async () => {
    const eslint = new ESLint({ cwd: root });
    const [res] = await eslint.lintFiles(['docs/vr-view.js']);
    const msgs = res.messages.map((m) => `${m.line}:${m.column} ${m.ruleId} ${m.message}`);
    expect(msgs).toEqual([]);
  }, 60000);
});
