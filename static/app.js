/* Original Dashboard layout, rendered without runtime template compilation. */
;(() => {
  'use strict'
  const {h, reactive} = Vue
  const Q = Quasar
  const extensionId = 'dashboardwasm'
  const client = window.createLNbitsExtensionClient({
    extensionId,
    timeout: 60000
  })
  const api = (path, method = 'GET', body) =>
    client.api(
      method,
      `/api/v1/ext/${extensionId}${path}`,
      body === undefined ? undefined : JSON.parse(JSON.stringify(body))
    )
  const page = () => ({
    page: 1,
    rowsPerPage: 10,
    rowsNumber: 0,
    sortBy: 'updated_at',
    descending: true
  })
  const state = reactive({
    ready: false,
    busy: false,
    error: '',
    context: null,
    dashboards: [],
    items: [],
    dashboardOptions: [],
    dashboardPage: page(),
    itemPage: page(),
    dashboardSearch: '',
    itemSearch: '',
    filter: '',
    editor: null,
    deleting: null,
    icons: false,
    share: null,
    public: null
  })
  const icons = [
    'account_balance_wallet',
    'bolt',
    'point_of_sale',
    'qr_code',
    'swap_horiz',
    'receipt_long',
    'shopping_bag',
    'shopping_cart',
    'analytics',
    'bar_chart',
    'groups',
    'leaderboard',
    'sports_esports',
    'casino',
    'event',
    'task',
    'reviews',
    'link',
    'public',
    'lock_clock',
    'hourglass_bottom',
    'favorite',
    'sensors',
    'nfc',
    'wifi',
    'memory',
    'settings',
    'shield',
    'developer_mode',
    'code',
    'light_mode',
    'dark_mode',
    'android',
    'cloud_sync',
    'extension',
    'support',
    'qr_code_2',
    'house',
    'credit_card',
    'dashboard'
  ]
  const date = value => new Date(value * 1000).toLocaleString()
  const column = (label, field, format) => ({
    name: field,
    label,
    field,
    align: 'left',
    sortable: true,
    ...(format ? {format} : {})
  })
  const dashboardColumns = [
    column('Name', 'name'),
    column('Updated At', 'updated_at', date),
    column('ID', 'id')
  ]
  const itemColumns = [
    column('Name', 'name'),
    column('Link', 'link'),
    column('icon', 'icon'),
    column('Updated At', 'updated_at', date),
    column('ID', 'id')
  ]
  const publicUrl = id =>
    `${location.origin}/ext/${extensionId}/${encodeURIComponent(id)}/`
  const section = children => h(Q.QCardSection, {}, () => children)
  const card = (children, props = {}) => h(Q.QCard, props, () => children)
  const row = (children, cls = '') =>
    h('div', {class: `row items-center ${cls}`}, children)
  async function openLink(url) {
    try {
      await client.openNewTab(url)
    } catch (error) {
      if (error.message !== 'Open link denied by user.') throw error
    }
  }
  async function run(action) {
    if (state.busy) return
    state.busy = true
    state.error = ''
    try {
      await action()
    } catch (error) {
      state.error = error.message || 'Request failed.'
      client.notify(state.error, 'negative').catch(() => {})
    } finally {
      state.busy = false
    }
  }
  const btn = (label, action, props = {}) =>
    h(Q.QBtn, {
      label,
      color: 'primary',
      unelevated: true,
      disable: state.busy,
      onClick: () => run(action),
      ...props
    })
  const flat = (label, action, props = {}) =>
    btn(label, action, {flat: true, color: 'grey', ...props})
  const iconButton = (icon, label, action, color = 'primary') =>
    btn(undefined, action, {
      icon,
      flat: true,
      dense: true,
      size: 'xs',
      color,
      class: 'q-mr-sm',
      title: label,
      'aria-label': label
    })
  const input = (label, target, key, props = {}) =>
    h(Q.QInput, {
      label,
      dense: true,
      filled: true,
      modelValue: target[key],
      'onUpdate:modelValue': value => {
        target[key] = value
      },
      ...props
    })
  function dialog(show, close, children) {
    return h(
      Q.QDialog,
      {
        modelValue: !!show,
        position: 'top',
        'onUpdate:modelValue': value => {
          if (!value && !state.busy) close()
        }
      },
      () => card(children, {class: 'q-pa-lg q-pt-md dashboard-dialog'})
    )
  }
  function qr(id) {
    const value = publicUrl(id)
    return h('div', {class: 'qr'}, [
      h(window.QrcodeVue.default || window.QrcodeVue, {
        value,
        size: 512,
        level: 'Q',
        renderAs: 'canvas',
        margin: 4,
        'aria-label': 'Scan to open this dashboard'
      })
    ])
  }
  function qrPng() {
    const canvas = document.querySelector('.qr canvas')
    if (!canvas) throw new Error('QR code is still loading.')
    // Keep the output size independent of the screen's pixel density.
    const output = document.createElement('canvas')
    output.width = output.height = 512
    output.getContext('2d').drawImage(canvas, 0, 0, 512, 512)
    return output.toDataURL('image/png')
  }
  function printQr() {
    return client.request('ui.print_document', {
      html: `<div style="text-align:center"><img width="320" height="320" alt="Dashboard QR" src="${qrPng()}"></div>`
    })
  }
  function downloadQr() {
    return api(`/qr/${encodeURIComponent(state.share)}`, 'POST', {
      qr: {png: qrPng().split(',')[1]}
    })
  }
  async function load(kind, next = state[`${kind}Page`]) {
    const query = new URLSearchParams({
      limit: next.rowsPerPage,
      offset: (next.page - 1) * next.rowsPerPage,
      sort_by: next.sortBy || 'updated_at',
      descending: next.descending,
      search: state[`${kind}Search`]
    })
    if (kind === 'item' && state.filter)
      query.set('owner_data_id', state.filter)
    let result = await api(
      `/${kind === 'item' ? 'items' : 'dashboards'}?${query}`
    )
    if (!result.data.length && next.page > 1) {
      next = {
        ...next,
        page: Math.max(1, Math.ceil(result.total / next.rowsPerPage))
      }
      query.set('offset', (next.page - 1) * next.rowsPerPage)
      result = await api(
        `/${kind === 'item' ? 'items' : 'dashboards'}?${query}`
      )
    }
    state[kind === 'item' ? 'items' : 'dashboards'] = result.data
    state[`${kind}Page`] = {...next, rowsNumber: result.total}
  }
  async function refresh() {
    await load('dashboard')
    await load('item')
  }
  async function options(search = '') {
    const result = await api(
      `/dashboards?limit=100&sort_by=name&descending=false&search=${encodeURIComponent(search)}`
    )
    state.dashboardOptions = result.data.map(d => ({
      label: d.name,
      value: d.id
    }))
    const selected = state.editor?.data
    if (
      selected?.owner_data_id &&
      !state.dashboardOptions.some(d => d.value === selected.owner_data_id)
    ) {
      state.dashboardOptions.unshift({
        label: selected.owner_data_id,
        value: selected.owner_data_id
      })
    }
  }
  function dashboardSelect(label, target, key, all = false) {
    return h(Q.QSelect, {
      label,
      filled: true,
      dense: true,
      class: 'dashboard-select',
      emitValue: true,
      mapOptions: true,
      useInput: true,
      inputDebounce: 250,
      modelValue: target[key],
      options: all
        ? [{label: 'All Dashboards', value: ''}, ...state.dashboardOptions]
        : state.dashboardOptions,
      'onUpdate:modelValue': value => {
        target[key] = value
        if (all) run(() => load('item', {...state.itemPage, page: 1}))
      },
      onFilter: async (value, update, abort) => {
        try {
          await options(value)
          update()
        } catch (error) {
          abort()
          client.notify(error.message, 'negative').catch(() => {})
        }
      }
    })
  }
  async function edit(kind, value) {
    state.editor = {
      kind,
      data: value
        ? {...value}
        : kind === 'dashboard'
          ? {name: ''}
          : {
              owner_data_id: state.filter || '',
              name: '',
              link: '',
              icon: 'bolt'
            }
    }
    if (kind === 'item') await options()
  }
  async function save() {
    const {kind, data} = state.editor
    const path = kind === 'dashboard' ? '/dashboards' : '/items'
    await api(
      path + (data.id ? `/${encodeURIComponent(data.id)}` : ''),
      data.id ? 'PUT' : 'POST',
      data
    )
    state.editor = null
    await refresh()
    await options()
  }
  async function remove() {
    const {kind, data} = state.deleting
    await api(
      `/${kind === 'dashboard' ? 'dashboards' : 'items'}/${encodeURIComponent(data.id)}`,
      'DELETE'
    )
    if (kind === 'dashboard' && state.filter === data.id) state.filter = ''
    state.deleting = null
    await refresh()
    await options()
  }
  async function csv(kind) {
    const columns = kind === 'dashboard' ? dashboardColumns : itemColumns
    const rows = kind === 'dashboard' ? state.dashboards : state.items
    await client.request('ui.download_csv', {
      filename: `${kind === 'dashboard' ? 'owner_data' : 'client_data'}_${new Date().toISOString().slice(0, 10)}.csv`,
      columns: columns.map(c => c.label),
      rows: rows.map(item =>
        columns.map(c =>
          String(c.format ? c.format(item[c.field]) : (item[c.field] ?? ''))
        )
      )
    })
  }
  function table(kind) {
    const columns = kind === 'dashboard' ? dashboardColumns : itemColumns
    return h(
      Q.QTable,
      {
        dense: true,
        flat: true,
        rowKey: 'id',
        rows: kind === 'dashboard' ? state.dashboards : state.items,
        columns: [
          {name: 'actions', label: '', field: 'id', align: 'left'},
          ...columns
        ],
        pagination: state[`${kind}Page`],
        'onUpdate:pagination': value => {
          state[`${kind}Page`] = value
        },
        rowsPerPageOptions: [10, 25, 50],
        loading: state.busy,
        onRequest: request => run(() => load(kind, request.pagination))
      },
      {
        'body-cell-actions': props =>
          h(Q.QTd, {props, autoWidth: true}, () => [
            ...(kind === 'dashboard'
              ? [
                  iconButton(
                    'qr_code',
                    'Show QR Code',
                    () => {
                      state.share = props.row.id
                    },
                    'light-green'
                  ),
                  iconButton('launch', 'Open public page', () =>
                    openLink(publicUrl(props.row.id))
                  )
                ]
              : []),
            iconButton(
              'edit',
              'Edit',
              () => edit(kind, props.row),
              'light-blue'
            ),
            iconButton(
              'cancel',
              'Delete',
              () => {
                state.deleting = {kind, data: props.row}
              },
              'pink'
            )
          ])
      }
    )
  }
  const searchTimers = {}
  function search(kind) {
    return input('Search', state, `${kind}Search`, {
      filled: false,
      clearable: true,
      class: 'dashboard-search col q-pr-md',
      debounce: 250,
      'onUpdate:modelValue': value => {
        state[`${kind}Search`] = value || ''
        clearTimeout(searchTimers[kind])
        const apply = () => {
          if (state.busy) {
            searchTimers[kind] = setTimeout(apply, 150)
            return
          }
          run(() => load(kind, {...state[`${kind}Page`], page: 1}))
        }
        searchTimers[kind] = setTimeout(apply, 0)
      }
    })
  }
  function admin() {
    return h('div', {class: 'row q-col-gutter-md'}, [
      h(
        'div',
        {class: 'col-12 col-md-8 col-lg-7 q-gutter-y-md'},
        ['dashboard', 'item'].flatMap(kind => [
          h(
            'div',
            {class: 'text-h5 q-mt-lg'},
            kind === 'dashboard' ? 'Dashboards' : 'Items'
          ),
          card(
            [
              section([
                row(
                  [
                    search(kind),
                    ...(kind === 'item'
                      ? [
                          dashboardSelect(
                            'All Dashboards',
                            state,
                            'filter',
                            true
                          )
                        ]
                      : []),
                    btn(
                      kind === 'dashboard' ? 'New dashboard' : 'New item',
                      () => edit(kind),
                      {class: 'q-ml-sm'}
                    ),
                    flat('CSV', () => csv(kind), {icon: 'file_download'})
                  ],
                  'q-mb-md q-gutter-y-sm'
                ),
                table(kind)
              ])
            ],
            {class: 'q-mt-xs'}
          )
        ])
      ),
      h('div', {class: 'col-12 col-md-4 col-lg-5'}, [
        card([
          section([
            h('h6', {class: 'text-subtitle1 q-my-none'}, 'LNbits Dashboard'),
            h('p', {}, 'Simple Dashboard for public links')
          ]),
          h(Q.QSeparator),
          h(
            Q.QExpansionItem,
            {icon: 'code', label: 'API documentation', group: 'extras'},
            () =>
              section([
                h('p', {}, 'Authenticated dashboard and item management:'),
                ...[
                  'GET /dashboards',
                  'POST /dashboards',
                  'GET /dashboards/{id}',
                  'PUT /dashboards/{id}',
                  'DELETE /dashboards/{id}',
                  'GET /items',
                  'POST /items',
                  'GET /items/{id}',
                  'PUT /items/{id}',
                  'DELETE /items/{id}'
                ].map(value =>
                  h(
                    'code',
                    {class: 'api-path'},
                    value.replace(' /', ` /api/v1/ext/${extensionId}/`)
                  )
                ),
                h(
                  'p',
                  {},
                  'Lists support search, limit, offset, sort_by and descending. Items also support owner_data_id.'
                ),
                h('p', {}, 'Public dashboard:'),
                h(
                  'code',
                  {class: 'api-path'},
                  `GET /api/v1/ext/${extensionId}/public/{id}`
                ),
                h(
                  'code',
                  {class: 'api-path'},
                  `GET /api/v1/ext/${extensionId}/manifest/{id}`
                ),
                h(
                  'code',
                  {class: 'api-path'},
                  `POST /api/v1/ext/${extensionId}/qr/{id}`
                )
              ])
          ),
          h(Q.QSeparator),
          h(
            Q.QExpansionItem,
            {icon: 'info', label: 'More info', group: 'extras'},
            () =>
              section([
                h(
                  'p',
                  {},
                  'Create dashboards, add links and share the public page or QR code.'
                ),
                h('small', {}, 'Based on Dashboard by Ben Arc.')
              ])
          )
        ])
      ])
    ])
  }
  function publicPage() {
    const source = state.public
    return h('div', {class: 'dashboard-public'}, [
      h(
        'div',
        {class: 'row justify-center q-mt-xl', 'aria-label': source.name},
        source.items.map(item =>
          h(
            Q.QBtn,
            {
              key: item.id,
              size: '50px',
              rounded: true,
              color: 'primary',
              icon: item.icon,
              class: 'q-ml-md q-mt-md',
              disable: state.busy,
              'aria-label': item.name,
              title: item.name,
              onClick: () => run(() => openLink(item.link))
            },
            () => h(Q.QTooltip, {}, () => item.name)
          )
        )
      ),
      !source.items.length
        ? h(
            'p',
            {class: 'text-center q-mt-xl'},
            'This dashboard has no items yet.'
          )
        : null,
      source.items.length < source.total
        ? row(
            [
              btn('Load more', async () => {
                const result = await api(
                  `/public/${encodeURIComponent(source.id)}?offset=${source.items.length}`
                )
                source.items.push(...result.items)
                source.total = result.total
              })
            ],
            'justify-center q-mt-lg'
          )
        : null,
      h('div', {class: 'dashboard-share'}, [
        flat(
          undefined,
          () => {
            state.share = source.id
          },
          {
            round: true,
            icon: 'qr_code',
            color: 'primary',
            'aria-label': 'Share dashboard'
          }
        )
      ])
    ])
  }
  function dialogs() {
    const editor = state.editor
    return [
      dialog(
        editor,
        () => {
          state.editor = null
        },
        editor
          ? [
              h(
                'div',
                {
                  role: 'form',
                  onKeydown: event => {
                    if (
                      event.key === 'Enter' &&
                      event.target.tagName === 'INPUT' &&
                      !event.target.closest('.q-select')
                    ) {
                      event.preventDefault()
                      run(save)
                    }
                  }
                },
                [
                  h(
                    'h5',
                    {class: 'q-mt-none q-mb-md'},
                    editor.kind === 'dashboard' ? 'Dashboard' : 'Items'
                  ),
                  ...(editor.kind === 'item'
                    ? [
                        dashboardSelect(
                          'Dashboard',
                          editor.data,
                          'owner_data_id'
                        )
                      ]
                    : []),
                  row([
                    input('Name', editor.data, 'name', {
                      class: 'col q-mt-md',
                      maxlength: 200
                    }),
                    ...(editor.kind === 'item'
                      ? [
                          btn(
                            'Item icon',
                            () => {
                              state.icons = true
                            },
                            {
                              class: 'q-ml-md q-mt-md',
                              icon: editor.data.icon || 'bolt'
                            }
                          )
                        ]
                      : [])
                  ]),
                  ...(editor.kind === 'item'
                    ? [
                        input('URL', editor.data, 'link', {
                          class: 'q-mt-md',
                          maxlength: 2048,
                          hint: 'https://example.com or /local/path'
                        })
                      ]
                    : []),
                  row(
                    [
                      btn(editor.data.id ? 'Update' : 'Create', save),
                      flat(
                        'Cancel',
                        () => {
                          state.editor = null
                        },
                        {class: 'q-ml-auto'}
                      )
                    ],
                    'q-mt-lg'
                  )
                ]
              )
            ]
          : []
      ),
      dialog(
        state.icons && editor,
        () => {
          state.icons = false
        },
        [
          h(
            'div',
            {class: 'q-gutter-sm flex flex-wrap justify-center'},
            icons.map(name =>
              btn(
                undefined,
                () => {
                  state.editor.data.icon = name
                  state.icons = false
                },
                {round: true, icon: name, 'aria-label': name, title: name}
              )
            )
          )
        ]
      ),
      dialog(
        state.share,
        () => {
          state.share = null
        },
        state.share
          ? [
              qr(state.share),
              h(
                'div',
                {class: 'text-center text-subtitle2 q-mt-md'},
                'Scan to open this dashboard'
              ),
              h(
                'p',
                {class: 'text-center text-caption break-all'},
                publicUrl(state.share)
              ),
              row(
                [
                  btn('Copy link', () =>
                    Q.copyToClipboard(publicUrl(state.share))
                  ),
                  flat('Save PNG', downloadQr, {icon: 'file_download'}),
                  flat('Print / PDF', printQr, {icon: 'print'}),
                  flat('Close', () => {
                    state.share = null
                  })
                ],
                'justify-center qr-actions'
              )
            ]
          : []
      ),
      dialog(
        state.deleting,
        () => {
          state.deleting = null
        },
        state.deleting
          ? [
              h('h6', {class: 'q-my-none'}, `Delete ${state.deleting.kind}?`),
              h(
                'p',
                {class: 'q-mt-md'},
                state.deleting.kind === 'dashboard'
                  ? 'The public page will stop working. Its items stay in your Items list so you can delete them or move them to another dashboard.'
                  : `Delete “${state.deleting.data.name}”?`
              ),
              row([
                btn('Delete', remove, {color: 'negative'}),
                flat(
                  'Cancel',
                  () => {
                    state.deleting = null
                  },
                  {class: 'q-ml-auto'}
                )
              ])
            ]
          : []
      )
    ]
  }
  function applyTheme(theme) {
    if (!theme || typeof theme.dark !== 'boolean') return
    Q.Dark.set(theme.dark)
    document.body.dataset.theme = /^[a-z0-9_-]{1,64}$/i.test(theme.name || '')
      ? theme.name
      : ''
    document.body.classList.toggle('gradient-bg', theme.gradient === true)
    for (const name of [
      'primary',
      'secondary',
      'accent',
      'positive',
      'negative',
      'info',
      'warning',
      'dark',
      'dark-page'
    ]) {
      const value = theme.colors?.[name]
      if (
        typeof value === 'string' &&
        value.length <= 128 &&
        CSS.supports('color', value)
      ) {
        document.body.style.setProperty(`--q-${name}`, value)
      } else {
        document.body.style.removeProperty(`--q-${name}`)
      }
    }
  }
  const app = Vue.createApp({
    render() {
      return h('div', {}, [
        state.error
          ? h(
              Q.QBanner,
              {class: 'bg-negative text-white q-mb-md', role: 'alert'},
              () => state.error
            )
          : null,
        !state.ready
          ? h(
              'div',
              {class: 'text-center q-pa-xl', role: 'status'},
              state.error
                ? [btn('Retry', initialize)]
                : [
                    h(Q.QSpinner, {size: '32px', color: 'primary'}),
                    h('p', {}, 'Loading…')
                  ]
            )
          : state.context.public
            ? publicPage()
            : admin(),
        ...dialogs()
      ])
    }
  })
  app.use(Q)
  app.mount('#app')
  client.onThemeChange(applyTheme)
  async function initialize() {
    state.context = await client.context()
    applyTheme(state.context.theme)
    if (state.context.public) {
      state.public = await api(
        `/public/${encodeURIComponent(state.context.routeParams.id)}`
      )
      document.title = state.public.name
    } else {
      await refresh()
      await options()
    }
    state.ready = true
  }
  run(initialize)
  window.addEventListener('pagehide', () => {
    Object.values(searchTimers).forEach(clearTimeout)
    client.close()
    app.unmount()
  })
})()
