import { createClient } from 'npm:@supabase/supabase-js@2'

const API = 'https://food-nutrition.canada.ca/api/canadian-nutrient-file'
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// ingredients column -> CNF nutrient_name (same names as cnf.ts)
const NUTRIENTS: Record<string, string> = {
  calories_100g: 'ENERGY (KILOCALORIES)',
  protein_100g: 'PROTEIN',
  carbs_100g: 'CARBOHYDRATE, TOTAL (BY DIFFERENCE)',
  fat_100g: 'FAT (TOTAL LIPIDS)',
  sodium_100g: 'SODIUM',
  sat_fat_100g: 'FATTY ACIDS, SATURATED, TOTAL',
  trans_fat_100g: 'FATTY ACIDS, TRANS, TOTAL',
}

// the fields we read from the CNF API rows
interface CnfFood { food_code: number; food_description: string }
interface CnfNutrientName { nutrient_name_id: number; nutrient_name: string }
interface CnfAmount { food_code: number; nutrient_name_id: number; nutrient_value: string }
interface CnfMeasure { food_code: number; measure_name: string; conversion_factor_value: string | number }

// stays in memory while the function is warm
let foods: CnfFood[] | null = null
let nutrientNames: CnfNutrientName[] | null = null

async function cnf<T>(path: string): Promise<T[]> {
  const res = await fetch(`${API}/${path}`, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`CNF API ${res.status} for ${path}`)
  const j = await res.json()
  return Array.isArray(j) ? j : [j]
}

async function search(q: string) {
  foods ??= await cnf<CnfFood>('food/?lang=en&type=json')
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const score = (d: string) => d.length - (/\braw\b/i.test(d) ? 100 : 0) // raw foods first
  return foods
    .filter((f) => words.every((w) => String(f.food_description).toLowerCase().includes(w)))
    .sort((a, b) => score(a.food_description) - score(b.food_description))
    .slice(0, 15)
    .map((f) => ({ food_code: f.food_code, description: f.food_description }))
}

function gramsPerMl(measures: CnfMeasure[], hint?: string) {
  const all = measures.flatMap((m) => {
    const f = Number(m.conversion_factor_value)
    const h = /(\d+(?:\.\d+)?)\s*ml/i.exec(m.measure_name)
    return h && f > 0 ? [{ name: m.measure_name as string, gpm: (f * 100) / parseFloat(h[1]) }] : []
  })
  const pool = hint ? all.filter((c) => c.name.toLowerCase().includes(hint.toLowerCase())) : all
  if (!pool.length) return null
  const v = pool.map((c) => c.gpm).sort((a, b) => a - b)
  if ((v[v.length - 1] - v[0]) / v[v.length - 1] > 0.03) return null // measures disagree: ask a human
  return v[Math.floor(v.length / 2)]
}

function gramsPerWhole(measures: CnfMeasure[], hint?: string) {
  if (!hint) return null
  const m = measures.find(
    (x) => Number(x.conversion_factor_value) > 0 && x.measure_name.toLowerCase().includes(hint.toLowerCase()),
  )
  if (!m) return null
  const count = /^\s*(\d+(?:\.\d+)?)\s+\D/.exec(m.measure_name)
  return (Number(m.conversion_factor_value) * 100) / (count ? parseFloat(count[1]) : 1)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const url = Deno.env.get('SUPABASE_URL')!
    // only admins may call this
    const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    })
    const { data: isAdmin } = await asUser.rpc('is_admin')
    if (!isAdmin) return json({ error: 'Admins only' }, 403)

    const body = await req.json()

    if (body.action === 'search') return json({ matches: await search(String(body.query ?? '')) })

    if (body.action === 'apply') {
      const code = Number(body.food_code)
      nutrientNames ??= await cnf<CnfNutrientName>('nutrientname/?lang=en&type=json')
      const idToCol = new Map<number, string>()
      for (const [col, name] of Object.entries(NUTRIENTS)) {
        const row = nutrientNames.find((r) => String(r.nutrient_name).trim().toUpperCase() === name)
        if (!row) return json({ error: `CNF nutrient not found: ${name}` }, 500)
        idToCol.set(row.nutrient_name_id, col)
      }

      // keep only this food's rows, in case the API ignores the id filter
      const amounts = (await cnf<CnfAmount>(`nutrientamount/?lang=en&type=json&id=${code}`)).filter((r) => r.food_code === code)
      const measures = (await cnf<CnfMeasure>(`servingsize/?lang=en&type=json&id=${code}`)).filter((r) => r.food_code === code)
      if (!amounts.length) return json({ error: `No nutrient data for food code ${code}` }, 404)

      const update: Record<string, unknown> = { cnf_food_code: code }
      for (const col of Object.keys(NUTRIENTS)) update[col] = null
      for (const a of amounts) {
        const col = idToCol.get(a.nutrient_name_id)
        const v = parseFloat(a.nutrient_value)
        if (col && !Number.isNaN(v)) update[col] = v
      }
      foods ??= await cnf<CnfFood>('food/?lang=en&type=json')
      update.cnf_description = foods.find((f) => f.food_code === code)?.food_description ?? null
      update.grams_per_ml = body.grams_per_ml ?? gramsPerMl(measures, body.measure_hint)
      update.grams_per_whole = body.grams_per_whole ?? gramsPerWhole(measures, body.whole_measure)

      const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
      const { error } = await admin.from('ingredients').update(update).eq('id', body.ingredient_id)
      if (error) return json({ error: error.message }, 500)

      const options = measures.filter((m) => Number(m.conversion_factor_value) > 0).map((m) => m.measure_name)
      const warnings: string[] = []
      if (update.grams_per_ml == null)
        warnings.push(`No cup/tbsp/tsp/ml conversion found. Pick a measure hint or enter g per ml. Options: ${options.join(' | ')}`)
      if (update.grams_per_whole == null)
        warnings.push(`No "whole" weight set (only needed if recipes use "whole"). Options: ${options.join(' | ')}`)
      for (const col of Object.keys(NUTRIENTS))
        if (update[col] == null) warnings.push(`CNF has no value for ${col}`)
      return json({ ok: true, description: update.cnf_description, warnings })
    }
    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500)
  }
})
