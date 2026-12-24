import * as THREE from 'three';
import { CAMERA } from './config.js';

// Камера от третьего лица: вращение мышью (зажатая ЛКМ),
// зум колесом, плавное следование за игроком.
export class FollowCamera {
  constructor(camera, input) {
    this.camera = camera;
    this.input = input;

    this.yaw = 0; // азимут вокруг игрока
    this.pitch = 0.35; // угол подъёма
    this.distance = CAMERA.distance;

    this.target = new THREE.Vector3(); // точка, на которую смотрит камера
    this._offset = new THREE.Vector3();
    this._desired = new THREE.Vector3();
    this._initialized = false;
  }

  update(playerPosition, dt) {
    // Вращение мышью
    this.yaw -= this.input.mouseDX * CAMERA.sensitivity;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch + this.input.mouseDY * CAMERA.sensitivity * 0.8,
      CAMERA.minPitch,
      CAMERA.maxPitch
    );

    // Зум колесом
    this.distance = THREE.MathUtils.clamp(
      this.distance * (1 + this.input.wheelDelta * 0.001),
      CAMERA.minDistance,
      CAMERA.maxDistance
    );

    // Точка прицела — голова игрока
    this.target.set(playerPosition.x, playerPosition.y + CAMERA.height, playerPosition.z);

    // Желаемая позиция камеры вокруг игрока (сфера вокруг target)
    const cosPitch = Math.cos(this.pitch);
    this._offset
      .set(Math.sin(this.yaw) * cosPitch, Math.sin(this.pitch), Math.cos(this.yaw) * cosPitch)
      .multiplyScalar(this.distance);
    this._desired.copy(this.target).add(this._offset);

    if (!this._initialized) {
      this.camera.position.copy(this._desired);
      this._initialized = true;
    } else {
      // Экспоненциальное сглаживание (не зависит от частоты кадров)
      const t = 1 - Math.exp(-CAMERA.smoothing * dt);
      this.camera.position.lerp(this._desired, t);
    }

    this.camera.lookAt(this.target);
  }
}