import { useState } from 'react'
import { api } from '../api.js'

const EXAMPLE = 'კაბელის ქარხანა გვაქვს: ადიდვის და შეგრეხვის დანადგარი, ორი ექსტრუდერი. ვამზადებთ ВВГ 3x2.5 და 3x4 კაბელს. ვხარჯავთ სპილენძს და PVC გრანულას. ორი 12-საათიანი ცვლა. ხშირად ვჩერდებით გადაწყობის გამო.'

export default function Onboarding({ onCompanySaved }) {
  const [description, setDescription] = useState(EXAMPLE)
  const [companyId, setCompanyId] = useState('cable-new')
  const [draft, setDraft] = useState(null) // { text, valid, errors }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const generate = async () => {
    setBusy(true)
    setError(null)
    try {
      const r = await api.onboardingDraft(description, companyId)
      setDraft({ text: JSON.stringify(r.config, null, 2), valid: r.valid, errors: r.errors })
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const save = async () => {
    setError(null)
    try {
      const cfg = JSON.parse(draft.text)
      await api.saveConfig(cfg.id, cfg)
      onCompanySaved(cfg.id)
    } catch (e) {
      setError(e.message)
    }
  }

  return (
    <div className="grid gap-4">
      <p className="max-w-3xl text-concrete-500">
        აღწერეთ ქარხანა ჩვეულებრივი ენით. AI ააწყობს ხაზებს, პროდუქციას, ცვლის ანგარიშის ველებს და ნორმებს.
        შეამოწმეთ, საჭიროების შემთხვევაში შეასწორეთ და შეინახეთ.
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="grid content-start gap-3">
          <label className="grid gap-1 text-sm">
            კომპანიის id (ლათინურად)
            <input id="company-id" className="rounded border border-concrete-300 bg-white px-3 py-2" value={companyId} onChange={(e) => setCompanyId(e.target.value)} />
          </label>
          <label className="grid gap-1 text-sm">
            ქარხნის აღწერა
            <textarea id="description" rows={9} className="rounded border border-concrete-300 bg-white px-3 py-2" value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <button disabled={busy} onClick={generate} className="justify-self-start rounded bg-concrete-900 px-4 py-2 text-white disabled:opacity-50">
            {busy ? 'AI აწყობს…' : 'კონფიგურაციის აწყობა'}
          </button>
          {error && <p className="rounded bg-red-100 p-3 text-sm text-red-800">{error}</p>}
        </div>
        {draft && (
          <div className="grid content-start gap-3">
            {/* TODO(CC3): replace raw JSON with a readable "აი რა გავიგე" review (lines, products, fields, norms) */}
            <div className={`rounded p-3 text-sm ${draft.valid ? 'bg-green-100 text-green-900' : 'bg-amber-100 text-amber-900'}`}>
              {draft.valid ? 'კონფიგურაცია ვალიდურია.' : `შესასწორებელია: ${draft.errors.join('; ')}`}
            </div>
            <textarea id="draft" rows={22} spellCheck={false} className="rounded border border-concrete-300 bg-white px-3 py-2 font-mono text-xs" value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
            <button onClick={save} className="justify-self-start rounded bg-signal px-4 py-2 text-white">დამტკიცება და შენახვა</button>
          </div>
        )}
      </div>
    </div>
  )
}
