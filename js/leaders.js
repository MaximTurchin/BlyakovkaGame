// Общий (межигроковой) список лидеров через Firebase Firestore.
//
// Работает, если в js/firebase-config.js задан FIREBASE_CONFIG. Без него
// онлайн-режим выключен: loadOnlineLeaders()/saveOnlineLeader() молча
// возвращают null/false, игра живёт на локальных рекордах (localStorage,
// see ui.js). Динамический import('firebase/...') выполняется только при
// включённом онлайне — оффлайн и без конфига CDN не загружается.
//
// Модель данных: коллекция 'leaders', документ { name, time, ts }.
// Чтение: TOP_N лучших (самых быстрых) по возрастанию time.
//
// CDN-сборки Firebase (см. importmap в index.html) тянутся с gstatic,
// их кросс-импорты самодостаточны. Ошибки сети/прав — warn в консоль
// и откат на локальный список (никаких исключений в игру).

import { FIREBASE_CONFIG } from './firebase-config.js';

const LEADERS_COLLECTION = 'leaders';
const TOP_N = 10;

// Онлайн включён? (синхронно — для UI)
export function leadersOnline() {
  return !!(FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId);
}

let _dbPromise = null; // ленивая инициализация один раз

async function getDb() {
  if (!leadersOnline()) return null;
  if (!_dbPromise) {
    _dbPromise = (async () => {
      const { initializeApp } = await import('firebase/app');
      const { getFirestore } = await import('firebase/firestore');
      const app = initializeApp(FIREBASE_CONFIG);
      return getFirestore(app);
    })();
  }
  return _dbPromise; // ошибки (сеть, конфиг) обработает вызывающий код
}

// Топ-N записей из Firestore; null — если онлайн выключен или ошибка.
export async function loadOnlineLeaders() {
  try {
    const db = await getDb();
    if (!db) return null;
    const { collection, query, orderBy, limit, getDocs } =
      await import('firebase/firestore');
    const q = query(
      collection(db, LEADERS_COLLECTION),
      orderBy('time', 'asc'),
      limit(TOP_N)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data())
      .filter((r) => typeof r?.name === 'string' && typeof r?.time === 'number');
  } catch (e) {
    console.warn('leaders: не удалось загрузить онлайн-список', e);
    return null;
  }
}

// Записать рекорд в Firestore; true — успех. При выключенном онлайне
// или ошибке — false (тихо, warn в консоль).
export async function saveOnlineLeader(name, timeSec) {
  try {
    const db = await getDb();
    if (!db) return false;
    const { collection, addDoc, serverTimestamp } =
      await import('firebase/firestore');
    await addDoc(collection(db, LEADERS_COLLECTION), {
      name,
      time: timeSec,
      ts: serverTimestamp(),
    });
    return true;
  } catch (e) {
    console.warn('leaders: не удалось сохранить онлайн-рекорд', e);
    return false;
  }
}