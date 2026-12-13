// All backend calls. Endpoints are documented in CONTRACT.md.

// ---- PIN (backend WEB_PIN): kept for this browser tab only, sent as X-PIN on every call
const PIN_KEY = 'utskveta_pin'
export const getPin = () => sessionStorage.getItem(PIN_KEY) ?? ''
export const setPin = (pin) => (pin ? sessionStorage.setItem(PIN_KEY, pin) : sessionStorage.removeItem(PIN_KEY))
export const PIN_REQUIRED = 'utskveta:pin-required' // window event; App shows the PIN screen

async function send(method, path, { json, form } = {}) {
  const headers = {}
  if (getPin()) headers['X-PIN'] = getPin()
  if (json !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: json !== undefined ? JSON.stringify(json) : form,
  })
  if (res.status === 401) {
    setPin('')
    window.dispatchEvent(new Event(PIN_REQUIRED))
  }
  return res
}

async function fail(res) {
  const data = await res.json().catch(() => null)
  const err = new Error(typeof data?.detail === 'string' ? data.detail : JSON.stringify(data?.detail ?? res.statusText))
  err.status = res.status
  err.fieldErrors = data?.detail?.field_errors ?? null // 422: [{key, error}]
  return err
}

async function call(method, path, body) {
  const res = await send(method, path, { json: body })
  if (!res.ok) throw await fail(res)
  return res.json()
}

// Fetch a file with the PIN header and hand it to the browser as a download.
export async function download(url) {
  const res = await send('GET', url.replace(/^\/api/, ''))
  if (!res.ok) throw await fail(res)
  const name = res.headers.get('content-disposition')?.match(/filename="?([^";]+)"?/)?.[1] ?? 'export.csv'
  const href = URL.createObjectURL(await res.blob())
  const a = Object.assign(document.createElement('a'), { href, download: name })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

const c = (cid) => `/companies/${cid}`

// Download URLs for accounting software (FINA / ORIS / 1C). kind: 'records' | 'stock'
export const exportUrl = (cid, kind, { from, to } = {}) => {
  const q = new URLSearchParams(Object.entries({ from, to }).filter(([, v]) => v))
  return `/api${c(cid)}/export/${kind}.csv${q.size ? `?${q}` : ''}`
}

export const api = {
  companies: () => call('GET', '/companies'),
  config: (cid) => call('GET', `${c(cid)}/config`),
  saveConfig: (cid, cfg) => call('PUT', `${c(cid)}/config`, cfg),
  records: (cid, limit = 50) => call('GET', `${c(cid)}/records?limit=${limit}`),
  // extra: { shift_date?, author?, raw_text? }
  createRecord: (cid, values, extra = {}) =>
    call('POST', `${c(cid)}/records`, { source: 'web', status: 'confirmed', values, ...extra }),
  checkRecord: (cid, values) => call('POST', `${c(cid)}/records/check`, { values }),
  alerts: (cid, limit = 20) => call('GET', `${c(cid)}/alerts?limit=${limit}`),
  stock: (cid) => call('GET', `${c(cid)}/stock`),
  purchaseRequests: (cid) => call('GET', `${c(cid)}/purchase-requests`),
  orders: (cid) => call('GET', `${c(cid)}/orders`),
  // order: { customer, product (id), qty, due_date: YYYY-MM-DD }
  createOrder: (cid, order) => call('POST', `${c(cid)}/orders`, order),
  // multipart upload: .xlsx / .csv → {imported, skipped, errors, mapping, mapping_source}
  importFile: async (cid, file) => {
    const form = new FormData()
    form.append('file', file)
    const res = await send('POST', `${c(cid)}/import`, { form })
    if (!res.ok) throw await fail(res)
    return res.json()
  },
  decide: (cid, id, decision) => call('POST', `${c(cid)}/purchase-requests/${id}/${decision}`),
  analytics: (cid, name, params = {}) =>
    call('GET', `${c(cid)}/analytics/${name}?${new URLSearchParams(params)}`),
  dailyReport: (cid) => call('GET', `${c(cid)}/report/daily`),
  ask: (cid, question) => call('POST', `${c(cid)}/ask`, { question }),
  // incidents („ავარია“ / „ჩაირთო“): {id, line, line_name, reason, started_at, duration_min, cost_per_hour_gel, loss_gel, …}
  activeIncidents: (cid) => call('GET', `${c(cid)}/incidents/active`),
  openIncident: (cid, line, reason) => call('POST', `${c(cid)}/incidents`, { line, reason, reported_by: 'ვებ-პანელი' }),
  incidents: (cid, limit = 10) => call('GET', `${c(cid)}/incidents?limit=${limit}`),
  resolveIncident: (cid, id) => call('POST', `${c(cid)}/incidents/${id}/resolve`),
  onboardingDraft: (description, company_id, name) =>
    call('POST', '/onboarding/draft', { description, company_id, name }),
}

// Georgian number format, independent of the browser's locale support: 14 200 · 34,6
export const num = (x, digits = 1) => {
  if (x == null || !Number.isFinite(Number(x))) return '—'
  return Number(x)
    .toLocaleString('en-US', { maximumFractionDigits: digits })
    .replace(/,/g, '\u00a0') // thousands: non-breaking space
    .replace('.', ',') // decimal comma
}

export const gel = (x) => `${num(x, 0)} ₾`

// Backend field error codes (engine.py / importing.py) -> Georgian
const FIELD_ERRORS = {
  required: 'სავალდებულოა',
  'not a number': 'უნდა იყოს რიცხვი',
  negative: 'არ შეიძლება იყოს უარყოფითი',
  'not one of options': 'სიაში არ არის',
  'bad date': 'თარიღი ვერ წავიკითხე',
  'unknown lines item': 'ასეთი ხაზი/დანადგარი არ არის',
  'unknown products item': 'ასეთი პროდუქტი არ არის',
  'unknown shifts item': 'ასეთი ცვლა არ არის',
}
export const fieldError = (code) => FIELD_ERRORS[code] ?? code

// "2026-12-12" or "2026-12-12T17:30:01" -> "12.12.2026"
export const date = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('.') : '—')

// "2026-12-12T17:30:01" -> "12.12.2026 17:30"
export const dateTime = (iso) => (iso ? `${date(iso)}${iso.length > 10 ? ` ${iso.slice(11, 16)}` : ''}` : '—')
