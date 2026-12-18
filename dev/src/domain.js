// This module deliberately has no network or wallet capability.
export function createDomain(host) {
  const dashboardView = row => ({
    id: row.id,
    name: row.name,
    created_at: row.created_at,
    updated_at: row.updated_at
  })
  const itemView = row => ({
    id: row.id,
    owner_data_id: row.owner_data_id,
    name: row.name,
    link: row.link,
    icon: row.icon,
    created_at: row.created_at,
    updated_at: row.updated_at
  })
  function dashboard(id) {
    const row = host.get('dashboards', identifier(id))
    if (!row || row.deleted) fail('Dashboard not found.')
    return row
  }
  function publicDashboard(id) {
    const row = host.getPublic('dashboards', identifier(id))
    if (!row || row.deleted) fail('Dashboard not found.')
    return row
  }
  function item(id) {
    const row = host.get('items', identifier(id))
    if (!row) fail('Item not found.')
    return row
  }
  function itemData(request) {
    const parent = dashboard(request.owner_data_id)
    return {
      owner_data_id: parent.id,
      name: text(request.name, 'Name', 200),
      link: validateLink(request.link),
      icon: validateIcon(request.icon)
    }
  }
  return {
    listDashboards(request) {
      const page = host.page('dashboards', {
        ...pagination(request, ['name', 'updated_at', 'created_at', 'id']),
        filters: {deleted: false},
        searchFields: ['name', 'id']
      })
      return {data: page.data.map(dashboardView), total: page.total}
    },
    getDashboard: request => dashboardView(dashboard(request.id)),
    createDashboard(request) {
      const name = text(request.name, 'Dashboard name', 200)
      const time = host.now()
      return dashboardView(
        host.set('dashboards', {
          id: host.id(),
          name,
          deleted: false,
          created_at: time,
          updated_at: time
        })
      )
    },
    updateDashboard(request) {
      const current = dashboard(request.id)
      return dashboardView(
        host.set('dashboards', {
          ...current,
          name: text(request.name, 'Dashboard name', 200),
          updated_at: host.now()
        })
      )
    },
    deleteDashboard(request) {
      // A single tombstone revokes the public page without a partial multi-row delete.
      // Private items remain available to delete or move to another owned dashboard.
      const current = host.get('dashboards', identifier(request.id))
      if (!current) fail('Dashboard not found.')
      host.set('dashboards', {
        ...current,
        deleted: true,
        updated_at: host.now()
      })
      return {success: true}
    },
    listItems(request) {
      const filters = {}
      // The LNbits HTTP adapter converts query names to camelCase.
      const ownerId = request.ownerDataId ?? request.owner_data_id
      if (ownerId) filters.owner_data_id = dashboard(ownerId).id
      const page = host.page('items', {
        ...pagination(request, [
          'name',
          'link',
          'icon',
          'updated_at',
          'created_at',
          'id'
        ]),
        filters,
        searchFields: ['name', 'link', 'icon', 'id']
      })
      return {data: page.data.map(itemView), total: page.total}
    },
    getItem: request => itemView(item(request.id)),
    createItem(request) {
      const data = itemData(request)
      const time = host.now()
      return itemView(
        host.set('items', {
          id: host.id(),
          ...data,
          created_at: time,
          updated_at: time
        })
      )
    },
    updateItem(request) {
      const current = item(request.id)
      // Validate both the existing item's owner (host-scoped get) and its destination.
      const data = itemData(request)
      return itemView(
        host.set('items', {...current, ...data, updated_at: host.now()})
      )
    },
    deleteItem(request) {
      const current = item(request.id)
      host.delete('items', current.id)
      return {success: true}
    },
    dashboardManifest(request) {
      const source = publicDashboard(request.id)
      const label = Array.from('Dashboard ' + source.name)
      const name = label.slice(0, 128).join('')
      const short_name = label.slice(0, 64).join('')
      return {
        name,
        short_name,
        description: 'LNbits dashboard',
        background_color: '#1F2234',
        theme_color: '#2C1F34',
        shortcuts: [{name, short_name}],
        display: 'standalone',
        icons: [192, 512].map(size => ({
          src: `/ext-assets/dashboardwasm/maskable_icon_x${size}.png`,
          sizes: `${size}x${size}`
        }))
      }
    },
    downloadQr(request) {
      publicDashboard(request.id)
      // Accept only a nested POST body, never query-string image data. The
      // prefix covers the PNG signature and 512 x 512 IHDR dimensions. Core
      // validates all bytes and decodes the image before sending the attachment.
      const png = request.qr?.png
      if (
        typeof png !== 'string' ||
        png.length > 131072 ||
        !png.startsWith('iVBORw0KGgoAAAANSUhEUgAAAgAAAAIA') ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(png)
      )
        fail('Invalid QR image.')
      return {
        status: 200,
        download: {
          filename: 'dashboard-qr.png',
          content_type: 'image/png',
          encoding: 'base64'
        },
        body: png
      }
    },
    getPublic(request) {
      const source = publicDashboard(request.id)
      // Anonymous reads use field-filtered public host APIs, never owner context.
      const page = host.publicPage('items', source.id, {
        limit: integer(request.limit, 50, 1, 100),
        offset: integer(request.offset, 0, 0, 1000000),
        sortBy: 'id'
      })
      return {
        id: source.id,
        name: source.name,
        total: page.total,
        items: page.data.map(row => ({
          id: row.id,
          name: row.name,
          link: validateLink(row.link),
          icon: validateIcon(row.icon)
        }))
      }
    }
  }
}

