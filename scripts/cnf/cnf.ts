import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const CACHE_DIR = path.join(HERE, 'cache')
const MAP_FILE = path.join(HERE, 'ingredient-map.json')
const OUT_FILE = path.join(HERE, '..', '..', 'supabase', 'nutrition_update.sql')
const API_BASE = (
  process.env.CNF_API_BASE ?? 'https://food-nutrition.canada.ca/api/canadian-nutrient-file'
).replace(/\/+$/, '')

/** Canadian metric cooking measures, in millilitres. */
const ML_PER_UNIT: Record<string, number> = { cup: 250, tbsp: 15, tsp: 5 }

/**
 * The nutrients we store on `recipes`. `names` must match nutrient_name in the
 * CNF (case-insensitive). If one is not found the script stops and tells you;
 * look names up with the API: .../nutrientname/?lang=en&type=json
 */
const NUTRIENTS = {
  calories: { names: ['ENERGY (KILOCALORIES)'], unit: 'kcal', decimals: 0 },
  protein_g: { names: ['PROTEIN'], unit: 'g', decimals: 1 },
  carbs_g: { names: ['CARBOHYDRATE, TOTAL (BY DIFFERENCE)'], unit: 'g', decimals: 1 },
  fat_g: { names: ['FAT (TOTAL LIPIDS)'], unit: 'g', decimals: 1 },
  sodium_mg: { names: ['SODIUM'], unit: 'mg', decimals: 0 },
  saturated_fat_g: { names: ['FATTY ACIDS, SATURATED, TOTAL'], unit: 'g', decimals: 1 },
  trans_fat_g: { names: ['FATTY ACIDS, TRANS, TOTAL'], unit: 'g', decimals: 1 },
} as const

type NutrientKey = keyof typeof NUTRIENTS
const KEYS = Object.keys(NUTRIENTS) as NutrientKey[]
type Totals = Record<NutrientKey, number>

interface MapEntry {
  foodCode: number | null
  measureHint?: string | null
  wholeMeasure?: string | null
  gramsPerMl?: number | null
  gramsPerWhole?: number | null
  note?: string
}

interface FoodRow {
  food_code: number
  food_description: string
}
interface NutrientNameRow {
  nutrient_name_id: number
  nutrient_name: string
  unit: string
}
interface AmountRow {
  food_code: number
  nutrient_value: number
  nutrient_name_id: number
}
interface ServingRow {
  food_code: number
  conversion_factor_value: number
  measure_name: string
}

interface RecipeRow {
  id: number
  name: string
  servings: number | null
  calories: number | null
  recipe_ingredients: {
    quantity: number | null
    unit: string | null
    ingredients: { name: string }
  }[]
}

// ---------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------

function fail(message: string): never {
  console.error(`\nERROR: ${message}\n`)
  process.exit(1)
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const short = (s: string, n = 64) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const num = (v: unknown) => (typeof v === 'number' ? v : parseFloat(String(v)))

function asRows<T>(json: unknown): T[] {
  if (Array.isArray(json)) return json as T[]
  if (json && typeof json === 'object') return [json as T] // single-food answers are one object
  return []
}

// ---------------------------------------------------------------------
// API access with a local file cache
// ---------------------------------------------------------------------

let refresh = false

async function getJson(url: string): Promise<unknown> {
  let lastError = ''
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(180_000),
      })
      if (res.ok) return await res.json()
      lastError = `HTTP ${res.status} ${res.statusText}`
      if (res.status < 500 && res.status !== 429) break // not worth retrying
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e)
    }
    await sleep(1000 * attempt)
  }
  fail(
    `CNF API request failed:\n  ${url}\n  ${lastError}\n` +
      'If you see 401/403 the API may now need a key: check the CNF API guide on canada.ca.',
  )
}

