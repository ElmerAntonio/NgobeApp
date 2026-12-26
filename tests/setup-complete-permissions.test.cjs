const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const setup = fs.readFileSync(path.resolve(__dirname, '..', 'supabase/setup_complete.sql'), 'utf8');

for (const fn of ['is_superadmin', 'is_maestro_or_admin']) {
  test(`setup_complete deja a authenticated ejecutar ${fn}, que usan las políticas RLS`, () => {
    const statements = setup.match(
      new RegExp(`^(GRANT|REVOKE) EXECUTE ON FUNCTION public\\.${fn}\\(\\) (TO|FROM) [^;]+;`, 'gim')
    ) || [];
    const forAuthenticated = statements.filter((s) => /\bauthenticated\b/i.test(s));
    assert.match(forAuthenticated.at(-1) || '', /^GRANT/i);

    const forAnon = statements.filter((s) => /\banon\b/i.test(s));
    assert.match(forAnon.at(-1) || '', /^REVOKE/i);
  });
}