export function validateLink(value) {
  const link = text(value, 'URL', 2048)
  // Reject browser parser ambiguities, embedded credentials and non-web schemes.
  if (/[\s\u0000-\u001f\u007f-\u009f\\]/u.test(link))
    fail('Use an HTTP(S) URL or a local path beginning with /.')
  if (link.startsWith('/') && !link.startsWith('//')) return link
  const parts = /^https?:\/\/([^/?#]+)(?:[/?#].*)?$/i.exec(link)
  if (
    !parts ||
    !/^(?:[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?|\[[0-9a-f:.]+\])(?::\d{1,5})?$/i.test(
      parts[1]
    )
  ) {
    fail(
      'Use an HTTP(S) URL without credentials, or a local path beginning with /.'
    )
  }
  const port = /:(\d+)$/.exec(parts[1])
  if (port && (Number(port[1]) < 1 || Number(port[1]) > 65535))
    fail('Invalid URL port.')
  return link
}

export function validateIcon(value) {
  const icon =
    value === undefined || value === null || value === ''
      ? 'bolt'
      : text(value, 'Icon', 64)
  // Material icon names only: Quasar also accepts image URLs/SVG definitions.
  if (!/^[a-z][a-z0-9_]{0,63}$/.test(icon)) fail('Choose a Material icon name.')
  return icon
}

function pagination(request, sortFields) {
  const sortBy = request.sortBy || request.sort_by || 'updated_at'
  if (!sortFields.includes(sortBy)) fail('Invalid sort field.')
  const descending =
    request.descending === undefined ? true : request.descending
  if (![true, false, 'true', 'false'].includes(descending))
    fail('Invalid sort direction.')
  return {
    limit: integer(request.limit, 10, 1, 100),
    offset: integer(request.offset, 0, 0, 1000000),
    search:
      request.search === undefined || request.search === ''
        ? ''
        : text(request.search, 'Search', 200),
    sortBy,
    descending: descending === true || descending === 'true'
  }
}
function integer(value, fallback, min, max) {
  if (value === undefined) return fallback
  if (
    (typeof value !== 'number' && typeof value !== 'string') ||
    !/^\d+$/.test(String(value))
  )
    fail('Invalid pagination.')
  const number = Number(value)
  if (!Number.isSafeInteger(number) || number < min || number > max)
    fail('Invalid pagination.')
  return number
}
function identifier(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(value))
    fail('Invalid identifier.')
  return value
}
function text(value, label, max) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > max ||
    /[\u0000-\u001f\u007f]/.test(value)
  )
    fail(`${label} is required and must be at most ${max} characters.`)
  return value.trim()
}
function fail(message) {
  const error = new Error(message)
  error.public = true
  throw error
}