function cachePath(key: string) {
  return path.join(CACHE_DIR, `${key.replace(/[^a-zA-Z0-9_-]/g, '_')}.json`)
}
function readCache<T>(key: string): T[] | null {
  if (refresh) return null
  const file = cachePath(key)
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as T[]) : null
}
function writeCache(key: string, rows: unknown[]) {
  fs.mkdirSync(CACHE_DIR, { recursive: true })
  fs.writeFileSync(cachePath(key), JSON.stringify(rows))
}

/** Endpoints that list everything (food, nutrientname). */
async function listAll<T>(endpoint: string): Promise<T[]> {
  const cached = readCache<T>(`${endpoint}-all`)
  if (cached) return cached
  console.log(`Downloading ${endpoint} list from the CNF API (cached afterwards)...`)
  const rows = asRows<T>(await getJson(`${API_BASE}/${endpoint}/?lang=en&type=json`))
  if (rows.length === 0) fail(`The CNF API returned nothing for "${endpoint}".`)
  writeCache(`${endpoint}-all`, rows)
  return rows
}

/** Endpoints that answer per food (nutrientamount, servingsize). */
async function rowsForFood<T extends { food_code: number }>(
  endpoint: string,
  foodCode: number,
): Promise<T[]> {
  // If an earlier answer contained every food, reuse it.
  const everything = readCache<T>(`${endpoint}-everything`)
  if (everything) return everything.filter((r) => r.food_code === foodCode)

  const cached = readCache<T>(`${endpoint}-${foodCode}`)
  if (cached) return cached

  await sleep(150) // be polite to a public service
  const raw = asRows<T>(await getJson(`${API_BASE}/${endpoint}/?lang=en&type=json&id=${foodCode}`))
  const codes = new Set(raw.map((r) => r.food_code))
  if (codes.size > 1) {
    // The API ignored the id filter and sent every food: keep it for next time.
    writeCache(`${endpoint}-everything`, raw)
    return raw.filter((r) => r.food_code === foodCode)
  }
  writeCache(`${endpoint}-${foodCode}`, raw)
  return raw
}

// ---------------------------------------------------------------------
// Nutrient names -> our columns
// ---------------------------------------------------------------------

async function resolveNutrients(): Promise<Map<number, NutrientKey>> {
  const rows = await listAll<NutrientNameRow>('nutrientname')
  const byId = new Map<number, NutrientKey>()
  for (const key of KEYS) {
    const wanted = NUTRIENTS[key].names.map((n) => n.toUpperCase())
    const row = rows.find((r) => wanted.includes(String(r.nutrient_name).trim().toUpperCase()))
    if (!row) {
      const hint = rows
        .filter((r) =>
          String(r.nutrient_name).toUpperCase().includes(key.split('_')[0].toUpperCase()),
        )
        .slice(0, 8)
        .map((r) => `   ${r.nutrient_name_id}  ${r.unit}  ${r.nutrient_name}`)
        .join('\n')
      fail(
        `Could not find the CNF nutrient for "${key}" (looked for: ${NUTRIENTS[key].names.join(' | ')}).\n` +
          (hint ? `Similar names:\n${hint}\n` : '') +
          'Update NUTRIENTS in cnf.ts.',
      )
    }
    if (String(row.unit).trim().toLowerCase() !== NUTRIENTS[key].unit) {
      console.warn(
        `WARNING: ${key} is in "${row.unit}" in the CNF, but the recipes column expects "${NUTRIENTS[key].unit}". Convert before trusting the numbers.`,
      )
    }
    byId.set(row.nutrient_name_id, key)
  }
  return byId
}

// ---------------------------------------------------------------------
// Household measures -> grams
// ---------------------------------------------------------------------

interface MlMeasure {
  name: string
  ml: number
  gramsPerMl: number
}

function mlMeasures(measures: ServingRow[]): MlMeasure[] {
  const out: MlMeasure[] = []
  for (const m of measures) {
    const factor = num(m.conversion_factor_value)
    const hit = /(\d+(?:\.\d+)?)\s*ml/i.exec(m.measure_name)
    if (!hit || !(factor > 0)) continue // factor 0 = "unspecified portion"
    const ml = parseFloat(hit[1])
    out.push({ name: m.measure_name, ml, gramsPerMl: (factor * 100) / ml })
  }
  return out
}

