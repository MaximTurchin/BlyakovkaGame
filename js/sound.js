// Звук игры: реальные аудиофайлы из папки audio/ + WebAudio для микса.
//
// Файлы (все в папке audio/, крики — в audio/cry/):
//   engine           audio/uninterrupted-peppy-engine-sound.mp3 — гул мотора в меню (луп);
//   music            audio/soundtrack.mp3 — музыка в игре (луп);
//   nya              audio/nya-...-trimmed.mp3 — «ня» при headpat NPC;
//   meow             audio/meow.mp3 — мяуканье кошки;
//   helicopter       audio/helicopter-...-trimmed.mp3 — «поздравление» при 30/30;
//   boots            audio/boots.mp3 — быстрый бег (луп);
//   audio/cry/*.mp3  крики боли — при успешном попадании Bonk.
//
// Микшер:
//   master (общий) → destination
//   musicBus (слайдер «Музыка») → master; через него идут только мотор и
//   музыка игры — слайдер «Музыка» не трогает мяу/бонк/бег и прочее.
//
// Крики боли: одновременно звучит только ОДИН — новый крик заменяет старый.
// Файл audio/cry/audio-8635237-...-trimmed.mp3 — редкий: шанс 10%, остальные —
// равновероятно из четырёх.
//
// Взмах биты (squeak) синтезируется здесь же — файла для него нет.
//
// Политика браузера: AudioContext можно создать до жеста, но запустить
// (resume) — только после жеста пользователя (клик/клавиша). До разблокировки
// луп-намерения (engine/music/running) запоминаются и включаются автоматически.

const FILES = {
  engine: 'audio/uninterrupted-peppy-engine-sound.mp3',
  music: 'audio/soundtrack.mp3',
  nya: 'audio/nya-1798115093466-48nwc-trimmed.mp3',
  meow: 'audio/meow.mp3',
  helicopter:
    'audio/helicopter-helicopter-parakofer-parakofer-1798115149168-hvl8b-trimmed.mp3',
  boots: 'audio/boots.mp3',
};
const CRY_FILES = [
  'audio/cry/cebdae8afcdc6ab-1798115781317-slbeq-trimmed.mp3',
  'audio/cry/audio-8635237-1798115810265-02tiy-trimmed.mp3', // редкий: 10%
  'audio/cry/681e8fc7bfdf135.mp3',
  'audio/cry/3da538630a9ec9c.mp3',
];
const RARE_CRY = 'audio/cry/audio-8635237-1798115810265-02tiy-trimmed.mp3';
const RARE_CRY_CHANCE = 0.1; // 10%

// Громкости лупов (разовые звуки — на полную). Мотор приглушен в8 раз
// от исходной (0.7 → 0.0875), музыка игры — втрое (0.55 / 1.5 ≈ 0.183);
// на них дополнительно действует слайдер «Музыка».
const LOOP_GAIN = { engine: 0.0875, music: 0.183, boots: 0.6 };

export class Sound {
  constructor() {
    // AudioContext создаём сразу (он «спит» до жеста), чтобы декодировать файлы
    const AC = window.AudioContext ?? window.webkitAudioContext;
    this.ctx = AC ? new AC() : null;
    this.master = null;
    this.musicBus = null;
    if (this.ctx) {
      this.master = this.ctx.createGain();
      this.master.gain.value = 1; // общий звук (слайдер)
      this.master.connect(this.ctx.destination);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 1; // музыка: мотор + саундтрек (слайдер)
      this.musicBus.connect(this.master);
      // Мобильные WebView (Discord и т.п.) могут «проспать» контекст дольше,
      // чем длится жест: состояние становится 'running' позже resume().
      // Переприменяем намерения лупов при ЛЮБОМ переходе в running.
      this.ctx.onstatechange = () => {
        if (this.ctx.state === 'running') this._applyIntents();
      };
    }
    this._unlocked = false;
    // буферы: ключ → AudioBuffer; крики разделены на обычные и редкий
    this._bufs = {};
    this._criesCommon = [];
    this._cryRare = null;
    this._crySrc = null; // текущий крик (одновременно не более одного)
    this._loaded = false;
    // намерения лупов (включатся после разблокировки и загрузки)
    this._engine = false;
    this._music = false;
    this._running = false;
    this._loopSrc = { engine: null, music: null, boots: null };
    this._loadAll();
  }

