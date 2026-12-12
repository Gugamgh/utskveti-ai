// All backend calls. Endpoints are documented in CONTRACT.md.

async function call(method, path, body) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(typeof data?.detail === 'string' ? data.detail : JSON.stringify(data?.detail))
  return data
}

const c = (cid) => `/companies/${cid}`

export const api = {
  companies: () => call('GET', '/companies'),
  config: (cid) => call('GET', `${c(cid)}/config`),
  saveConfig: (cid, cfg) => call('PUT', `${c(cid)}/config`, cfg),
  records: (cid, limit = 50) => call('GET', `${c(cid)}/records?limit=${limit}`),
  createRecord: (cid, values) => call('POST', `${c(cid)}/records`, { source: 'web', values }),
  alerts: (cid, limit = 20) => call('GET', `${c(cid)}/alerts?limit=${limit}`),
  stock: (cid) => call('GET', `${c(cid)}/stock`),
  purchaseRequests: (cid) => call('GET', `${c(cid)}/purchase-requests`),
  decide: (cid, id, decision) => call('POST', `${c(cid)}/purchase-requests/${id}/${decision}`),
  analytics: (cid, name, params = {}) =>
    call('GET', `${c(cid)}/analytics/${name}?${new URLSearchParams(params)}`),
  dailyReport: (cid) => call('GET', `${c(cid)}/report/daily`),
  ask: (cid, question) => call('POST', `${c(cid)}/ask`, { question }),
  onboardingDraft: (description, company_id, name) =>
    call('POST', '/onboarding/draft', { description, company_id, name }),
}

export const gel = (x) =>
  `${Math.round(x).toLocaleString('ka-GE').replace(/ |,/g, ' ')} ₾`

export const num = (x, digits = 1) =>
  x == null ? '—' : Number(x).toLocaleString('ka-GE', { maximumFractionDigits: digits })
