import {
  storageGet,
  storageGetPublic,
  storageSet,
  storageDelete,
  storageGetPaginated,
  storageGetPublicPaginated,
  randomId,
  now
} from 'lnbits:extension/host'

export function createHost() {
  const row = result => (result.dataJson ? JSON.parse(result.dataJson) : null)
  const page = result => ({
    data: JSON.parse(result.rowsJson),
    total: Number(result.total)
  })
  const options = (table, query) => ({
    table,
    filtersJson: JSON.stringify(query.filters || {}),
    search: query.search || '',
    searchFields: query.searchFields || [],
    sortBy: query.sortBy || 'id',
    descending: query.descending === true,
    limit: query.limit,
    offset: query.offset
  })
  return {
    get: (table, id) => row(storageGet({table, id})),
    getPublic: (table, id) => row(storageGetPublic({table, id})),
    set(table, data) {
      storageSet({table, dataJson: JSON.stringify(data)})
      return data
    },
    delete(table, id) {
      storageDelete({table, id})
    },
    page: (table, query) => page(storageGetPaginated(options(table, query))),
    publicPage: (table, sourceId, query) =>
      page(storageGetPublicPaginated({...options(table, query), sourceId})),
    id: () => randomId({prefix: 'd'}).id,
    now: () => Number(now().timestamp)
  }
}
