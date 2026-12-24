// Конфигурация Firebase для общего списка лидеров (js/leaders.js).
//
// Конфиг получен из консоли Firebase (проект blyakovka1, веб-приложение).
// apiKey здесь — не секрет: в клиентском Firebase он публичен по замыслу.
// Защита — в правилах Firestore (Rules → rules), пример:
//   rules version '2';
//   service cloud.firestore {
//     match /databases/{database}/documents {
//       match /leaders/{doc} {
//         allow read: if true;              // список виден всем
//         allow create: if true;            // запись результата — всем
//         allow update, delete: if false;   // чужие рекорды не правятся
//       }
//     }
//   }
// Без подходящих правил (строгий production-режим) онлайн тихо
// отключится и игра вернётся к локальным рекордам (localStorage).

export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCAsU1Z7DaGhVFZZx-3x2gUKT1gfYstPvw',
  authDomain: 'blyakovka1.firebaseapp.com',
  projectId: 'blyakovka1',
  storageBucket: 'blyakovka1.firebasestorage.app',
  messagingSenderId: '668422244174',
  appId: '1:668422244174:web:ddfbc886e93e94e256001f',
  // measurementId не используется (аналитика не подключается) —
  // оставлен для справочности, SDK его игнорирует.
  measurementId: 'G-K30T1J00N4',
};