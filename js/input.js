// Состояние ввода. Поддерживает:
//  - клавиатуру: регистрируем и e.code, и e.key — работает на любой раскладке;
//  - мышь: зажатая ПКМ — вращение камеры, короткий клик ЛКМ — Bonk;
//  - тач: джойстик на левой половине, свайп камеры на правой, пинч — зум,
//    короткий тап по правой половине — Bonk;
//  - колесо мыши — зум.

// Действия и все идентификаторы, которые их активируют:
// коды клавиш (KeyW, ArrowUp...) и буквы e.key для русской и английской раскладки.
const ACTIONS = {
  forward: ['KeyW', 'ArrowUp', 'w', 'ц'],
  back: ['KeyS', 'ArrowDown', 's', 'ы'],
  left: ['KeyA', 'ArrowLeft', 'a', 'ф'],
  right: ['KeyD', 'ArrowRight', 'd', 'в'],
  jump: ['Space', ' '],
  sprint: ['ShiftLeft', 'ShiftRight', 'shift'],
  bonk: ['KeyE', 'e', 'у'],
};

const PREVENT_DEFAULT = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

const CLICK_MAX_DIST = 6; // px: меньше — клик ЛКМ, а не дрогнувшая рука
const CLICK_MAX_TIME = 400; // мс
const TAP_MAX_DIST = 12; // px для тач-тапа
const TAP_MAX_TIME = 300; // мс
const JOY_RADIUS = 60; // px, радиус джойстика
const JOY_DEADZONE = 0.15;

export class Input {
  constructor(domElement) {
    this.element = domElement;
    this.keys = new Set(); // зажатые идентификаторы (code и key)
    this.touchJumpHeld = false; // зажата ли экранная кнопка прыжка
    this.bonkEdge = false; // был ли клик/тап/клавиша Bonk с прошлого кадра
    this.mouseDX = 0; // движение мыши/свайп за кадр
    this.mouseDY = 0;
    this.wheelDelta = 0;

    this._camDrag = null; // перетаскивание зажатой ПКМ: {lastX, lastY}
    this._mouseClick = null; // нажатие ЛКМ под Bonk: {x, y, time, moved}
    this._pointers = new Map(); // тач-указатели: {role, x, y, startX, startY, time, moved, baseX, baseY}
    this._pinchDist = 0;

    this.joyBaseEl = document.getElementById('joy-base');
    this.joyKnobEl = document.getElementById('joy-knob');

    this._bind();
  }

  // Зажато ли действие (имя из ACTIONS)
  isDown(action) {
    if (action === 'jump' && this.touchJumpHeld) return true;
    return ACTIONS[action].some((id) => this.keys.has(id));
  }

  // Локальный вектор движения: x — стрейф, y — вперёд.
  // Джойстик приоритетнее клавиш; нули если ввода нет.
  getMoveVector() {
    for (const p of this._pointers.values()) {
      if (p.role !== 'joy') continue;
      const ox = p.x - p.baseX;
      const oy = p.y - p.baseY;
      const len = Math.hypot(ox, oy) / JOY_RADIUS;
      if (len < JOY_DEADZONE) return { x: 0, y: 0 };
      const clamped = Math.min(len, 1);
      return { x: (ox / (len * JOY_RADIUS)) * clamped, y: (-oy / (len * JOY_RADIUS)) * clamped };
    }
    const y = (this.isDown('forward') ? 1 : 0) - (this.isDown('back') ? 1 : 0);
    const x = (this.isDown('right') ? 1 : 0) - (this.isDown('left') ? 1 : 0);
    return { x, y };
  }

  // Забрать событие Bonk (true один раз на нажатие)
  consumeBonk() {
    const value = this.bonkEdge;
    this.bonkEdge = false;
    return value;
  }

  // Вызывать в конце кадра: сбрасывает накопленные за кадр дельты
  endFrame() {
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheelDelta = 0;
  }

  _bind() {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      const key = e.key ? e.key.toLowerCase() : null;
      if (key) this.keys.add(key);
      // Bonk с клавиши — по фронту нажатия, без автоповтора
      if (!e.repeat && (ACTIONS.bonk.includes(e.code) || (key && ACTIONS.bonk.includes(key)))) {
        this.bonkEdge = true;
      }
      if (PREVENT_DEFAULT.has(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.key) this.keys.delete(e.key.toLowerCase());
    });
    window.addEventListener('blur', () => this._reset());

    // Указатели (мышь и тач) вешаем на canvas, окно — для продолжения жеста
    this.element.addEventListener('pointerdown', (e) => this._onPointerDown(e));
    window.addEventListener('pointermove', (e) => this._onPointerMove(e));
    window.addEventListener('pointerup', (e) => this._onPointerUp(e));
    window.addEventListener('pointercancel', (e) => this._onPointerUp(e));

