// Resume un itinerario en una frase con Claude (modelo rápido).
// Requiere el secreto ANTHROPIC_API_KEY: `supabase secrets set ANTHROPIC_API_KEY=...`
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)

  // Exige una sesión real (anónima o no): la llave publishable sola no basta.
  const bearer = req.headers.get('Authorization') ?? ''
  const who = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, {
    headers: { Authorization: bearer, apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? '' },
  })
  if (!who.ok) return json({ error: 'Se requiere una sesión' }, 401)

  const key = Deno.env.get('ANTHROPIC_API_KEY')
  if (!key) return json({ error: 'Falta ANTHROPIC_API_KEY' }, 500)

  let itinerary: unknown
  try {
    ;({ itinerary } = await req.json())
  } catch {
    return json({ error: 'JSON inválido' }, 400)
  }
  if (typeof itinerary !== 'string' || itinerary.length < 10 || itinerary.length > 2000) {
    return json({ error: 'itinerary debe ser texto de 10 a 2000 caracteres' }, 400)
  }

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'claude-haiku-5-5',
      max_tokens: 120,
      system:
        'Resumes itinerarios de transporte público en una sola frase en español, clara y sin adornos. ' +
        'Menciona la hora de llegada y el riesgo principal. No inventes datos que no estén en el itinerario.',
      messages: [{ role: 'user', content: itinerary }],
    }),
  })
  if (!res.ok) return json({ error: `Anthropic respondió ${res.status}` }, 502)
  const data = await res.json()
  const text = data.content?.find((c: { type: string }) => c.type === 'text')?.text?.trim()
  return json({ summary: text ?? '' })
})
