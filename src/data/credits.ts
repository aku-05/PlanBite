// Everything the "Sources & credits" page lists (/sources).
// References follow APA 7th edition. The same list is in the PlanBite references (APA 7) document.

export interface Reference {
  author: string // person or organization, already in APA form ("Beer, I.", "FAGE USA")
  year: string // "2021" or "n.d."
  title: string // shown in italics
  kind: string // the description in square brackets, e.g. "Photograph"
  site: string // site name; leave empty when it is the same as the author
  url: string
}

export interface PhotoCredit extends Reference {
  recipe: string // must match the recipe name in Supabase, so the page can show the thumbnail
}

// Recipe photos shown on the home page, in the same order as the home page
export const photoCredits: PhotoCredit[] = [
  {
    recipe: 'Banana Oatmeal',
    author: 'Bensel, C.',
    year: '2021',
    title: 'Banana oatmeal',
    kind: 'Photograph',
    site: 'EatingWell',
    url: 'https://www.eatingwell.com/recipe/7910063/banana-oatmeal/',
  },
  {
    recipe: 'Scrambled Eggs on Toast',
    author: 'etiennevoss',
    year: '2014',
    title: 'Soft scrambled eggs on brown toast on white plate',
    kind: 'Stock photograph, ID 500309599',
    site: 'iStock',
    url: 'https://www.istockphoto.com/photo/soft-scrambled-eggs-on-brown-toast-gm500309599-43148634',
  },
  {
    recipe: 'Berry Yogurt Bowl',
    author: 'FAGE USA',
    year: 'n.d.',
    title: 'Mixed berry yogurt bowl',
    kind: 'Photograph',
    site: '',
    url: 'https://usa.fage/recipes/greek-yogurt-recipes/mixed-berry-yogurt-bowl',
  },
  {
    recipe: 'Chickpea Cucumber Salad',
    author: 'Nentwich, L.',
    year: '2023',
    title: 'Healthy chickpea feta cucumber tomato salad',
    kind: 'Photograph',
    site: "Lisa's Healthy Kitchen",
    url: 'https://www.lisashealthykitchen.com/chickpea-salad-with-feta-cheese-cucumber-and-tomatoes/',
  },
  {
    recipe: 'Veggie Omelette',
    author: 'Bush, A.',
    year: 'n.d.',
    title: 'Vegetable omelette',
    kind: 'Photograph',
    site: 'Olive Magazine',
    url: 'https://www.olivemagazine.com/recipes/healthy/vegetable-omelette/',
  },
  {
    recipe: 'Chicken Fried Rice',
    author: 'Hardin, B.',
    year: '2024',
    title: 'Chicken fried rice',
    kind: 'Photograph',
    site: 'Easy Chicken Recipes',
    url: 'https://easychickenrecipes.com/easy-chicken-fried-rice-recipe/',
  },
  {
    recipe: 'Black Bean Quesadilla',
    author: 'The Happy Pear',
    year: '2021',
    title: 'Creamy spiced black bean quesadilla',
    kind: 'Photograph',
    site: '',
    url: 'https://thehappypear.ie/plant-based-and-vegan-recipes/black-bean-quesadilla/',
  },
  {
    recipe: 'Tomato Basil Soup',
    author: 'Beer, I.',
    year: '2018',
    title: 'Tomato basil soup',
    kind: 'Photograph',
    site: 'The Cozy Apron',
    url: 'https://thecozyapron.com/tomato-basil-soup/',
  },
  {
    recipe: 'Tomato Garlic Pasta',
    author: 'Ilic, M.',
    year: '2024',
    title: 'Easy creamy tomato garlic pasta recipe',
    kind: 'Photograph',
    site: "Maja's Recipes",
    url: 'https://majasrecipes.com/easy-and-creamy-tomato-garlic-pasta-recipe/',
  },
  {
    recipe: 'Baked Salmon with Broccoli',
    author: 'taste.com.au',
    year: 'n.d.',
    title: 'One-pan salmon and broccoli bake',
    kind: 'Photograph',
    site: '',
    url: 'https://www.taste.com.au/recipes/one-pan-salmon-broccoli-bake/m8i624wf',
  },
  {
    recipe: 'Beef Tacos',
    author: 'Courtney',
    year: '2020',
    title: 'Classic ground beef tacos',
    kind: 'Photograph',
    site: 'Love and Good Stuff',
    url: 'https://loveandgoodstuff.com/classic-ground-beef-tacos/',
  },
  {
    recipe: 'Lemon Garlic Chicken with Rice',
    author: 'Southern Cast Iron',
    year: '2019',
    title: 'Lemon-garlic chicken and rice',
    kind: 'Photograph',
    site: '',
    url: 'https://southerncastiron.com/lemon-garlic-chicken-and-rice/',
  },
]

// Data and other sources used by the site
export const dataSources: (Reference & { note: string })[] = [
  {
    author: 'Health Canada',
    year: '2015',
    title: 'Canadian Nutrient File (CNF), 2015',
    kind: 'Data set',
    site: 'Government of Canada',
    url: 'https://food-nutrition.canada.ca/cnf-fce/',
    note: 'Nutrient values per 100 g for every ingredient, read through the CNF API (food-nutrition.canada.ca/api/canadian-nutrient-file). All nutrition values on PlanBite are estimates calculated from these values.',
  },
  {
    author: 'Google Fonts',
    year: 'n.d.',
    title: 'Nunito',
    kind: 'Typeface',
    site: 'Google',
    url: 'https://fonts.google.com/specimen/Nunito',
    note: 'The font used across the site (SIL Open Font License).',
  },
]

export const logoCredit = {
  author: 'Pedro Tobar Baires',
  note: 'The PlanBite logo and its opening animation were designed and animated by Pedro Tobar Baires, a member of Team Dynamite. They are original work made for this project.',
}