    this.element.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.wheelDelta += e.deltaY;
      },
      { passive: false }
    );
    this.element.addEventListener('contextmenu', (e) => e.preventDefault());

    this._bindButtons();
  }

  _bindButtons() {
    const btnJump = document.getElementById('btn-jump');
    const btnBonk = document.getElementById('btn-bonk');
    if (btnJump) {
      btnJump.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.touchJumpHeld = true;
      });
      const release = () => {
        this.touchJumpHeld = false;
      };
      btnJump.addEventListener('pointerup', release);
      btnJump.addEventListener('pointercancel', release);
      btnJump.addEventListener('pointerleave', release);
    }
    if (btnBonk) {
      btnBonk.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.bonkEdge = true;
      });
    }
  }

  _onPointerDown(e) {
    if (e.pointerType === 'touch') {
      document.body.classList.add('touch-active');
      const cams = [...this._pointers.values()].filter((p) => p.role === 'cam').length;
      const hasJoy = [...this._pointers.values()].some((p) => p.role === 'joy');

      let role = null;
      if (e.clientX < window.innerWidth / 2 && !hasJoy) role = 'joy';
      else if (cams < 2) role = 'cam';
      if (!role) return;

      this._pointers.set(e.pointerId, {
        role,
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
        baseX: e.clientX,
        baseY: e.clientY,
        time: performance.now(),
        moved: false,
      });
      if (role === 'joy') this._showJoy(e.clientX, e.clientY);
      return;
    }

    // ПКМ — перетаскивание камеры; ЛКМ — короткий клик под Bonk
    if (e.button === 2) {
      this._camDrag = { lastX: e.clientX, lastY: e.clientY };
    } else if (e.button === 0) {
      this._mouseClick = {
        x: e.clientX,
        y: e.clientY,
        time: performance.now(),
        moved: false,
      };
    }
  }

  _onPointerMove(e) {
    if (e.pointerType === 'touch') {
      const p = this._pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > 8) p.moved = true;

      if (p.role === 'joy') {
        this._updateJoy(p);
      } else {
        this.mouseDX += dx;
        this.mouseDY += dy;
        // два пальца камеры — пинч-зум по изменению расстояния
        const cams = [...this._pointers.values()].filter((q) => q.role === 'cam');
        if (cams.length === 2) {
          const dist = Math.hypot(cams[0].x - cams[1].x, cams[0].y - cams[1].y);
          if (this._pinchDist) this.wheelDelta += (this._pinchDist - dist) * 3;
          this._pinchDist = dist;
        }
      }
      return;
    }

    // мышь
    if (this._camDrag) {
      this.mouseDX += e.clientX - this._camDrag.lastX;
      this.mouseDY += e.clientY - this._camDrag.lastY;
      this._camDrag.lastX = e.clientX;
      this._camDrag.lastY = e.clientY;
    } else if (this._mouseClick) {
      if (Math.hypot(e.clientX - this._mouseClick.x, e.clientY - this._mouseClick.y) > CLICK_MAX_DIST) {
        this._mouseClick.moved = true;
      }
    }
  }

  _onPointerUp(e) {
    if (e.pointerType === 'touch') {
      const p = this._pointers.get(e.pointerId);
      if (!p) return;
      this._pointers.delete(e.pointerId);
      if (p.role === 'joy') {
        this._hideJoy();
      } else if (p.role === 'cam') {
        // короткий тап без смещения — Bonk
        const quick = performance.now() - p.time < TAP_MAX_TIME;
        if (!p.moved && quick) this.bonkEdge = true;
        if (![...this._pointers.values()].some((q) => q.role === 'cam')) this._pinchDist = 0;
      }
      return;
    }

    // мышь
    if (e.button === 2) {
      this._camDrag = null;
      return;
    }
    if (e.button === 0 && this._mouseClick) {
      const quick = performance.now() - this._mouseClick.time < CLICK_MAX_TIME;
      if (!this._mouseClick.moved && quick) this.bonkEdge = true;
      this._mouseClick = null;
    }
  }

  _reset() {
    this.keys.clear();
    this._camDrag = null;
    this._mouseClick = null;
    this._pointers.clear();
    this.touchJumpHeld = false;
    this._pinchDist = 0;
    this._hideJoy();
  }

  _showJoy(x, y) {
    if (!this.joyBaseEl) return;
    this.joyBaseEl.style.display = 'block';
    this.joyBaseEl.style.left = `${x - JOY_RADIUS}px`;
    this.joyBaseEl.style.top = `${y - JOY_RADIUS}px`;
    if (this.joyKnobEl) {
      this.joyKnobEl.style.left = `${JOY_RADIUS - 28}px`;
      this.joyKnobEl.style.top = `${JOY_RADIUS - 28}px`;
    }
  }

  _updateJoy(p) {
    if (!this.joyKnobEl) return;
    let ox = p.x - p.baseX;
    let oy = p.y - p.baseY;
    const len = Math.hypot(ox, oy);
    if (len > JOY_RADIUS) {
      ox = (ox / len) * JOY_RADIUS;
      oy = (oy / len) * JOY_RADIUS;
    }
    this.joyKnobEl.style.left = `${JOY_RADIUS + ox - 28}px`;
    this.joyKnobEl.style.top = `${JOY_RADIUS + oy - 28}px`;
  }

  _hideJoy() {
    if (this.joyBaseEl) this.joyBaseEl.style.display = 'none';
  }
}