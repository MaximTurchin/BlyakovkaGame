// Коллизии двора: выталкивание круга (персонаж или NPC) из препятствий
// и поиск свободных точек для спавна. Препятствия — прямоугольники (AABB)
// и круги; кусты коллизий не имеют (проходимые). Верхняя грань коробки
// может быть платформой, на которую можно запрыгнуть и стоять (стол,
// лавочки, мангал); для стен и забора она бесконечна — сверху не встать.

export class Colliders {
  constructor() {
    this.boxes = []; // { minX, maxX, minZ, maxZ, top }
    this.circles = []; // { x, z, r }
  }

  // top — высота верхней грани: если она ниже ног, коробку переступают,
  // а не обходят (Infinity — наверх не забраться: стена, забор, машина).
  addBox(minX, maxX, minZ, maxZ, top = Infinity) {
    this.boxes.push({ minX, maxX, minZ, maxZ, top });
  }

  addCircle(x, z, r) {
    this.circles.push({ x, z, r });
  }

  // Свободна ли точка (круг радиуса r): не накрыта ли препятствиями.
  // Для прямоугольников используется расширенная рамка — чуть консервативно,
  // но для спавна этого достаточно.
  isFree(x, z, r) {
    for (const b of this.boxes) {
      if (x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r) return false;
    }
    for (const c of this.circles) {
      const dx = x - c.x;
      const dz = z - c.z;
      const minD = c.r + r;
      if (dx * dx + dz * dz < minD * minD) return false;
    }
    return true;
  }

  // Выталкивает круг (центр x/z, радиус r) из всех препятствий.
  // feetY — высота ног: коробки, верхняя грань которых ниже ног,
  // переступаются, а не обходят. Два прохода — для устойчивости в углах.
  // Возвращает [x, z].
  resolve(x, z, r, feetY = 0) {
    for (let pass = 0; pass < 2; pass++) {
      for (const b of this.boxes) {
        if (feetY >= b.top - 0.01) continue; // верх ниже ног — переступаем платформу
        // Ближайшая точка прямоугольника к центру круга
        const px = Math.min(Math.max(x, b.minX), b.maxX);
        const pz = Math.min(Math.max(z, b.minZ), b.maxZ);
        const dx = x - px;
        const dz = z - pz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;

        if (d2 > 1e-9) {
          // Круг снаружи: отталкиваем вдоль нормали к ближайшей точке
          const d = Math.sqrt(d2);
          x = px + (dx / d) * r;
          z = pz + (dz / d) * r;
        } else {
          // Центр внутри прямоугольника: наружу через ближайшую грань
          const left = x - b.minX;
          const right = b.maxX - x;
          const back = z - b.minZ;
          const front = b.maxZ - z;
          const m = Math.min(left, right, back, front);
          if (m === left) x = b.minX - r;
          else if (m === right) x = b.maxX + r;
          else if (m === back) z = b.minZ - r;
          else z = b.maxZ + r;
        }
      }

      for (const c of this.circles) {
        const dx = x - c.x;
        const dz = z - c.z;
        const minD = c.r + r;
        const d2 = dx * dx + dz * dz;
        if (d2 >= minD * minD) continue;
        const d = Math.sqrt(Math.max(d2, 1e-9));
        x = c.x + (dx / d) * minD;
        z = c.z + (dz / d) * minD;
      }
    }
    return [x, z];
  }

  // Высота опоры под ногами: самая высокая «платформенная» верхняя грань,
  // накрываемая кругом (центр x/z, радиус r). maxY — высота ног до падения:
  // платформы с верхом выше не считаются (в них ещё не забрались).
  groundHeightAt(x, z, r, maxY) {
    const m = r * 0.45; // небольшой запас, чтобы не соскальзывать с края
    let g = 0;
    for (const b of this.boxes) {
      if (b.top === Infinity || b.top > maxY + 0.01) continue;
      if (x < b.minX - m || x > b.maxX + m || z < b.minZ - m || z > b.maxZ + m) continue;
      if (b.top > g) g = b.top;
    }
    return g;
  }

  // Случайная свободная точка в области {minX, maxX, minZ, maxZ}.
  // taken — уже занятые точки [[x, z], ...], minDist — минимальная дистанция
  // между точками (чтобы NPC не толкались). Возвращает [x, z].
  findFreePoint(area, r, taken = [], minDist = 0) {
    for (let attempt = 0; attempt < 300; attempt++) {
      const x = area.minX + Math.random() * (area.maxX - area.minX);
      const z = area.minZ + Math.random() * (area.maxZ - area.minZ);
      if (!this.isFree(x, z, r)) continue;
      let farEnough = true;
      for (const [tx, tz] of taken) {
        if (Math.hypot(x - tx, z - tz) < minDist) {
          farEnough = false;
          break;
        }
      }
      if (farEnough) return [x, z];
    }
    return [0, 0]; // запасной вариант (практично недостижим)
  }
}