export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  shape: 'circle' | 'shard' | 'ring' | 'star';
  rotation: number;
  vRot: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

export function spawnBurst(
  target: Particle[],
  x: number,
  y: number,
  color: string,
  count = 10,
  options?: {
    speed?: number;
    gravity?: number;
    size?: number;
    shape?: Particle['shape'];
    includeRing?: boolean;
  },
): void {
  const speed = options?.speed ?? 190;
  const gravity = options?.gravity ?? 420;
  const baseSize = options?.size ?? 5.5;
  const shape = options?.shape ?? 'circle';

  if (options?.includeRing) {
    target.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: baseSize * 2.2,
      color,
      alpha: 0.75,
      life: 0,
      maxLife: 0.34,
      gravity: 0,
      shape: 'ring',
      rotation: 0,
      vRot: 0,
    });
  }

  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55;
    const spd = speed * (0.45 + Math.random() * 0.75);
    target.push({
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd - 45,
      size: baseSize * (0.65 + Math.random() * 0.75),
      color,
      alpha: 1,
      life: 0,
      maxLife: 0.38 + Math.random() * 0.25,
      gravity,
      shape,
      rotation: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 10,
    });
  }
}

export function updateAndDrawParticles(
  ctx: CanvasRenderingContext2D,
  particles: Particle[],
  dt: number,
): void {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life += dt;
    if (p.life >= p.maxLife) {
      particles.splice(i, 1);
      continue;
    }
    const t = p.life / p.maxLife;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.gravity * dt;
    p.rotation += p.vRot * dt;

    ctx.save();
    ctx.globalAlpha = Math.max(0, (1 - t) * p.alpha);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);

    if (p.shape === 'ring') {
      const r = p.size + t * 34;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = Math.max(1, (1 - t) * 4.5);
      ctx.stroke();
    } else if (p.shape === 'shard') {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(0, -p.size);
      ctx.lineTo(p.size * 0.72, p.size * 0.45);
      ctx.lineTo(-p.size * 0.7, p.size * 0.65);
      ctx.closePath();
      ctx.fill();
    } else if (p.shape === 'star') {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      for (let s = 0; s < 5; s++) {
        const outer = (s * Math.PI * 2) / 5 - Math.PI / 2;
        const inner = outer + Math.PI / 5;
        ctx.lineTo(Math.cos(outer) * p.size, Math.sin(outer) * p.size);
        ctx.lineTo(Math.cos(inner) * p.size * 0.42, Math.sin(inner) * p.size * 0.42);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, p.size * (1 - t * 0.35), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

export function updateAndDrawTexts(
  ctx: CanvasRenderingContext2D,
  texts: FloatingText[],
  dt: number,
): void {
  for (let i = texts.length - 1; i >= 0; i--) {
    const f = texts[i];
    f.life += dt;
    if (f.life >= f.maxLife) {
      texts.splice(i, 1);
      continue;
    }
    const t = f.life / f.maxLife;
    f.y += f.vy * dt;
    f.vy *= 0.94;
    const scale = t < 0.18 ? 0.65 + (t / 0.18) * 0.48 : 1.13 - (t - 0.18) * 0.25;

    ctx.save();
    ctx.globalAlpha = t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3);
    ctx.translate(f.x, f.y);
    ctx.scale(scale, scale);
    ctx.font = `900 ${f.size}px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255, 253, 249, 0.92)';
    ctx.strokeText(f.text, 0, 0);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, 0, 0);
    ctx.restore();
  }
}
