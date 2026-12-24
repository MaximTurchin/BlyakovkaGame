import { GAME } from './config.js';
import { sound } from './sound.js';
import { leadersOnline, loadOnlineLeaders, saveOnlineLeader } from './leaders.js';

// HUD и меню: счётчик успешных Bonk/headpat по NPC, секундомер от начала
// игры, кнопка меню-паузы (справа сверху), окошко «Кто ты, воин» с вводом
// имени и список рекордов.
//
// Рекорды хранятся в двух местах:
//  - локально (localStorage) — всегда, это просто и не нужен сервер;
//  - онлайн (Firebase Firestore, js/leaders.js) — общий список между
//    всеми игроками; включается заполненным js/firebase-config.js, пока
//    там null — работает только локальный список.
// Если понадобится другой бэкенд, достаточно заменить load/save в
// js/leaders.js на вызовы своего API.

const LEADERS_KEY = 'blyakovka-leaders-v1';
const LEADERS_MAX = 10; // храним десять лучших результатов

// --- Рекорды: localStorage ---
export function loadLeaders() {
  try {
    const list = JSON.parse(localStorage.getItem(LEADERS_KEY) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveLeader(name, timeSec) {
  const list = loadLeaders();
  list.push({ name, time: timeSec });
  list.sort((a, b) => a.time - b.time); // лучшие (быстрые) — сверху
  if (list.length > LEADERS_MAX) list.length = LEADERS_MAX;
  try {
    localStorage.setItem(LEADERS_KEY, JSON.stringify(list));
  } catch {
    /* хранилище может быть недоступно — тихо пропускаем запись */
  }
}

// Формат секундомера: м:сс.д (минуты:секунды.десятые)
export function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const d = Math.floor((sec % 1) * 10);
  return `${m}:${String(s).padStart(2, '0')}.${d}`;
}

// Заполняет список лидеров элементом listEl (окно лидеров, см. ниже).
// list — массив записей; по умолчанию локальные рекорды из localStorage.
export function renderLeadersInto(listEl, list = loadLeaders()) {
  listEl.textContent = '';
  if (!list.length) {
    const li = document.createElement('li');
    li.className = 'leaders-empty';
    li.textContent = 'Рекордов пока нет — станьте первым!';
    listEl.appendChild(li);
    return;
  }
  list.forEach((rec, i) => {
    const li = document.createElement('li');

    const place = document.createElement('span');
    place.className = 'leaders-place';
    place.textContent = `${i + 1}.`;

    const name = document.createElement('span');
    name.className = 'leaders-name';
    name.textContent = rec.name;

    const time = document.createElement('span');
    time.className = 'leaders-time';
    time.textContent = formatTime(rec.time);

    li.append(place, name, time);
    listEl.appendChild(li);
  });
}

// --- Окно списка лидеров: открывается из главного меню и из паузы ---
// Отдельный оверлей (#leaders-overlay в index.html), а не раскрывающийся
// список: клик по «Закрыть» или по затемнению вокруг окна закрывает его.
// Если включён онлайн (Firebase), показываем общий список между игроками;
// при ошибке сети/прав откатываемся на локальные рекорды.
const leadersOverlay = document.getElementById('leaders-overlay');

export async function openLeadersWindow() {
  leadersOverlay.classList.add('visible');
  const listEl = document.getElementById('leaders-window-list');
  renderLeadersInto(listEl); // локальные — сразу, пока грузится остальное
  if (!leadersOnline()) return; // онлайн не настроен — локальный список
  listEl.textContent = '';
  const li = document.createElement('li');
  li.className = 'leaders-empty';
  li.textContent = 'Загружаем общий список…';
  listEl.appendChild(li);
  const online = await loadOnlineLeaders();
  renderLeadersInto(listEl, online ?? loadLeaders()); // null → локальные
}

export function closeLeadersWindow() {
  leadersOverlay.classList.remove('visible');
}

document.getElementById('btn-leaders-close').addEventListener('click', closeLeadersWindow);
leadersOverlay.addEventListener('click', (e) => {
  if (e.target === leadersOverlay) closeLeadersWindow(); // клик по фону
});

// --- Окно «Звук»: открывается из главного меню и из паузы ---
// (#sound-overlay в index.html; два слайдера — общий звук и музыка).
const soundOverlay = document.getElementById('sound-overlay');

export function openSoundWindow() {
  soundOverlay.classList.add('visible');
}

export function closeSoundWindow() {
  soundOverlay.classList.remove('visible');
}

document.getElementById('btn-sound-close').addEventListener('click', closeSoundWindow);
soundOverlay.addEventListener('click', (e) => {
  if (e.target === soundOverlay) closeSoundWindow(); // клик по фону
});
const sliderMaster = document.getElementById('slider-master');
const sliderMusic = document.getElementById('slider-music');
sliderMaster.addEventListener('input', () => {
  sound.setMasterVolume(sliderMaster.value / 100);
});
sliderMusic.addEventListener('input', () => {
  sound.setMusicVolume(sliderMusic.value / 100);
});

export class UI {
  // onMainMenu — колбэк кнопки «В главное меню» (проводится в main.js).
  // Используется и после записи рекорда: победа → окошко имени → меню.
  constructor({ onMainMenu } = {}) {
    this._onMainMenu = onMainMenu;
    this.score = 0; // успешных Bonk/headpat по NPC за раунд
    this.elapsed = 0; // секундомер от начала игры, с
    this.paused = false; // игра на паузе (открыто меню или окошко имени)

    this._menuOpen = false;
    this._modalOpen = false;

    this.scoreEl = document.getElementById('hud-score');
    this.timerEl = document.getElementById('hud-timer');
    this.menuOverlay = document.getElementById('menu-overlay');
    this.nameModal = document.getElementById('name-modal');
    this.nameInput = document.getElementById('name-input');

    document.getElementById('menu-btn').addEventListener('click', () => this.toggleMenu());
    document.getElementById('btn-resume').addEventListener('click', () => this.closeMenu());
    document.getElementById('btn-main-menu').addEventListener('click', () => {
      if (this._onMainMenu) this._onMainMenu(); // возврат в главное меню (см. main.js)
    });
    document.getElementById('btn-leaders').addEventListener('click', () => openLeadersWindow());
    document.getElementById('btn-pause-sound').addEventListener('click', () => openSoundWindow());
    document.getElementById('btn-save-name').addEventListener('click', () => this._submitName());
    this.nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this._submitName();
      // набор имени не должен улетать в управление игрой
      e.stopPropagation();
    });

    this._renderScore();
    this._renderTimer();
  }

  toggleMenu() {
    if (this._menuOpen) this.closeMenu();
    else this._openMenu();
  }

  _openMenu() {
    this._menuOpen = true;
    this.menuOverlay.classList.add('visible');
    this._syncPause();
  }

  closeMenu() {
    this._menuOpen = false;
    this.menuOverlay.classList.remove('visible');
    this._syncPause();
  }

  // Пауза включена, если открыто меню или окошко имени
  _syncPause() {
    this.paused = this._menuOpen || this._modalOpen;
  }

  // Новый раунд из главного меню («Старт»): счётчик и секундомер с нуля,
  // все окошки закрыты, игра не на паузе
  startNewRound() {
    this._menuOpen = false;
    this.menuOverlay.classList.remove('visible');
    this._modalOpen = false;
    this.nameModal.classList.remove('visible');
    closeLeadersWindow();
    this.score = 0;
    this.elapsed = 0;
    this._renderScore();
    this._renderTimer();
    this._syncPause();
  }

  // +1 за каждый успешный Bonk/headpat по NPC; на цели — окошко имени
  registerHit() {
    if (this._modalOpen) return;
    this.score++;
    this._renderScore();
    if (this.score >= GAME.target) {
      sound.setMusic(false); // музыка игры — стоп, говорит вертолёт
      sound.helicopter(); // «поздравляем!» — 30/30
      this._openNameModal();
    }
  }

  _openNameModal() {
    this._modalOpen = true;
    this.nameModal.classList.add('visible');
    this.nameInput.value = '';
    this._syncPause();
    this.nameInput.focus();
  }

  _submitName() {
    if (!this._modalOpen) return;
    const name = this.nameInput.value.trim() || 'Безымянный воин';
    saveLeader(name, this.elapsed);
    // Общий список (Firebase): пишем в фоне, не задерживая возврат в меню.
    // Без конфига/при ошибке — тихий пропуск (warn в консоль, see leaders.js).
    saveOnlineLeader(name, this.elapsed);
    this._modalOpen = false;
    this.nameModal.classList.remove('visible');
    this._syncPause();
    // Победа и рекорд записаны — возвращаемся в главное меню (колбэк
    // из main.js сам переключит режим, звук и покажет меню).
    if (this._onMainMenu) {
      this._onMainMenu();
      return;
    }
    // Запасной вариант (когда меню нет): просто новый раунд
    this.score = 0;
    this.elapsed = 0;
    sound.setMusic(true);
    this._renderScore();
    this._renderTimer();
  }

  _renderScore() {
    this.scoreEl.textContent = `${this.score}/${GAME.target}`;
  }

  _renderTimer() {
    this.timerEl.textContent = formatTime(this.elapsed);
  }

  // Вызывается каждый кадр игрового цикла (только когда не на паузе)
  update(dt) {
    this.elapsed += dt;
    this._renderTimer();
  }
}
