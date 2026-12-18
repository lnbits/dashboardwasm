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
  'ext.download',
  'ext.storage.read',
  'ext.storage.read_public',
  'ext.storage.write'
])
assert.ok(!/http-request|invoice|wallet|scheduler/.test(wit))
const page = config.ui_routes.find(r => r.auth === 'public')
assert.equal(page.hide_header, true)
const routes = config.api_routes.filter(r => r.auth === 'public')
assert.ok(routes.every(r => !r.ownerContext))
assert.deepEqual(
  routes.map(r => [r.method, r.export]),
  [
    ['POST', 'download-qr'],
    ['GET', 'dashboard-manifest'],
    ['GET', 'get-public']
  ]
)
assert.equal(
  routes.find(r => r.export === 'download-qr')?.response_mode,
  'http'
)
assert.deepEqual(
  config.wasm.exports
    .filter(e => e.visibility === 'public')
    .map(e => e.name)
    .sort(),
  routes.map(r => r.export).sort()
)
assert.equal(
  routes.find(r => r.path === page.web_manifest)?.export,
  'dashboard-manifest'
)
for (const size of [192, 512]) {
  const icon = readFileSync(`static/maskable_icon_x${size}.png`)
  assert.equal(icon.readUInt32BE(16), size)
  assert.equal(icon.readUInt32BE(20), size)
}
console.log('Public dashboard, manifest, icons and QR permissions OK')
