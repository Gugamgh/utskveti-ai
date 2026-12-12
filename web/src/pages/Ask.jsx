import { useState } from 'react'
import { api } from '../api.js'

const EXAMPLES = ['რატომ გაიზარდა ხარჯი ამ კვირაში?', 'რომელ ხაზზე ვკარგავთ ყველაზე მეტს?', 'რა გვაჩერებს ყველაზე ხშირად?']

export default function Ask({ cid }) {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async (q) => {
    setBusy(true)
    setQuestion(q)
    try {
      setAnswer(await api.ask(cid, q))
    } catch (e) {
      setAnswer({ answer: `შეცდომა: ${e.message}`, tool_calls: [] })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid max-w-3xl gap-4">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (question.trim()) submit(question) }}>
        <input
          id="question"
          className="min-w-0 flex-1 rounded border border-concrete-300 bg-white px-3 py-2"
          placeholder="მაგ. სად ვკარგავთ ყველაზე მეტს?"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button disabled={busy} className="rounded bg-concrete-900 px-4 py-2 text-white disabled:opacity-50">
          {busy ? 'ვფიქრობ…' : 'კითხვა'}
        </button>
      </form>
      <div className="flex flex-wrap gap-2">
        {EXAMPLES.map((q) => (
          <button key={q} className="rounded-full border border-concrete-300 bg-white px-3 py-1 text-sm" onClick={() => submit(q)}>{q}</button>
        ))}
      </div>
      {answer && (
        <div className="rounded border border-concrete-300 bg-white p-4">
          <p className="whitespace-pre-wrap">{answer.answer}</p>
          {answer.tool_calls.length > 0 && (
            <p className="mt-3 text-xs text-concrete-500">
              მონაცემები: {answer.tool_calls.map((t) => t.name).join(', ')}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
