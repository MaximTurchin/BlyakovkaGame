import * as THREE from 'three';
import { WORLD, PLAYER } from './config.js';
import { createHumanoid, createNameSprite, lerpAngle } from './character.js';
import { knockNPC } from './npc.js';

// Светланикус — управляемый персонаж: бег, прыжок, гравитация,
// границы двора и коллизии с препятствиями, анимация бега и сценарий
// биты (Bonk). Рука для headpat не привязана к игроку — она отдельная
// временная сущность в сцене (см. patHand.js); игроку остаётся лишь
// довернуться к цели (faceTowards).
export class Player {
  constructor(scene, input, colliders) {
    // Светланикус — героиня: женская фигура, волосы, грудь-«треугольник»
    const { group, parts } = createHumanoid({ bodyColor: PLAYER.color, female: true });
    this.group = group;
    this.parts = parts;

    // имя над головой
    group.add(createNameSprite('Светланикус'));

    // бита в правой руке — скрыта до Bonk
    const bat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.085, 0.95, 10),
      new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.35, metalness: 0.6 })
    );
    bat.rotation.x = Math.PI / 2; // вдоль +Z (вперёд от кисти)
    bat.position.set(0, -0.62, 0.45);
    bat.castShadow = true;
    bat.visible = false;
    parts.arms[1].add(bat);
    this.bat = bat;

    scene.add(group);

    this.input = input;
    this.colliders = colliders;
    this.velocityY = 0;
    this.grounded = true;
    this.facing = Math.PI; // лицом к калитке (на север), спина к дороге
    this.movePhase = 0; // фаза анимации бега
    this.sprinting = false; // бежит ли быстро (спринт) — для звука
    this.action = null; // {type: 'bonk', t, duration, hitAt?, onHit?, hitFired?}

    // Старт на дороге между машинами
    this.group.position.set(...WORLD.playerSpawn);
    this.group.rotation.y = this.facing;
  }

  // Возврат на точку спавна (новый раунд из главного меню)
  resetToSpawn() {
    this.group.position.set(...WORLD.playerSpawn);
    this.group.rotation.y = this.facing;
    this.velocityY = 0;
    this.grounded = true;
    this.action = null;
    this.sprinting = false;
    this.bat.visible = false; // бита спрятана, если раунд прервался на Bonk
    if (this.parts.chest) this.parts.chest.rotation.x = 0;
  }

  // Сценарий биты: замах-удар-возврат; в момент удара срабатывает onHit,
  // в тот же момент — onImpact (звук удара; см. js/interaction.js).
  // Если npc === null — замах в пустоту: без удара и без доворота.
  playBonk(npc, onImpact = null) {
    this.action = {
      type: 'bonk',
      t: 0,
      duration: 0.85,
      hitAt: 0.3,
      hitFired: false,
      impactFired: false,
      onHit: npc ? () => knockNPC(npc) : null,
      onImpact,
    };
    if (npc) this.faceTowards(npc.group.position);
  }

  // Разворот к точке (используется перед headpat — хлопать будет
  // отдельная рука из patHand.js, игроку достаточно встать к цели лицом)
  faceTowards(pos) {
    const dx = pos.x - this.group.position.x;
    const dz = pos.z - this.group.position.z;
    this.facing = Math.atan2(dx, dz);
  }

  // cameraYaw — азимут камеры: движение считается относительно взгляда игрока
  update(dt, cameraYaw) {
    // таймлайн текущей анимации действия
    if (this.action) {
      const a = this.action;
      a.t += dt;
      if (a.onHit && !a.hitFired && a.t >= a.hitAt) {
        a.hitFired = true;
        a.onHit();
      }
      if (a.onImpact && !a.impactFired && a.t >= a.hitAt) {
        a.impactFired = true;
        a.onImpact();
      }
      if (a.t >= a.duration) {
        this.action = null;
        this.bat.visible = false;
      }
    }
    // --- Направление движения (джойстик или клавиши), относительно камеры.
    // Действие (Bonk) движение не прерывает: можно бить и бежать одновременно ---
    const local = this.input.getMoveVector();
    const moving = local.x !== 0 || local.y !== 0;
    if (moving) {
      // «Вперёд» — от камеры; «вправо» — перпендикулярно направлению камеры
      const sin = Math.sin(cameraYaw);
      const cos = Math.cos(cameraYaw);
      const move = new THREE.Vector3(
        -sin * local.y + cos * local.x,
        0,
        -cos * local.y - sin * local.x
      );
      if (move.lengthSq() > 0) move.normalize();

      const sprint = this.input.isDown('sprint') ? PLAYER.sprintMult : 1;
      this.group.position.addScaledVector(move, PLAYER.speed * sprint * dt);
      // флаг «бежит быстро» — для звука бега (см. js/sound.js)
      this.sprinting = sprint > 1 && this.grounded;

      // Плавный поворот персонажа в сторону движения
      const targetFacing = Math.atan2(move.x, move.z);
      this.facing = lerpAngle(this.facing, targetFacing, 1 - Math.exp(-12 * dt));
    } else {
      this.sprinting = false;
    }
    this.group.rotation.y = this.facing;

    // --- Прыжок и гравитация ---
    if (this.grounded && this.input.isDown('jump')) {
      this.velocityY = PLAYER.jumpForce;
      this.grounded = false;
    }
    const prevY = this.group.position.y;
    this.velocityY -= PLAYER.gravity * dt;
    this.group.position.y += this.velocityY * dt;

    // Приземление на опору: верх «платформенной» коробки (стол 0.84, лавочки
    // 0.5, мангал 1.12), накрываемый кругом ног, либо земля. Верх берётся
    // по высоте ДО движения (prevY), чтобы на большой скорости не «туннелировать»
    // сквозь тонкую платформу. Высота прыжка ~1.8 — на мангал запрыгнуть можно.
    if (this.velocityY <= 0) {
      const support = this.colliders.groundHeightAt(
        this.group.position.x,
        this.group.position.z,
        PLAYER.radius,
        prevY
      );
      if (this.group.position.y <= support) {
        this.group.position.y = support;
        this.velocityY = 0;
        this.grounded = true;
      } else {
        this.grounded = false; // сошли с края платформы — продолжаем падать
      }
    }

    // --- Границы мира и коллизии с препятствиями ---
    const p = this.group.position;
    p.x = THREE.MathUtils.clamp(p.x, WORLD.bounds.minX, WORLD.bounds.maxX);
    p.z = THREE.MathUtils.clamp(p.z, WORLD.bounds.minZ, WORLD.bounds.maxZ);
    // feetY = p.y: коробки с верхом ниже ног (стол, лавочки, мангал) не
    // обходят, а переступают; стены и забор (верх бесконечен) всегда плотные.
    const [rx, rz] = this.colliders.resolve(p.x, p.z, PLAYER.radius, p.y);
    p.x = rx;
    p.z = rz;

    this._animate(dt, moving);
  }

  _animate(dt, moving) {
    const { arms, legs, head, torso } = this.parts;

    if (moving && this.grounded) this.movePhase += dt * 10;

    if (this.action) {
      this._animateAction(moving);
      return;
    }

    if (moving && this.grounded) {
      // Бег: ноги и руки качаются в противофазе
      const swing = Math.sin(this.movePhase) * 0.7;
      legs[0].rotation.x = swing;
      legs[1].rotation.x = -swing;
      arms[0].rotation.x = -swing;
      arms[1].rotation.x = swing;
      head.position.y = 2.02 + Math.abs(Math.sin(this.movePhase)) * 0.04;
      if (this.parts.chest) this.parts.chest.rotation.x = 0;
    } else if (!this.grounded) {
      // Прыжок: ручки чуть назад, ножки поджаты
      arms[0].rotation.x = -0.6;
      arms[1].rotation.x = -0.6;
      legs[0].rotation.x = 0.35;
      legs[1].rotation.x = -0.2;
    } else {
      // Стоя: плавно возвращаем всё в исходное
      const k = 1 - Math.exp(-10 * dt);
      for (const limb of [...arms, ...legs]) {
        limb.rotation.x += (0 - limb.rotation.x) * k;
      }
      head.position.y += (2.02 - head.position.y) * k;
      torso.rotation.x += (0 - torso.rotation.x) * k;
      head.rotation.x += (0 - head.rotation.x) * k;
      if (this.parts.chest) {
        this.parts.chest.rotation.x += (0 - this.parts.chest.rotation.x) * k;
      }
    }
  }

  // Приоритетная поза Bonk-сценария поверх бега/прыжка
  _animateAction(moving) {
    const a = this.action;
    const { arms, head, torso } = this.parts;
    const t = a.t;

    // bonk: замах (0-0.25) — удар (0.25-0.4) — возврат (0.4-0.85)
    let armX;
    if (t < 0.25) armX = THREE.MathUtils.lerp(0, -2.5, t / 0.25);
    else if (t < 0.4) armX = THREE.MathUtils.lerp(-2.5, -0.5, (t - 0.25) / 0.15);
    else armX = THREE.MathUtils.lerp(-0.5, 0, Math.min(1, (t - 0.4) / 0.45));
    arms[1].rotation.x = armX;
    arms[0].rotation.x = 0;
    this._setLegs(moving);
    // Торс при Bonk неподвижен; наклон и «покачка» остаются за грудью
    torso.rotation.x = 0;
    if (this.parts.chest) {
      this.parts.chest.rotation.x = t < 0.4 ? 0.22 : -0.22;
    }
    head.rotation.x = 0;
    this.bat.visible = true;
  }

  // Ноги во время действия: если Светланикус бежит — шаг продолжается, иначе стоят
  _setLegs(moving) {
    const { legs } = this.parts;
    if (moving && this.grounded) {
      const swing = Math.sin(this.movePhase) * 0.7;
      legs[0].rotation.x = swing;
      legs[1].rotation.x = -swing;
    } else {
      legs[0].rotation.x = 0;
      legs[1].rotation.x = 0;
    }
  }
}