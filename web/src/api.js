// All backend calls. Endpoints are documented in CONTRACT.md.

async function call(method, path, body) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const err = new Error(typeof data?.detail === 'string' ? data.detail : JSON.stringify(data?.detail ?? res.statusText))
    err.status = res.status
    err.fieldErrors = data?.detail?.field_errors ?? null // 422: [{key, error}]
    throw err
  }
  return data
}

const c = (cid) => `/companies/${cid}`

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
  decide: (cid, id, decision) => call('POST', `${c(cid)}/purchase-requests/${id}/${decision}`),
  analytics: (cid, name, params = {}) =>
    call('GET', `${c(cid)}/analytics/${name}?${new URLSearchParams(params)}`),
  dailyReport: (cid) => call('GET', `${c(cid)}/report/daily`),
  ask: (cid, question) => call('POST', `${c(cid)}/ask`, { question }),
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

// "2026-12-12" or "2026-12-12T17:30:01" -> "12.12.2026"
export const date = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('.') : '—')

// "2026-12-12T17:30:01" -> "12.12.2026 17:30"
export const dateTime = (iso) => (iso ? `${date(iso)}${iso.length > 10 ? ` ${iso.slice(11, 16)}` : ''}` : '—')
