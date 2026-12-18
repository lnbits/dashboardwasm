import {createHost} from './host.js'
import {createDomain} from './domain.js'
const domain = createDomain(createHost())
function run(op, raw) {
  try {
    const request = JSON.parse(raw || '{}')
    if (!request || typeof request !== 'object' || Array.isArray(request))
      throw new Error('Invalid request.')
    const data = domain[op](request)
    if (op === 'dashboardManifest' || op === 'downloadQr')
      return JSON.stringify(data)
    return JSON.stringify({ok: true, data})
  } catch (error) {
    if (op === 'downloadQr')
      return JSON.stringify({status: 400, body: {detail: 'QR unavailable.'}})
    return JSON.stringify({
      ok: false,
      error:
        error.public === true
          ? error.message
          : 'The request could not be completed.'
    })
  }
}
export function listDashboards(request) {
  return run('listDashboards', request)
}
export function getDashboard(request) {
  return run('getDashboard', request)
}
export function createDashboard(request) {
  return run('createDashboard', request)
}
export function updateDashboard(request) {
  return run('updateDashboard', request)
}
export function deleteDashboard(request) {
  return run('deleteDashboard', request)
}
export function listItems(request) {
  return run('listItems', request)
}
export function getItem(request) {
  return run('getItem', request)
}
export function createItem(request) {
  return run('createItem', request)
}
export function updateItem(request) {
  return run('updateItem', request)
}
export function deleteItem(request) {
  return run('deleteItem', request)
}
export function dashboardManifest(request) {
  return run('dashboardManifest', request)
}
export function downloadQr(request) {
  return run('downloadQr', request)
}
export function getPublic(request) {
  return run('getPublic', request)
}