interface Resolved {
  value: number | null
  how: string
}

function resolveGramsPerMl(entry: MapEntry, measures: ServingRow[]): Resolved {
  if (entry.gramsPerMl != null) return { value: entry.gramsPerMl, how: 'manual' }
  const all = mlMeasures(measures)
  if (all.length === 0) {
    return {
      value: null,
      how: 'CNF has no millilitre measure for this food: set gramsPerMl by hand',
    }
  }
  const hint = entry.measureHint?.trim().toLowerCase()
  let pool = all
  if (hint) {
    pool = all.filter((c) => c.name.toLowerCase().includes(hint))
    if (pool.length === 0) {
      return {
        value: null,
        how: `no measure contains "${entry.measureHint}". Options: ${all.map((c) => `"${c.name}"`).join(', ')}`,
      }
    }
  } else {
    const plain = all.filter((c) => /^\s*\d+(?:\.\d+)?\s*ml\s*$/i.test(c.name))
    if (plain.length > 0) pool = plain
  }
  const values = pool.map((c) => c.gramsPerMl).sort((a, b) => a - b)
  const low = values[0]
  const high = values[values.length - 1]
  if ((high - low) / high > 0.03) {
    return {
      value: null,
      how: `several different measures (${pool.map((c) => `"${c.name}"`).join(', ')}): set measureHint`,
    }
  }
  const mid = values[Math.floor(values.length / 2)]
  const source = pool.find((c) => c.gramsPerMl === mid) ?? pool[0]
  return { value: mid, how: `CNF "${source.name}"` }
}

function resolveGramsPerWhole(entry: MapEntry, measures: ServingRow[]): Resolved {
  if (entry.gramsPerWhole != null) return { value: entry.gramsPerWhole, how: 'manual' }
  const wanted = entry.wholeMeasure?.trim().toLowerCase()
  if (!wanted) {
    return {
      value: null,
      how: 'set wholeMeasure (text of the one-piece measure, see "measures") or gramsPerWhole',
    }
  }
  const usable = measures.filter((m) => num(m.conversion_factor_value) > 0)
  const hit = usable.find((m) => m.measure_name.toLowerCase().includes(wanted))
  if (!hit) {
    return {
      value: null,
      how: `no measure contains "${entry.wholeMeasure}". Options: ${usable.map((m) => `"${m.measure_name}"`).join(', ')}`,
    }
  }
  const count = /^\s*(\d+(?:\.\d+)?)\s+\D/.exec(hit.measure_name)
  const pieces = count ? parseFloat(count[1]) : 1
  return {
    value: (num(hit.conversion_factor_value) * 100) / pieces,
    how: `CNF "${hit.measure_name}"`,
  }
}

function toGrams(
  quantity: number,
  unit: string,
  ml: Resolved,
  whole: Resolved,
): { grams: number | null; problem?: string } {
  if (unit === 'g') return { grams: quantity }
  if (unit === 'ml' || unit in ML_PER_UNIT) {
    if (ml.value == null) return { grams: null, problem: `volume measure: ${ml.how}` }
    return { grams: quantity * (unit === 'ml' ? 1 : ML_PER_UNIT[unit]) * ml.value }
  }
  if (unit === 'whole') {
    if (whole.value == null) return { grams: null, problem: `"whole": ${whole.how}` }
    return { grams: quantity * whole.value }
  }
  return { grams: null, problem: `unknown unit "${unit}"` }
}

// ---------------------------------------------------------------------
// Per-food data (nutrients + measures)
// ---------------------------------------------------------------------

interface FoodData {
  description: string
  per100: Partial<Totals>
  measures: ServingRow[]
}

