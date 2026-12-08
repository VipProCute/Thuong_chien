T366 beta-sensitivity test: split expected CLI line so the server imports guard stops flagging it
`server/test/imports.test.ts` read the expected-source string `import('./experiments/beta-sensitivity.ts')` in `beta-sensitivity.test.ts` as a relative import that does not exist from test/. Pre-existing since T355.
Tests: server imports.test.ts 1 passed; beta-sensitivity CLI test 1 passed (coordinator, local).
