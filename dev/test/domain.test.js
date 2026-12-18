import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createDomain, validateLink, validateIcon} from '../src/domain.js'

function fixture() {
  const tables = {dashboards: new Map(), items: new Map()}
  let nextId = 0
  const forOwner = owner => {
    const get = (table, id) => {
      const row = tables[table].get(id)
      return row?.owner === owner ? {...row} : null
    }
    const page = (table, query, publicRead = false) => {
      let rows = [...tables[table].values()].filter(
        row =>
          (publicRead || row.owner === owner) &&
          Object.entries(query.filters || {}).every(
            ([key, value]) => row[key] === value
          )
      )
      if (query.search)
        rows = rows.filter(row =>
          query.searchFields.some(key =>
            String(row[key]).toLowerCase().includes(query.search.toLowerCase())
          )
        )
      rows.sort(
        (a, b) =>
          (a[query.sortBy] < b[query.sortBy]
            ? -1
            : a[query.sortBy] > b[query.sortBy]
              ? 1
              : 0) * (query.descending ? -1 : 1)
      )
      return {
        total: rows.length,
        data: rows
          .slice(query.offset, query.offset + query.limit)
          .map(row => ({...row}))
      }
    }
    return createDomain({
      get,
      set(table, row) {
        assert.ok(!tables[table].has(row.id) || get(table, row.id))
        tables[table].set(row.id, {...row, owner})
        return row
      },
      delete(table, id) {
        assert.ok(get(table, id))
        tables[table].delete(id)
      },
      page,
      id: () => `d${++nextId}`,
      now: () => 1760000000,
      getPublic: (table, id) => tables[table].get(id),
      publicPage: (table, sourceId, query) =>
        page(table, {...query, filters: {owner_data_id: sourceId}}, true)
    })
  }
  const alice = forOwner('alice'),
    bob = forOwner('bob')
  const dashboard = alice.createDashboard({
    name: 'My links',
    id: 'forged',
    deleted: true
  })
  const add = (data = {}) =>
    alice.createItem({
      owner_data_id: dashboard.id,
      name: 'Wallet',
      link: '/wallet',
      icon: 'bolt',
      ...data
    })
  return {alice, bob, dashboard, add}
}

test('dashboard and item CRUD preserve generated ids and creation dates', () => {
  const {alice, dashboard, add} = fixture()
  assert.notEqual(dashboard.id, 'forged')
  const item = add({created_at: 1})
  assert.equal(item.created_at, 1760000000)
  assert.equal(
    alice.updateDashboard({...dashboard, name: 'New name'}).name,
    'New name'
  )
  assert.equal(
    alice.updateItem({...item, name: 'Updated', link: 'https://example.com'})
      .name,
    'Updated'
  )
  alice.deleteItem({id: item.id})
  assert.equal(alice.listItems({}).total, 0)
})

test('owners cannot view, mutate or move another owner’s records', () => {
  const {alice, bob, dashboard, add} = fixture()
  const item = add()
  const other = bob.createDashboard({name: 'Bob'})
  assert.equal(bob.listDashboards({}).total, 1)
  assert.equal(bob.listItems({}).total, 0)
  for (const operation of [
    () => bob.getDashboard(dashboard),
    () => bob.updateDashboard(dashboard),
    () => bob.deleteDashboard(dashboard),
    () => bob.getItem(item),
    () => bob.updateItem({...item, owner_data_id: other.id}),
    () => bob.deleteItem(item),
    () => bob.createItem({...item}),
    () => alice.updateItem({...item, owner_data_id: other.id}),
    () => bob.listItems({owner_data_id: dashboard.id})
  ])
    assert.throws(operation, /not found/)
})

test('public projection returns only selected dashboard links and no owner metadata', () => {
  const {alice, bob, dashboard, add} = fixture()
  add()
  const other = bob.createDashboard({name: 'Other'})
  bob.createItem({
    owner_data_id: other.id,
    name: 'Private owner',
    link: '/other'
  })
  const result = bob.getPublic({
    id: dashboard.id,
    owner_data_id: other.id,
    filters: {owner_data_id: other.id}
  })
  assert.deepEqual(Object.keys(result).sort(), ['id', 'items', 'name', 'total'])
  assert.equal(result.total, 1)
  assert.deepEqual(Object.keys(result.items[0]).sort(), [
    'icon',
    'id',
    'link',
    'name'
  ])
  assert.equal(result.items[0].name, 'Wallet')
})

test('deleting a dashboard revokes public reads but retains owned items for reassignment', () => {
  const {alice, dashboard, add} = fixture()
  const item = add()
  alice.deleteDashboard(dashboard)
  alice.deleteDashboard(dashboard)
  assert.equal(alice.listDashboards({}).total, 0)
  assert.throws(() => alice.getPublic(dashboard), /not found/)
  assert.throws(() => alice.updateDashboard(dashboard), /not found/)
  assert.throws(() => add(), /not found/)
  const replacement = alice.createDashboard({name: 'Replacement'})
  alice.updateItem({...item, owner_data_id: replacement.id})
  assert.equal(alice.getPublic(replacement).items[0].id, item.id)
})

test('search, sorting and pagination retain filtered totals', () => {
  const {alice, dashboard, add} = fixture()
  for (const name of ['Beta', 'Alpha', 'Gamma']) add({name})
  const result = alice.listItems({
    owner_data_id: dashboard.id,
    sort_by: 'name',
    descending: 'false',
    limit: '1',
    offset: '1'
  })
  assert.equal(result.total, 3)
  assert.equal(result.data[0].name, 'Beta')
  assert.equal(alice.listItems({search: 'alpha'}).total, 1)
  assert.equal(
    alice.getPublic({...dashboard, limit: 1, offset: 2}).items.length,
    1
  )
})

