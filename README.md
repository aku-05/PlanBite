# PlanBite

PlanBite is a recipe website that ranks recipes by how well they match the ingredients, kitchen equipment and mealtime a visitor picks. Visitors can browse, search and filter recipes, rate them, pick several to see combined nutrition and a shopping list, download them as a PDF, and suggest new recipes, all without an account. Administrators sign in to manage recipes and ingredient data, approve suggestions and see site statistics.

Built by Team Dynamite (INFO-5103, Fanshawe College): Kamolchanok Sirikulwattananon, Akyikat Kurmanbekova, Javier (Adrian) Onofre Chable, Pedro Tobar Baires.

## Tech stack

| Part | Version |
| --- | --- |
| Node.js | 22.18+ or 24.12+ |
| Vue | 3.5 |
| Vue Router | 5.3 |
| Vite | 8.x |
| TypeScript | 6.0 |
| Supabase JS | 2.117 |
| Supabase Postgres | 17.6 |
| Supabase Edge Function (`cnf-enrich`) | Deno |

Nutrition data comes from Health Canada's Canadian Nutrient File (CNF, 2015) through its public API.

## Set up locally

```sh
git clone <repo-url> plan-bite
cd plan-bite
npm install
cp .env.example .env        # then fill in your Supabase URL and anon key
npm run dev                 # http://localhost:5173
```

### Database (new Supabase project)

Run these in the Supabase SQL editor (suggested order; check it against how your project was built):

1. `supabase/planbite_schema.sql` (tables, Row Level Security, admin check, suggestions)
2. `supabase/seed.sql` (12 starter recipes, ingredients, equipment)
3. `supabase/ratings_setup.sql`
4. `supabase/ranked_recipes.sql` (the `rank_recipes` matching function), then `supabase/ranked_recipes_tests.sql` to check it
5. `supabase/analytics.sql` (search/view tracking and the admin overview)
6. `supabase/cnf_migration.sql`, `supabase/ingredients_backfill.sql`, then `supabase/nutrition_update.sql` (CNF nutrition)

Then:

- Create a public Storage bucket called `recipe-images`.
- Create the admin user in Supabase Auth and add its id to the `admins` table.
- Deploy the edge function: `supabase functions deploy cnf-enrich`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the built site |
| `npm run lint` | oxlint + ESLint |
| `npm run cnf` | Rebuild `supabase/nutrition_update.sql` from the CNF API |

## Deploying

`public/_redirects` sends every address to `index.html`, so page refreshes work on Netlify-style hosts.

## Credits

- Nutrition values: Health Canada, Canadian Nutrient File (2015). All values shown are estimates.
- Logo: Pedro Tobar Baires.
- Recipe photos and other references: see the Sources & credits page (`/sources`, data in `src/data/credits.ts`).
