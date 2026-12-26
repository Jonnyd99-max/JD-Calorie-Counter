import {validateBackupFull, makeBackup, clone} from './core.js';
export const DB_NAME = 'jd-food-tracker';
// v2 adds kv (draft autosave), weights and customFoods stores alongside the
// original meals store. Upgrading only creates missing stores; existing
// diary entries are never touched or deleted.
export const DB_VERSION = 2;
export const STORES = ['meals', 'kv', 'weights', 'customFoods'];
export async function openDatabase(factory = indexedDB) {
  return new Promise((resolve,reject)=>{
    const r = factory.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('meals')) db.createObjectStore('meals',{keyPath:'id'});
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv',{keyPath:'key'});
      if (!db.objectStoreNames.contains('weights')) db.createObjectStore('weights',{keyPath:'id'});
      if (!db.objectStoreNames.contains('customFoods')) db.createObjectStore('customFoods',{keyPath:'id'});
    };
    r.onsuccess = () => { r.result.onversionchange=()=>r.result.close(); resolve(r.result); };
    r.onerror = () => reject(new Error('Could not open local storage. Check browser storage permissions.'));
    r.onblocked = () => reject(new Error('Close other JD Food Tracker tabs, then try again.'));
  });
}
export class MealStore {
  constructor(db) { this.db=db; }
  transaction(stores, mode, work) {
    const names = Array.isArray(stores) ? stores : [stores];
    return new Promise((resolve,reject)=>{
      const tx=this.db.transaction(names,mode);
      let result;
      try { result=work(Object.fromEntries(names.map(name=>[name,tx.objectStore(name)]))); }
      catch(e) { tx.abort(); reject(e); return; }
      tx.oncomplete=()=>resolve(result?.result);
      tx.onerror=()=>reject(new Error('Could not save data. Your device may be out of storage. Export a backup before clearing anything.'));
      tx.onabort=()=>reject(new Error('Local storage operation was interrupted.'));
    });
  }
  all() { return this.transaction('meals','readonly',s=>s.meals.getAll()); }
  put(meal) { return this.transaction('meals','readwrite',s=>s.meals.put(clone(meal))); }
  delete(id) { return this.transaction('meals','readwrite',s=>s.meals.delete(id)); }
  async getKv(key) {
    const record = await this.transaction('kv','readonly',s=>s.kv.get(key));
    return record ? clone(record.value) : null;
  }
  setKv(key, value) { return this.transaction('kv','readwrite',s=>s.kv.put({key, value: clone(value)})); }
  deleteKv(key) { return this.transaction('kv','readwrite',s=>s.kv.delete(key)); }
  weights() { return this.transaction('weights','readonly',s=>s.weights.getAll()); }
  putWeight(entry) { return this.transaction('weights','readwrite',s=>s.weights.put(clone(entry))); }
  deleteWeight(id) { return this.transaction('weights','readwrite',s=>s.weights.delete(id)); }
  customFoods() { return this.transaction('customFoods','readonly',s=>s.customFoods.getAll()); }
  putCustomFood(food) { return this.transaction('customFoods','readwrite',s=>s.customFoods.put(clone(food))); }
  deleteCustomFood(id) { return this.transaction('customFoods','readwrite',s=>s.customFoods.delete(id)); }
  async export() {
    const [meals, weights, customFoods] = await Promise.all([this.all(), this.weights(), this.customFoods()]);
    return makeBackup(meals, {weights, customFoods});
  }
  async import(data) {
    const {meals, weights, customFoods} = validateBackupFull(data);
    // Import merges by ID in one transaction: matching entries are replaced,
    // entries only on this device are kept. It never wipes the diary, and a
    // bad write cannot leave a partially restored diary.
    await this.transaction(STORES.filter(name=>name!=='kv'),'readwrite',s=>{
      for(const meal of meals) s.meals.put(meal);
      for(const entry of weights) s.weights.put(entry);
      for(const food of customFoods) s.customFoods.put(food);
    });
    return {meals: meals.length, weights: weights.length, customFoods: customFoods.length};
  }
}