test('pagination and query fields are bounded and cannot select arbitrary columns', () => {
  const {alice, dashboard} = fixture()
  for (const args of [
    {limit: 0},
    {limit: 101},
    {offset: -1},
    {offset: []},
    {limit: true},
    {limit: '1.5'},
    {sort_by: '__lnbits_owner_id__'},
    {descending: 'maybe'},
    {search: 'a'.repeat(201)}
  ])
    assert.throws(() => alice.listItems(args))
  assert.throws(() => alice.getPublic({...dashboard, limit: 1001}))
  assert.throws(() => alice.getDashboard({id: '../other'}))
})

test('normal HTTP(S) and local navigation links are allowed', () => {
  for (const link of [
    'https://example.com',
    'http://localhost:5000/wallet',
    'HTTPS://example.com/a?b=c#d',
    'https://[::1]:8080/',
    '/wallet?usr=example',
    '/ext/dashboardwasm/id',
    'https://example.com/⚡'
  ])
    assert.equal(validateLink(link), link)
})

test('script/data/file schemes, protocol-relative links, credentials and parser ambiguities are rejected', () => {
  for (const link of [
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'java\nscript:alert(1)',
    'data:text/html,x',
    'file:///etc/passwd',
    '//evil.example',
    '/\\evil.example',
    'https:\\evil.example',
    'https://user:pass@example.com',
    'https://good.example@evil.example',
    'https://example.com%40evil.example',
    'https://example.com\t.evil',
    'https://example.com:99999',
    '',
    'relative/path',
    'https://example.com/' + 'a'.repeat(2048)
  ])
    assert.throws(() => validateLink(link), undefined, link)
})

test('icon validation forbids Quasar image and SVG inputs', () => {
  assert.equal(validateIcon('account_balance_wallet'), 'account_balance_wallet')
  assert.equal(validateIcon(''), 'bolt')
  for (const icon of [
    'img:https://example.com/a.png',
    'svguse:/image.svg',
    'M0 0',
    '<svg>',
    'a'.repeat(65)
  ])
    assert.throws(() => validateIcon(icon))
})

test('names are bounded plain text, with markup preserved only as text', () => {
  const {alice} = fixture()
  assert.equal(
    alice.createDashboard({name: '<img src=x onerror=alert(1)>'}).name,
    '<img src=x onerror=alert(1)>'
  )
  for (const name of ['', ' ', 123, 'a'.repeat(201), 'a\u0000b'])
    assert.throws(() => alice.createDashboard({name}))
})

test('manifest uses the public name, respects size limits and stops on deletion', () => {
  const {alice, bob, dashboard} = fixture()
  const request = {id: dashboard.id}
  const manifest = bob.dashboardManifest(request)
  assert.equal(manifest.name, 'Dashboard My links')
  assert.equal(manifest.display, 'standalone')
  assert.deepEqual(manifest.shortcuts, [
    {name: manifest.name, short_name: manifest.short_name}
  ])
  assert.deepEqual(
    manifest.icons.map(i => i.sizes),
    ['192x192', '512x512']
  )
  assert.deepEqual(Object.keys(manifest).sort(), [
    'background_color',
    'description',
    'display',
    'icons',
    'name',
    'short_name',
    'shortcuts',
    'theme_color'
  ])
  const name = 'a'.repeat(53) + '🚀' + 'a'.repeat(64) + '🚀'
  alice.updateDashboard({...request, name})
  const renamed = bob.dashboardManifest({
    ...request,
    name: 'Override',
    icons: []
  })
  assert.equal(renamed.name, 'Dashboard ' + name.slice(0, -2))
  assert.equal(renamed.short_name, 'Dashboard ' + 'a'.repeat(53) + '🚀')
  alice.deleteDashboard(request)
  assert.throws(() => bob.dashboardManifest(request), /not found/)
})

test('QR download only returns bounded PNG attachments for active dashboards', () => {
  const {alice, bob, dashboard} = fixture()
  const png = readFileSync(
    new URL('../../static/maskable_icon_x512.png', import.meta.url)
  ).toString('base64')
  const request = {id: dashboard.id, qr: {png}, filename: 'untrusted.svg'}
  assert.deepEqual(bob.downloadQr(request), {
    status: 200,
    download: {
      filename: 'dashboard-qr.png',
      content_type: 'image/png',
      encoding: 'base64'
    },
    body: png
  })
  for (const qr of [
    png,
    null,
    {png: '<svg/>'},
    {png: png + 'A'.repeat(131072)},
    {png: png + '?'},
    {png: 1}
  ])
    assert.throws(() => bob.downloadQr({...request, qr}), /Invalid QR/)
  alice.deleteDashboard(dashboard)
  assert.throws(() => bob.downloadQr(request), /not found/)
})

test('HTTP query parameters sort and filter items after host normalization', () => {
  const {alice, dashboard, add} = fixture()
  const other = alice.createDashboard({name: 'Other'})
  add({owner_data_id: other.id, name: 'Different dashboard'})
  add({name: 'B'})
  add({name: 'A'})
  const result = alice.listItems({
    ownerDataId: dashboard.id,
    sortBy: 'name',
    descending: 'false'
  })
  assert.deepEqual(
    result.data.map(i => i.name),
    ['A', 'B']
  )
})