function loadMap(): Record<string, MapEntry> {
  if (!fs.existsSync(MAP_FILE)) fail(`Missing ${MAP_FILE}`)
  return JSON.parse(fs.readFileSync(MAP_FILE, 'utf8')) as Record<string, MapEntry>
}

async function loadFoodData(map: Record<string, MapEntry>): Promise<Map<number, FoodData>> {
  const codes = [
    ...new Set(
      Object.values(map)
        .filter((m) => m.foodCode != null)
        .map((m) => m.foodCode as number),
    ),
  ]
  if (codes.length === 0)
    fail('ingredient-map.json has no foodCode filled in yet. Use "search" first.')

  const nutrientIds = await resolveNutrients()
  const foods = await listAll<FoodRow>('food')
  const descriptions = new Map(foods.map((f) => [f.food_code, f.food_description]))

  const result = new Map<number, FoodData>()
  for (const code of codes) {
    if (!descriptions.has(code))
      fail(`Food code ${code} does not exist in the CNF food list. Check ingredient-map.json.`)
    const amounts = await rowsForFood<AmountRow>('nutrientamount', code)
    const measures = await rowsForFood<ServingRow>('servingsize', code)
    const per100: Partial<Totals> = {}
    for (const a of amounts) {
      const key = nutrientIds.get(a.nutrient_name_id)
      const v = num(a.nutrient_value)
      if (key && !Number.isNaN(v)) per100[key] = v
    }
    result.set(code, { description: descriptions.get(code) as string, per100, measures })
  }
  return result
}

// ---------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------

async function cmdSearch(words: string[]) {
  if (words.length === 0) fail('Usage: npm run cnf -- search egg raw')
  const foods = await listAll<FoodRow>('food')
  const needles = words.map((w) => w.toLowerCase())
  const hits = foods
    .filter((f) => needles.every((n) => String(f.food_description).toLowerCase().includes(n)))
    .sort((a, b) => a.food_description.length - b.food_description.length)
  console.log(
    `${hits.length} match(es) for "${words.join(' ')}"` +
      (hits.length > 30 ? ' (showing the 30 shortest names)' : ''),
  )
  console.log('Code    Description')
  for (const f of hits.slice(0, 30))
    console.log(`${String(f.food_code).padEnd(7)} ${f.food_description}`)
  console.log(
    '\nPut the code into ingredient-map.json as "foodCode". Prefer RAW / as-purchased foods.',
  )
}

async function cmdMeasures(codeArg: string | undefined) {
  const code = Number(codeArg)
  if (!codeArg || Number.isNaN(code)) fail('Usage: npm run cnf -- measures <foodCode>')
  const foods = await listAll<FoodRow>('food')
  const food = foods.find((f) => f.food_code === code)
  if (!food) fail(`No food with code ${code}.`)
  const rows = await rowsForFood<ServingRow>('servingsize', code)
  console.log(
    `${food.food_code}  ${food.food_description}\nMeasures (grams = conversion factor x 100):\n`,
  )
  for (const r of rows) {
    const factor = num(r.conversion_factor_value)
    if (!(factor > 0)) continue
    const grams = factor * 100
    const ml = /(\d+(?:\.\d+)?)\s*ml/i.exec(r.measure_name)
    const extra = ml ? `   -> ${(grams / parseFloat(ml[1])).toFixed(3)} g/ml` : ''
    console.log(`${r.measure_name.padEnd(42)} ${grams.toFixed(1).padStart(8)} g${extra}`)
  }
  console.log(
    '\nUse measureHint to choose between several ml measures, wholeMeasure for one piece.',
  )
}

