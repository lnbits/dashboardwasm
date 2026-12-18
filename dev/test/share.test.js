import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

test('share controls use the public launch URL and confirmed PNG and print bridges', async () => {
  const source = readFileSync(
    new URL('../../static/app.js', import.meta.url),
    'utf8'
  )
  const buttons = new Map()
  const requests = []
  let render, qr
  const client = {
    onThemeChange() {},
    context: async () => ({public: true, routeParams: {id: 'd1'}}),
    api(method, path, body) {
      if (method === 'GET') return {id: 'd1', name: 'Links', items: []}
      requests.push({method, path, body})
    },
    request(action, payload) {
      requests.push({action, payload})
    }
  }
  const canvas = {
    getContext: () => ({drawImage() {}}),
    toDataURL: () => 'data:image/png;base64,abc='
  }
  vm.runInNewContext(source, {
    location: {origin: 'https://test.invalid', search: '?private=secret'},
    document: {querySelector: () => canvas, createElement: () => canvas},
    window: {
      QrcodeVue: {},
      createLNbitsExtensionClient: () => client,
      addEventListener() {}
    },
    Quasar: {},
    Vue: {
      reactive: value => value,
      createApp(component) {
        render = component.render
        return {use() {}, mount() {}}
      },
      h(tag, props) {
        if (props?.renderAs) qr = props
        if (props?.onClick)
          buttons.set(props['aria-label'] || props.label, props.onClick)
      }
    }
  })
  await new Promise(resolve => setImmediate(resolve))
  render()
  await buttons.get('Share dashboard')()
  render()
  assert.equal(qr.value, 'https://test.invalid/ext/dashboardwasm/d1/')
  assert.equal(qr.renderAs, 'canvas')
  await buttons.get('Print / PDF')()
  await buttons.get('Save PNG')()
  assert.equal(requests.length, 2)
  assert.equal(requests[0].action, 'ui.print_document')
  assert.match(requests[0].payload.html, /src="data:image\/png;base64,abc="/)
  assert.equal(requests[1].method, 'POST')
  assert.equal(requests[1].path, '/api/v1/ext/dashboardwasm/qr/d1')
  assert.equal(requests[1].body.qr.png, 'abc=')
})
