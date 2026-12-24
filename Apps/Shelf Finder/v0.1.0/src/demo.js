// What the demo cabinet starts with. Invented items, simulated tags.
const ITEMS = [
  ['E280-01', 'Vanilla extract', 'Baking', 's1'], ['E280-02', 'Soy sauce', 'Cooking', 's1'],
  ['E280-03', 'Rice vinegar', 'Cooking', 's1'], ['E280-04', 'Food coloring, blue', 'Baking', 's1'],
  ['E280-05', 'Eye drops', 'Bathroom', 's2'], ['E280-06', 'Mouthwash, travel size', 'Bathroom', 's2'],
  ['E280-07', 'Tin of buttons', 'Sewing', 's2'], ['E280-08', 'Sewing machine oil', 'Sewing', 's2'],
  ['E280-09', 'Wood glue', 'Workshop', 's3'], ['E280-10', 'Jar of small screws', 'Workshop', 's3'],
  ['E280-11', 'Ink bottle, black', 'Desk', 's3'],
]
export const demoItems = now => ITEMS.map(([tagId, name, category]) => ({ tagId, name, category, notes: '', createdAt: now, updatedAt: now }))
export const demoPlacements = () => ({ ...Object.fromEntries(ITEMS.map(i => [i[0], i[3]])), 'E280-99': 's2' }) // the last one is a tag nobody has named yet
