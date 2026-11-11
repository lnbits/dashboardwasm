import assert from 'node:assert/strict'
import {readFileSync, existsSync} from 'node:fs'
const config = JSON.parse(readFileSync('config.json'))
const wit = readFileSync('wasm/lnbits-extension.wit', 'utf8')
for (const entry of config.wasm.exports)
  assert.ok(
    wit.includes(`export ${entry.name}:`),
    `Missing WIT export ${entry.name}`
  )
for (const route of config.ui_routes) assert.ok(existsSync(route.entrypoint))
assert.deepEqual(config.permissions.map(p => p.id).sort(), [
  'ext.storage.read',
  'ext.storage.read_public',
  'ext.storage.write'
])
assert.ok(!/http-request|invoice|wallet|scheduler/.test(wit))
assert.equal(config.api_routes.filter(r => r.auth === 'public').length, 1)
assert.ok(config.api_routes.every(r => !r.ownerContext))
assert.equal(
  config.wasm.exports.filter(e => e.visibility === 'public')[0].name,
  'get-public'
)
console.log(
  'Manifest, WIT, UI, anonymous read-only route and storage-only permissions: OK'
)