async function cmdCheck() {
  const map = loadMap()
  const data = await loadFoodData(map)
  const rows: Record<string, string>[] = []
  for (const [name, entry] of Object.entries(map)) {
    if (entry.foodCode == null) {
      rows.push({
        ingredient: name,
        code: '-',
        food: '(not mapped yet)',
        'g per ml': '',
        'g per whole': '',
      })
      continue
    }
    const d = data.get(entry.foodCode) as FoodData
    const ml = resolveGramsPerMl(entry, d.measures)
    const whole = resolveGramsPerWhole(entry, d.measures)
    rows.push({
      ingredient: name,
      code: String(entry.foodCode),
      food: d.description.slice(0, 48),
      'g per ml': short(ml.value != null ? `${ml.value.toFixed(3)} (${ml.how})` : `- (${ml.how})`),
      'g per whole': short(
        whole.value != null ? `${whole.value.toFixed(1)} (${whole.how})` : `- (${whole.how})`,
      ),
    })
  }
  console.table(rows)
  console.log(
    'A "-" is only a problem if a recipe uses that unit for the ingredient (compute will tell you).',
  )
}

async function loadRecipes(): Promise<RecipeRow[]> {
  const url = process.env.VITE_SUPABASE_URL
  const key = process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) {
    fail(
      'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Run through the npm script ("npm run cnf -- compute") so .env is loaded.',
    )
  }
  const { createClient } = await import('@supabase/supabase-js')
  const supabase = createClient(url, key)
  const { data, error } = await supabase
    .from('recipes')
    .select('id, name, servings, calories, recipe_ingredients(quantity, unit, ingredients(name))')
    .order('id')
  if (error) fail(`Supabase: ${error.message}`)
  return data as unknown as RecipeRow[]
}

async function cmdCompute(recalculateAll: boolean) {
  const map = loadMap()
  const data = await loadFoodData(map)

  const allRecipes = await loadRecipes()
  // Don't overwrite nutrition that is already filled in (e.g. typed by an admin).
  const recipes = recalculateAll ? allRecipes : allRecipes.filter((r) => r.calories == null)
  const alreadyDone = allRecipes.length - recipes.length
  if (alreadyDone > 0) {
    console.log(
      `Skipping ${alreadyDone} recipe(s) that already have nutrition (use --all to recalculate them).`,
    )
  }

  const warnings = new Set<string>()
  const sql: string[] = []
  const report: Record<string, string | number>[] = []
  const usedFoods = new Map<string, string>()
  let skipped = 0

  for (const r of recipes) {
    const servings = r.servings && r.servings > 0 ? r.servings : 1
    const totals = Object.fromEntries(KEYS.map((k) => [k, 0])) as Totals
    const problems: string[] = []

    for (const ri of r.recipe_ingredients) {
      const name = ri.ingredients.name
      const entry = map[name]
      if (!entry || entry.foodCode == null) {
        problems.push(`${name}: no foodCode in ingredient-map.json`)
        continue
      }
      if (ri.quantity == null || ri.unit == null) {
        problems.push(`${name}: quantity or unit is empty in the database`)
        continue
      }
      const food = data.get(entry.foodCode) as FoodData
      usedFoods.set(name, `${entry.foodCode}  ${food.description}`)
      const { grams, problem } = toGrams(
        ri.quantity,
        ri.unit,
        resolveGramsPerMl(entry, food.measures),
        resolveGramsPerWhole(entry, food.measures),
      )
      if (grams == null) {
        problems.push(`${name}: ${problem}`)
        continue
      }
      for (const k of KEYS) {
        const v = food.per100[k]
        if (v === undefined) {
          warnings.add(`${name}: CNF has no value for ${k} (counted as 0)`)
          continue
        }
        totals[k] += (grams * v) / 100
      }
    }

    if (problems.length > 0) {
      skipped++
      console.log(`\nSKIPPED "${r.name}" (id ${r.id}):`)
      problems.forEach((p) => console.log(`   - ${p}`))
      continue
    }

    const perServing = {} as Record<NutrientKey, number>
    for (const k of KEYS) {
      const f = 10 ** NUTRIENTS[k].decimals
      perServing[k] = Math.round((totals[k] / servings) * f) / f
    }
    const sets = KEYS.map((k) => `${k} = ${perServing[k]}`).join(', ')
    sql.push(`update recipes set ${sets} where id = ${r.id}; -- ${r.name.replace(/[\r\n]+/g, ' ')}`)
    report.push({ id: r.id, recipe: r.name, servings, ...perServing })
  }

  if (usedFoods.size > 0) {
    console.log('\nIngredient -> CNF food (check these are the right foods):')
    for (const [name, food] of [...usedFoods].sort()) console.log(`   ${name.padEnd(24)} ${food}`)
  }
  if (report.length > 0) {
    console.log('\nPer-serving nutrition:')
    console.table(report)
  }
  if (warnings.size > 0) {
    console.log('\nWarnings (review these):')
    warnings.forEach((w) => console.log(`   - ${w}`))
  }

  if (sql.length === 0)
    fail('No recipe could be calculated - fix the SKIPPED items above and run again.')

  const header = [
    '-- Nutrition per serving, calculated from the Canadian Nutrient File (Health Canada) via its public API.',
    '-- Estimates only: values are per-100 g CNF averages scaled to the recipe quantities.',
    `-- Generated ${new Date().toISOString().slice(0, 10)} by scripts/cnf/cnf.ts - review before running.`,
    'begin;',
  ]
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true })
  fs.writeFileSync(OUT_FILE, [...header, ...sql, 'commit;', ''].join('\n'))
  console.log(
    `\nWrote ${sql.length} update(s) to ${OUT_FILE}` +
      (skipped ? ` (${skipped} recipe(s) skipped)` : ''),
  )
}

