import { openDB } from 'https://cdn.jsdelivr.net/npm/idb@8/build/index.js';

const DB_NAME = 'matrix-store';
const STORE_NAME = 'matrix';
const KEY = 'currentMatrix';


const dbPromise = openDB(DB_NAME, 1, {
  upgrade(db) {
    db.createObjectStore(STORE_NAME);
  },
});


export async function saveMatrix(matrixData) {
  try {
    const db = await dbPromise;
    await db.put(STORE_NAME, matrixData, KEY);
  } catch (e) {
    console.error('Failed to save matrix to IndexedDB:', e);
  }
}


export async function getMatrix() {
  try {
    const db = await dbPromise;
    return await db.get(STORE_NAME, KEY);
  } catch (e) {
    console.error('Failed to get matrix from IndexedDB:', e);
    return undefined;
  }
}


export async function clearMatrix() {
  try {
    const db = await dbPromise;
    await db.delete(STORE_NAME, KEY);
  } catch (e) {
    console.error('Failed to clear matrix from IndexedDB:', e);
  }
}