  // --- Загрузка и декодирование всех файлов ---
  async _loadAll() {
    try {
      await Promise.all(
        Object.entries(FILES).map(async ([key, url]) => {
          this._bufs[key] = await this._load(url);
        })
      );
      const cries = await Promise.all(CRY_FILES.map((u) => this._load(u)));
      CRY_FILES.forEach((url, i) => {
        if (!cries[i]) return;
        if (url === RARE_CRY) this._cryRare = cries[i];
        else this._criesCommon.push(cries[i]);
      });
    } catch (e) {
      console.warn('sound: ошибка загрузки файлов', e);
    }
    this._loaded = true;
    this._applyIntents();
  }

  async _load(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const data = await res.arrayBuffer();
    return this.ctx.decodeAudioData(data);
  }

  // --- Разблокировка звука по жесту пользователя ---
  // Вызывается СТРОГО синхронно из обработчика жеста (клик «Go» в menu.js
  // первой операцией + глобальный retryUnlock на каждом pointerdown/touchend/
  // keydown): на мобильных AudioContext.resume() должен вызываться прямо в
  // обработчике пользовательского жеста — не после await/setTimeout/анимаций.
  // resume() вызываем безусловно: повторный вызов при уже running безвреден,
  // зато WebView с нетипичной политикой (Discord и т.п.) не «проглотит» жест.
  unlock() {
    if (!this.ctx) return;
    this._unlocked = true;
    const resumePromise = this.ctx.resume();
    // синхронно: если контекст уже running — намерения лупов применятся сразу
    this._applyIntents();
    // асинхронно: состояние 'running' наступит позже resume (на мобильных —
    // не сразу), поэтому намерения применяем ещё и по его завершении
    if (resumePromise) {
      resumePromise.then(() => this._applyIntents()).catch(() => {});
    }
  }

  get _ready() {
    return this.ctx && this.ctx.state === 'running';
  }

  // --- Громкости (слайдеры меню «Звук», 0..1) ---
  setMasterVolume(v) {
    if (this.master) this.master.gain.value = Math.max(0, Math.min(1, v));
  }

  setMusicVolume(v) {
    if (this.musicBus) this.musicBus.gain.value = Math.max(0, Math.min(1, v));
  }

  // Включить/выключить лупы согласно намерениям (после unlock и загрузки)
  _applyIntents() {
    if (!this._ready || !this._loaded) return;
    this._setLoop('engine', this._engine, this._bufs.engine);
    this._setLoop('music', this._music, this._bufs.music);
    this._setLoop('boots', this._running, this._bufs.boots);
  }

  // Запуск/остановка лупа по буферу. Мотор и музыка идут через musicBus
  // (слайдер «Музыка»), остальное — напрямую в master.
  _setLoop(key, on, buf) {
    if (!buf) return;
    const src = this._loopSrc[key];
    if (on && !src) {
      const s = this.ctx.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      const g = this.ctx.createGain();
      g.gain.value = LOOP_GAIN[key] ?? 0.8;
      const bus = key === 'engine' || key === 'music' ? this.musicBus : this.master;
      s.connect(g);
      g.connect(bus);
      s.start();
      this._loopSrc[key] = { s, g };
    } else if (!on && src) {
      const t = this.ctx.currentTime;
      src.g.gain.cancelScheduledValues(t);
      src.g.gain.setValueAtTime(src.g.gain.value, t);
      src.g.gain.linearRampToValueAtTime(0.0001, t + 0.3);
      src.s.stop(t + 0.35);
      this._loopSrc[key] = null;
    }
  }