async function cmdExportIngredients() {
  const map = loadMap()
  const data = await loadFoodData(map)
  const col: Record<NutrientKey, string> = {
    calories: 'calories_100g', protein_g: 'protein_100g', carbs_g: 'carbs_100g',
    fat_g: 'fat_100g', sodium_mg: 'sodium_100g', saturated_fat_g: 'sat_fat_100g',
    trans_fat_g: 'trans_fat_100g',
  }
  const q = (s: string) => `'${s.replace(/'/g, "''")}'`
  const lines: string[] = []
  for (const [name, entry] of Object.entries(map)) {
    if (entry.foodCode == null) continue
    const d = data.get(entry.foodCode) as FoodData
    const sets = [
      `cnf_food_code = ${entry.foodCode}`,
      `cnf_description = ${q(d.description)}`,
      ...KEYS.map((k) => `${col[k]} = ${d.per100[k] ?? 'null'}`),
      `grams_per_ml = ${resolveGramsPerMl(entry, d.measures).value ?? 'null'}`,
      `grams_per_whole = ${resolveGramsPerWhole(entry, d.measures).value ?? 'null'}`,
    ]
    lines.push(`update ingredients set ${sets.join(', ')} where lower(btrim(name)) = lower(${q(name)});`)
  }
  const out = path.join(HERE, '..', '..', 'supabase', 'ingredients_backfill.sql')
  fs.writeFileSync(out, ['begin;', ...lines, 'commit;', ''].join('\n'))
  console.log(`Wrote ${lines.length} update(s) to ${out}`)
}

// ---------------------------------------------------------------------

const rawArgs = process.argv.slice(2)
refresh = rawArgs.includes('--refresh')
const [command, ...args] = rawArgs.filter((a) => a !== '--refresh')

switch (command) {
  case 'search':
    await cmdSearch(args)
    break
  case 'measures':
    await cmdMeasures(args[0])
    break
  case 'check':
    await cmdCheck()
    break
  case 'compute':
    await cmdCompute(args.includes('--all'))
    break
  case 'export-ingredients':
    await cmdExportIngredients()
    break
  default:
    console.log(
      'Usage:\n' +
        '  npm run cnf -- search <words>      find CNF foods\n' +
        '  npm run cnf -- measures <code>     household measures and gram weights\n' +
        '  npm run cnf -- check               check ingredient-map.json (no database needed)\n' +
        '  npm run cnf -- compute [--all]     calculate and write supabase/nutrition_update.sql\n' +
        '  add --refresh to ignore cached API answers',
    )
}
