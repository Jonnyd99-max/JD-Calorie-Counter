import test from 'node:test';
import assert from 'node:assert/strict';
import {searchFoods, normalizeQuery, periodSummary, goalProgress, recentFoods, copyDayMeals,
  stLbToKg, kgToStLb, formatWeight, validBarcode, openFoodFactsFood, mealsToCsv, backupDue,
  makeBackup, validateBackup, validateBackupFull, sumItems} from '../public/core.js';

const food = (id, name, per100g = {calories: 100, protein: 10, carbs: 10, fat: 2}) =>
  ({id, name, brand: '', source: 'Test fixture', sourceUrl: '', preparation: 'Cooked', per100g, portions: []});
const meal = (id, date, items, createdAt = `${date}T12:00:00.000Z`) =>
  ({id, name: `Meal ${id}`, date, type: 'Lunch', items, photo: null, notes: '', favourite: false, createdAt});
const item = (f, grams = 100) => ({id: `item-${f.id}-${grams}`, name: f.name, food: f, grams, quantityStatus: 'confirmed', matchStatus: 'confirmed'});

test('UK synonyms map to USDA names', () => {
  assert.equal(normalizeQuery('beef mince'), 'beef ground');
  assert.equal(normalizeQuery('courgette'), 'zucchini');
  const foods = [food('a', 'Beef, ground, 95% lean, cooked'), food('b', 'Zucchini, cooked'), food('c', 'Potato chips')];
  assert.equal(searchFoods(foods, 'beef mince')[0].id, 'a');
  assert.equal(searchFoods(foods, 'courgette')[0].id, 'b');
  assert.equal(searchFoods(foods, 'crisps')[0].id, 'c');
});

test('fuzzy search tolerates a typo but not a different food', () => {
  const foods = [food('a', 'Chicken breast, cooked'), food('b', 'Chocolate cake')];
  assert.equal(searchFoods(foods, 'chiken breast')[0].id, 'a');
  assert.equal(searchFoods(foods, 'salmon').length, 0);
});

test('recent foods rank above equally-matching foods', () => {
  const foods = [food('a', 'Rice, white, cooked'), food('b', 'Rice, brown, cooked')];
  assert.equal(searchFoods(foods, 'rice', 'all', ['b'])[0].id, 'b');
});

test('period averages ignore unlogged days instead of counting zero', () => {
  const rice = food('rice', 'Rice');
  const meals = [meal('1', '2026-12-26', [item(rice, 200)]), meal('2', '2026-12-24', [item(rice, 100)])];
  const summary = periodSummary(meals, '2026-12-26', 7);
  assert.equal(summary.series.length, 7);
  assert.equal(summary.loggedDays, 2);
  assert.equal(summary.averages.calories, 150);
});

test('goal progress is null without a goal and reports remaining/over', () => {
  const totals = sumItems([item(food('a', 'A'), 500)]);
  assert.equal(goalProgress(totals, null), null);
  assert.equal(goalProgress(totals, {calories: 0}), null);
  const progress = goalProgress(totals, {calories: 2000, protein: 150});
  assert.equal(progress.eaten, 500);
  assert.equal(progress.remaining, 1500);
  assert.equal(progress.proteinRemaining, 100);
  assert.equal(goalProgress(totals, {calories: 400}).remaining, -100);
});

test('recent foods are frequent-first with last grams; copy day clones meals', () => {
  const rice = food('rice', 'Rice'), chicken = food('chicken', 'Chicken');
  const meals = [
    meal('1', '2026-12-25', [item(rice, 150), item(chicken, 120)]),
    meal('2', '2026-12-26', [item(rice, 200)]),
  ];
  const recent = recentFoods(meals);
  assert.equal(recent[0].food.id, 'rice');
  assert.equal(recent[0].count, 2);
  assert.equal(recent[0].lastGrams, 200);
  const copies = copyDayMeals(meals, '2026-12-25', '2026-12-26');
  assert.equal(copies.length, 1);
  assert.equal(copies[0].date, '2026-12-26');
  assert.notEqual(copies[0].id, '1');
  copies[0].items[0].grams = 999;
  assert.equal(meals[0].items[0].grams, 150);
});

test('stone/pounds convert both ways', () => {
  const kg = stLbToKg(17, 4);
  assert.ok(Math.abs(kg - 109.77) < 0.05);
  assert.deepEqual(kgToStLb(kg), {stone: 17, pounds: 4});
  assert.match(formatWeight(kg), /^17 st 4 lb \(109\.8 kg\)$/);
  assert.throws(() => stLbToKg(0, 0));
});

test('barcode check digits are validated', () => {
  assert.equal(validBarcode('3017620422003'), true); // well-known EAN-13 fixture
  assert.equal(validBarcode('3017620422004'), false);
  assert.equal(validBarcode('12345'), false);
  assert.equal(validBarcode('036000291452'), true); // UPC-A fixture
});

test('Open Food Facts products map to foods, missing nutrients stay unavailable', () => {
  const parsed = openFoodFactsFood({
    product_name: 'Test Beans', brands: 'Acme, Other',
    nutriments: {'energy-kcal_100g': 82, proteins_100g: 4.7, carbohydrates_100g: 13.5},
    serving_size: '1/2 can (207g)', serving_quantity: 207,
  }, '5000168000000');
  assert.equal(parsed.per100g.calories, 82);
  assert.equal(parsed.per100g.fat, null);
  assert.equal(parsed.brand, 'Acme');
  assert.equal(parsed.portions[0].grams, 207);
  assert.match(parsed.source, /confirm against the packet label/);
  assert.throws(() => openFoodFactsFood({product_name: 'Empty', nutriments: {}}, '5000168000000'));
});

test('CSV export escapes quotes and includes per-item nutrition', () => {
  const csv = mealsToCsv([meal('1', '2026-12-26', [item(food('a', 'Rice "special"'), 200)])]);
  assert.match(csv, /^"date","meal"/);
  assert.match(csv, /"Rice ""special"""/);
  assert.match(csv, /"200","200"/);
});

test('backup reminder fires when stale or never exported with meals', () => {
  const now = new Date('2026-12-26T12:00:00Z');
  assert.equal(backupDue(null, 0, now), false);
  assert.equal(backupDue(null, 5, now), true);
  assert.equal(backupDue('2026-12-20T12:00:00Z', 9, now), false);
  assert.equal(backupDue('2026-12-01T12:00:00Z', 9, now), true);
});

test('backup v2 carries weights and saved foods; v1 still imports', () => {
  const rice = food('rice', 'Rice');
  const original = meal('meal-1', '2026-12-26', [item(rice)]);
  const weights = [{id: 'w-1', date: '2026-12-26', kg: 109.8}];
  const customFoods = [{...food('custom-1', 'Saved beans'), source: 'Open Food Facts (crowd-sourced — confirm against the packet label)', sourceUrl: 'https://world.openfoodfacts.org/product/5000168000000'}];
  const full = validateBackupFull(JSON.parse(JSON.stringify(makeBackup([original], {weights, customFoods}))));
  assert.deepEqual(full.weights, weights);
  assert.equal(full.customFoods[0].name, 'Saved beans');
  const v1 = {app: 'JD Food Tracker', version: 1, meals: [original]};
  assert.deepEqual(validateBackup(JSON.parse(JSON.stringify(v1))), [original]);
  assert.deepEqual(validateBackupFull(JSON.parse(JSON.stringify(v1))).weights, []);
  assert.throws(() => validateBackupFull(makeBackup([original], {weights: [{id: 'w', date: '2026-02-30', kg: 80}]})));
});
