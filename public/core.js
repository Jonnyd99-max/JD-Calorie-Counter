export const NUTRIENTS = ['calories', 'protein', 'carbs', 'fat'];
export const clone = value => structuredClone(value);
export const uid = () => crypto.randomUUID();
export function localDay(date = new Date()) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function scaleNutrition(food, grams) {
  if (!food || !Number.isFinite(grams) || grams <= 0) throw new Error('Enter a weight greater than zero.');
  return Object.fromEntries(NUTRIENTS.map(key => [key,
    Number.isFinite(food.per100g[key]) ? food.per100g[key] * grams / 100 : null]));
}
export function servingToGrams(food, portionId, count) {
  const portion = food.portions?.find(p => p.id === portionId);
  if (!portion || !Number.isFinite(portion.grams) || portion.grams <= 0 || !Number.isFinite(count) || count <= 0) throw new Error('This measure has no documented gram conversion.');
  return portion.grams * count;
}
export function labelFood({name, brand = '', basis = '100g', servingGrams, values, reference}) {
  if (!name?.trim() || !reference?.trim()) throw new Error('Add a food name and label reference.');
  const base = basis === 'serving' ? Number(servingGrams) : 100;
  if (!Number.isFinite(base) || base <= 0) throw new Error('A per-serving label needs a serving weight in grams.');
  const per100g = Object.fromEntries(NUTRIENTS.map(key => {
    const raw = values[key];
    if (raw === '' || raw === null || raw === undefined) return [key, null];
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > 10000) throw new Error('Label values must be non-negative numbers, or blank when unavailable.');
    return [key, n * 100 / base];
  }));
  return {id: uid(), name: name.trim(), brand: brand.trim(), source: 'User-confirmed nutrition label', reference: reference.trim(), sourceUrl: '', per100g,
    preparation: 'As labelled', portions: basis === 'serving' ? [{id:'label-serving', label:'1 labelled serving', grams:base}] : [], labelBasis:basis, originalLabel:clone(values), servingGrams:base};
}
export function itemNutrition(item) {
  if (!item.food || !Number.isFinite(item.grams) || item.grams <= 0) return Object.fromEntries(NUTRIENTS.map(k=>[k,null]));
  return scaleNutrition(item.food, item.grams);
}
export function sumItems(items) {
  const result = {};
  for (const key of NUTRIENTS) {
    let subtotal = 0, missing = 0;
    for (const item of items) { const v = itemNutrition(item)[key]; if (v === null) missing++; else subtotal += v; }
    result[key] = {value: missing ? null : subtotal, subtotal, missing};
  }
  return result;
}
export function quantityRange(items) {
  const estimated = items.filter(i => i.quantityStatus === 'estimated');
  if (!estimated.length) return null;
  if (estimated.some(i=>!Number.isFinite(i.minGrams) || !Number.isFinite(i.maxGrams) || i.minGrams <= 0 || i.minGrams > i.grams || i.maxGrams < i.grams || !i.rangeReason?.trim())) return {available:false};
  const low = sumItems(items.map(i=>({...i, grams:i.quantityStatus === 'estimated' ? i.minGrams : i.grams})));
  const high = sumItems(items.map(i=>({...i, grams:i.quantityStatus === 'estimated' ? i.maxGrams : i.grams})));
  return {available:true, low, high};
}
export function validateMeal(meal) {
  if (!meal.name?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(meal.date) || localDay(new Date(`${meal.date}T12:00:00`)) !== meal.date) throw new Error('Add a meal name and valid date.');
  if (!Array.isArray(meal.items) || !meal.items.length) throw new Error('Add at least one food.');
  for (const i of meal.items) {
    if (!i.food) throw new Error(`Choose a nutrition source for ${i.name || 'each food'}.`);
    if (!Number.isFinite(i.grams) || i.grams <= 0 || i.grams > 100000) throw new Error('Enter each food’s weight in grams.');
    if (!['confirmed','estimated'].includes(i.quantityStatus)) throw new Error('Choose a quantity status.');
    if (!['confirmed','uncertain'].includes(i.matchStatus)) throw new Error('Choose a food-match status.');
    if (i.quantityStatus === 'estimated' && !quantityRange([i]).available) throw new Error('Estimated quantities need a lower and upper weight and a reason for the range.');
  }
  return true;
}
export function reuseMeal(meal, date = localDay()) {
  const copy = clone(meal);
  return {...copy, id:uid(), date, favourite:false, createdAt:new Date().toISOString(), items:copy.items.map(i=>({...i,id:uid()}))};
}
// UK names shoppers type -> names used in the USDA (US) index.
export const UK_SYNONYMS = {aubergine:'eggplant',courgette:'zucchini',coriander:'cilantro',rocket:'arugula',prawn:'shrimp',prawns:'shrimp',mince:'ground',squash:'squash',crisps:'chips',chips:'fries',biscuit:'cookie',biscuits:'cookies',sweets:'candy',jam:'preserves',jelly:'gelatin',porridge:'oatmeal',swede:'rutabaga',mangetout:'snow peas',spring:'green',sultanas:'raisins',icing:'powdered',caster:'granulated',plain:'all-purpose',self:'self-rising',double:'heavy',single:'light',skimmed:'nonfat',semi:'reduced fat',full:'whole',fizzy:'soda',pop:'soda',bap:'roll',cob:'roll',butty:'sandwich',yoghurt:'yogurt',flavour:'flavor',fibre:'fiber',beetroot:'beets',broad:'fava',haricot:'navy',chickpea:'garbanzo',chickpeas:'garbanzo',aubergines:'eggplant',courgettes:'zucchini',peppers:'peppers',minced:'ground',streaky:'bacon',gammon:'ham',offal:'variety',scone:'biscuit',crumpet:'muffin',pudding:'pudding',custard:'custard',treacle:'molasses',golden:'syrup',demerara:'brown',muscovado:'brown',cornflour:'cornstarch',bicarbonate:'baking soda',gelatine:'gelatin',desiccated:'dried',tinned:'canned',frozen:'frozen',ready:'prepared'};
export function normalizeQuery(query) {
  return String(query || '').toLowerCase().replace(/[a-z]+/g, word => UK_SYNONYMS[word] || word);
}
function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 99;
  const row = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const next = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = next;
    }
  }
  return row[b.length];
}
// Score one search term against a food name: exact substring beats word-prefix beats fuzzy.
function termScore(term, haystack, words) {
  if (haystack.includes(term)) return words.some(w => w.startsWith(term)) ? 0 : 1;
  if (term.length < 4) return 99;
  let best = 99;
  for (const word of words) best = Math.min(best, editDistance(term, word));
  return best <= (term.length > 6 ? 2 : 1) ? 2 + best : 99;
}
export function searchFoods(foods, query, preparation = 'all', recentIds = []) {
  const normalized = normalizeQuery(query).trim();
  const terms = normalized.split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const recentRank = new Map([...recentIds].map((id, i) => [id, i]));
  const scored = [];
  for (const food of foods) {
    if (preparation !== 'all' && !food.preparation.toLowerCase().includes(preparation)) continue;
    const haystack = `${food.name} ${food.brand || ''}`.toLowerCase();
    const words = haystack.split(/[^a-z0-9]+/).filter(Boolean);
    let score = 0;
    for (const term of terms) {
      const s = termScore(term, haystack, words);
      if (s >= 99) { score = 99; break; }
      score += s;
    }
    if (score >= 99) continue;
    if (food.name.toLowerCase().startsWith(terms[0])) score -= 2;
    scored.push({food, score});
  }
  return scored
    .sort((a, b) => a.score - b.score
      || (recentRank.get(a.food.id) ?? 999) - (recentRank.get(b.food.id) ?? 999)
      || a.food.name.length - b.food.name.length)
    .slice(0, 60).map(entry => entry.food);
}
function isText(s, max = 2000) { return typeof s === 'string' && s.length <= max; }
export function validateBackup(data) {
  if (data?.app !== 'JD Food Tracker' || ![1, 2].includes(data.version) || !Array.isArray(data.meals) || data.meals.length > 20000) throw new Error('This is not a supported JD Food Tracker backup.');
  const ids = new Set();
  for (const meal of data.meals) {
    if (!isText(meal.id,100) || !/^[a-zA-Z0-9-]+$/.test(meal.id) || ids.has(meal.id) || !isText(meal.name,200) || !isText(meal.notes || '') || !Array.isArray(meal.items) || meal.items.length > 100 || typeof meal.favourite !== 'boolean' || !isText(meal.createdAt,100) || !Number.isFinite(Date.parse(meal.createdAt)) || !['Breakfast','Lunch','Dinner','Snack','Drink'].includes(meal.type)) throw new Error('Invalid or duplicated meal in backup.');
    ids.add(meal.id);
    if (meal.photo && (!isText(meal.photo,2200000) || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(meal.photo))) throw new Error('Invalid photo in backup.');
    for (const i of meal.items || []) {
      const f = i.food;
      if (!f || !isText(i.id,100) || !/^[a-zA-Z0-9-]+$/.test(i.id) || !isText(f.name,500) || !isText(f.source,500) || !isText(f.preparation,500) || !f.per100g || !isText(i.name || '',500) || !isText(i.assumptions || '') || !isText(i.rangeReason || '')) throw new Error('Invalid food source in backup.');
      if (f.portions && (!Array.isArray(f.portions) || f.portions.length>100 || f.portions.some(p=>!isText(p.label,500) || !Number.isFinite(p.grams) || p.grams<=0))) throw new Error('Invalid gram conversion in backup.');
      for (const k of NUTRIENTS) if (f.per100g[k] !== null && (!Number.isFinite(f.per100g[k]) || f.per100g[k] < 0 || f.per100g[k] > 10000)) throw new Error('Invalid nutrient in backup.');
      if (f.sourceUrl && (!isText(f.sourceUrl,1000) || !/^https:\/\/((fdc|agdatacommons)\.nal\.usda\.gov|world\.openfoodfacts\.org)\//.test(f.sourceUrl))) throw new Error('Invalid source URL.');
    }
    validateMeal(meal);
  }
  return clone(data.meals);
}
export function validateWeights(weights) {
  if (weights === undefined) return [];
  if (!Array.isArray(weights) || weights.length > 20000) throw new Error('Invalid weight history in backup.');
  const ids = new Set();
  for (const w of weights) {
    if (!isText(w.id, 100) || !/^[a-zA-Z0-9-]+$/.test(w.id) || ids.has(w.id) || !/^\d{4}-\d{2}-\d{2}$/.test(w.date) || localDay(new Date(`${w.date}T12:00:00`)) !== w.date || !Number.isFinite(w.kg) || w.kg <= 0 || w.kg > 1000) throw new Error('Invalid weight entry in backup.');
    ids.add(w.id);
  }
  return clone(weights);
}
export function validateCustomFoods(customFoods) {
  if (customFoods === undefined) return [];
  if (!Array.isArray(customFoods) || customFoods.length > 5000) throw new Error('Invalid saved foods in backup.');
  const ids = new Set();
  for (const f of customFoods) {
    if (!f || !isText(f.id, 100) || !/^[a-zA-Z0-9-]+$/.test(f.id) || ids.has(f.id) || !isText(f.name, 500) || !isText(f.source, 500) || !isText(f.preparation, 500) || !f.per100g) throw new Error('Invalid saved food in backup.');
    ids.add(f.id);
    if (f.portions && (!Array.isArray(f.portions) || f.portions.length > 100 || f.portions.some(x => !isText(x.label, 500) || !Number.isFinite(x.grams) || x.grams <= 0))) throw new Error('Invalid gram conversion in backup.');
    for (const k of NUTRIENTS) if (f.per100g[k] !== null && (!Number.isFinite(f.per100g[k]) || f.per100g[k] < 0 || f.per100g[k] > 10000)) throw new Error('Invalid nutrient in backup.');
    if (f.sourceUrl && (!isText(f.sourceUrl, 1000) || !/^https:\/\/((fdc|agdatacommons)\.nal\.usda\.gov|world\.openfoodfacts\.org)\//.test(f.sourceUrl))) throw new Error('Invalid source URL.');
  }
  return clone(customFoods);
}
// Full backup contents. Import MERGES by ID: matching entries are replaced,
// entries only on this device are kept. It never wipes the diary.
export function validateBackupFull(data) {
  return {meals: validateBackup(data), weights: validateWeights(data?.weights), customFoods: validateCustomFoods(data?.customFoods)};
}
export function makeBackup(meals, {weights = [], customFoods = []} = {}) {
  return {app: 'JD Food Tracker', version: 2, exportedAt: new Date().toISOString(), meals: clone(meals), weights: clone(weights), customFoods: clone(customFoods)};
}

// ---- Dates, goals and period views ----
export function addDays(day, count) {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + count);
  return localDay(d);
}
export function dayTotals(meals, day) {
  const dayMeals = meals.filter(m => m.date === day);
  return {date: day, meals: dayMeals.length, totals: sumItems(dayMeals.flatMap(m => m.items))};
}
// Per-day totals for the last `days` days ending on endDay, plus averages over
// days that actually have meals logged (unlogged days are not treated as 0 kcal).
export function periodSummary(meals, endDay, days) {
  const series = [];
  for (let i = days - 1; i >= 0; i--) series.push(dayTotals(meals, addDays(endDay, -i)));
  const logged = series.filter(d => d.meals > 0);
  const averages = {};
  for (const key of NUTRIENTS) {
    const known = logged.filter(d => d.totals[key].value !== null);
    averages[key] = known.length ? known.reduce((sum, d) => sum + d.totals[key].value, 0) / known.length : null;
  }
  return {days, series, loggedDays: logged.length, averages};
}
export function goalProgress(totals, goal) {
  if (!goal || !Number.isFinite(goal.calories) || goal.calories <= 0) return null;
  const eaten = totals.calories.value;
  const proteinGoal = Number.isFinite(goal.protein) && goal.protein > 0 ? goal.protein : null;
  return {
    caloriesGoal: goal.calories,
    eaten,
    remaining: eaten === null ? null : goal.calories - eaten,
    percent: eaten === null ? null : eaten / goal.calories * 100,
    proteinGoal,
    proteinEaten: totals.protein.value,
    proteinRemaining: proteinGoal === null || totals.protein.value === null ? null : proteinGoal - totals.protein.value,
  };
}

// ---- Quick repeat ----
export function recentFoods(meals, limit = 12) {
  const byKey = new Map();
  const ordered = [...meals].sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt));
  for (const meal of ordered) for (const item of meal.items) {
    if (!item.food) continue;
    const key = item.food.id || item.food.name.toLowerCase();
    const entry = byKey.get(key) || {food: clone(item.food), count: 0, lastGrams: item.grams, lastDate: meal.date};
    entry.count++; entry.lastGrams = item.grams; entry.lastDate = meal.date; entry.food = clone(item.food);
    byKey.set(key, entry);
  }
  return [...byKey.values()]
    .sort((a, b) => b.count - a.count || b.lastDate.localeCompare(a.lastDate))
    .slice(0, limit);
}
export function copyDayMeals(meals, fromDay, toDay) {
  return meals.filter(m => m.date === fromDay).map(m => reuseMeal(m, toDay));
}

// ---- Weight (stored in kg; Jonny thinks in stone and pounds) ----
export const KG_PER_LB = 0.45359237;
export function stLbToKg(stone, pounds) {
  const st = Number(stone) || 0, lb = Number(pounds) || 0;
  if (st < 0 || lb < 0 || st * 14 + lb <= 0) throw new Error('Enter a weight in stone and pounds, or in kg.');
  return (st * 14 + lb) * KG_PER_LB;
}
export function kgToStLb(kg) {
  const totalLb = kg / KG_PER_LB;
  const stone = Math.floor(totalLb / 14);
  return {stone, pounds: Math.round((totalLb - stone * 14) * 10) / 10};
}
export function formatWeight(kg) {
  if (!Number.isFinite(kg)) return '—';
  const {stone, pounds} = kgToStLb(kg);
  return `${stone} st ${pounds % 1 ? pounds.toFixed(1) : pounds} lb (${kg.toFixed(1)} kg)`;
}

// ---- Barcodes / Open Food Facts ----
export function validBarcode(code) {
  const digits = String(code || '').replace(/[\s-]/g, '');
  if (!/^\d{8}$|^\d{12}$|^\d{13}$/.test(digits)) return false;
  const nums = [...digits].map(Number), check = nums.pop();
  const sum = nums.reverse().reduce((total, n, i) => total + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - sum % 10) % 10 === check;
}
export function cleanBarcode(code) { return String(code || '').replace(/[\s-]/g, ''); }
// Turn an Open Food Facts product into our food shape. Values are crowd-sourced,
// so the source text says to confirm against the packet label; missing
// nutrients stay null (unavailable), never zero.
export function openFoodFactsFood(product, barcode) {
  const n = product?.nutriments || {};
  const num = value => Number.isFinite(Number(value)) && value !== '' && value !== null && value !== undefined ? Number(value) : null;
  const per100g = {
    calories: num(n['energy-kcal_100g']),
    protein: num(n.proteins_100g),
    carbs: num(n.carbohydrates_100g),
    fat: num(n.fat_100g),
  };
  if (!product?.product_name?.trim()) throw new Error('That barcode was found, but the product has no name. Enter the label instead.');
  if (Object.values(per100g).every(v => v === null)) throw new Error('That barcode has no nutrition values on Open Food Facts. Enter the label instead.');
  const servingGrams = num(product.serving_quantity);
  return {
    id: `off-${barcode}`,
    name: product.product_name.trim(),
    brand: (product.brands || '').split(',')[0].trim(),
    source: 'Open Food Facts (crowd-sourced — confirm against the packet label)',
    reference: `Barcode ${barcode}`,
    sourceUrl: `https://world.openfoodfacts.org/product/${barcode}`,
    preparation: 'As labelled',
    per100g,
    portions: servingGrams > 0 ? [{id: 'off-serving', label: product.serving_size ? `1 serving (${product.serving_size})` : '1 serving', grams: servingGrams}] : [],
    barcode,
  };
}

// ---- CSV export & backup reminder ----
const csvCell = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
export function mealsToCsv(meals) {
  const rows = [['date', 'meal', 'type', 'food', 'brand', 'grams', 'calories_kcal', 'protein_g', 'carbs_g', 'fat_g', 'quantity_status', 'match_status', 'source']];
  const round = v => v === null ? '' : Math.round(v * 10) / 10;
  for (const meal of [...meals].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const item of meal.items) {
      const n = itemNutrition(item);
      rows.push([meal.date, meal.name, meal.type, item.name, item.food?.brand || '', item.grams, round(n.calories), round(n.protein), round(n.carbs), round(n.fat), item.quantityStatus, item.matchStatus, item.food?.source || '']);
    }
  }
  return rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
export function backupDue(lastExportAt, mealCount, now = new Date()) {
  if (!mealCount) return false;
  if (!lastExportAt) return mealCount >= 5;
  return now - new Date(lastExportAt) > 14 * 24 * 60 * 60 * 1000;
}