  // Разовое проигрывание буфера; возвращает source (для отмены)
  _playBuf(buf, gain = 1) {
    if (!this._ready || !buf) return null;
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    s.connect(g);
    g.connect(this.master);
    s.start();
    return s;
  }

  // --- Мотор такси (главное меню) ---
  // Намерение запоминается ВСЕГДА; сам луп запускается только когда контекст
  // разблокирован и running. Если ещё не готово (файлы не загружены / контекст
  // спит) — намерение применит _applyIntents(): по завершении загрузки (_loadAll),
  // после unlock и при переходе контекста в running (onstatechange).
  setEngine(on) {
    this._engine = on;
    if (on) {
      if (this._unlocked && this._ready) this._setLoop('engine', true, this._bufs.engine);
    } else {
      this._setLoop('engine', false, this._bufs.engine);
    }
  }

  // --- Музыка в игре --- (та же схема: намерение всегда, запуск когда готово)
  setMusic(on) {
    this._music = on;
    if (on) {
      if (this._unlocked && this._ready) this._setLoop('music', true, this._bufs.music);
    } else {
      this._setLoop('music', false, this._bufs.music);
    }
  }

  // --- Быстрый бег --- (та же схема)
  setRunning(on) {
    this._running = on;
    if (on) {
      if (this._unlocked && this._ready) this._setLoop('boots', true, this._bufs.boots);
    } else {
      this._setLoop('boots', false, this._bufs.boots);
    }
  }

  // --- Мяуканье кошки (headpat) ---
  meow() {
    this._playBuf(this._bufs.meow);
  }

  // --- «Ня» (headpat NPC) ---
  nya() {
    this._playBuf(this._bufs.nya);
  }

  // --- Крик боли (успешный Bonk): строго один одновременно.
  // Редкий крик (audio-8635237-...) — с шансом 10%, иначе случайный
  // из четырёх обычных.
  cry() {
    if (!this._ready) return;
    const rare = Math.random() < RARE_CRY_CHANCE ? this._cryRare : null;
    const pool = rare ? [rare] : this._criesCommon;
    if (!pool.length) return;
    // предыдущий крик гасим мгновенно — новый всегда заменяет старый
    if (this._crySrc) {
      try {
        this._crySrc.stop();
      } catch {
        /* уже остановлен */
      }
      this._crySrc = null;
    }
    const buf = pool[Math.floor(Math.random() * pool.length)];
    const s = this._playBuf(buf);
    if (s) {
      this._crySrc = s;
      s.onended = () => {
        if (this._crySrc === s) this._crySrc = null;
      };
    }
  }

  // --- Взмах биты: синтезированный свист (файла нет) ---
  squeak() {
    if (!this._ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    // короткий фильтрованный «свист» — шум через bandpass со скольжением
    const n = this._noise();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(500, t);
    bp.frequency.exponentialRampToValueAtTime(1600, t + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.12, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    n.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    n.start(t);
    n.stop(t + 0.18);
  }

  // --- «Поздравление» (30/30): вертолёт ---
  helicopter() {
    this._playBuf(this._bufs.helicopter);
  }

  // Белый шум (буфер кэшируется) — для синтезированного взмаха
  _noise() {
    if (!this._noiseBuf) {
      const len = this.ctx.sampleRate; // 1 секунда
      this._noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this._noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    return src;
  }
}

// Синглтон на всю игру + авторазблокировка по первому жесту
export const sound = new Sound();

// Разблокировка на каждом жесте, а не только на первом: на телефоне первый
// resume() может не засчитать политика браузера — следующий жест добьёт.
const retryUnlock = () => sound.unlock();
window.addEventListener('pointerdown', retryUnlock);
window.addEventListener('touchend', retryUnlock);
window.addEventListener('keydown', retryUnlock);
