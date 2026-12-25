export const TABLE_W = 256;
export const TABLE_H = 420;
export const BALL_R = 11.0;
export const CUE_HOME_X = TABLE_W / 2;
export const CUE_HOME_Y = TABLE_H * 0.78;
export const MAX_SHOT_SPEED = 1080;

export interface Pocket {
  x: number;
  y: number;
  captureR: number;
  magnetR: number;
  isSide: boolean;
}

export interface Ball {
  id: number;
  /** Number used for sequential targeting (1, 2, 3...) */
  order: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Longitudinal spin vector (px/s equivalent) for follow/draw */
  spinX: number;
  spinY: number;
  /** Sidespin / English in [-1, 1] scaled by power (+ = right english, - = left english) */
  english: number;
  color: string;
  accent: string;
  label: string;
  isCue: boolean;
  isGold: boolean;
  pocketed: boolean;
  sinkAnim: number;
  sinkX: number;
  sinkY: number;
}

export interface Segment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

export interface PhysicsEvents {
  ballHits: { x: number; y: number; intensity: number; aId: number; bId: number }[];
  railHits: { x: number; y: number; intensity: number; englishUsed: boolean }[];
  pocketed: Ball[];
  cueScratched: boolean;
}

export interface AimPreview {
  hitType: 'ball' | 'rail' | 'none';
  ghostX: number;
  ghostY: number;
  targetDirX?: number;
  targetDirY?: number;
  /** Cue ball predicted path after collision (accounts for follow/draw) */
  cuePostDirX?: number;
  cuePostDirY?: number;
  hitBall?: Ball;
}

export const POCKETS: Pocket[] = [
  { x: 5, y: 5, captureR: 20.5, magnetR: 33, isSide: false },
  { x: TABLE_W - 5, y: 5, captureR: 20.5, magnetR: 33, isSide: false },
  { x: -1, y: TABLE_H / 2, captureR: 19, magnetR: 30, isSide: true },
  { x: TABLE_W + 1, y: TABLE_H / 2, captureR: 19, magnetR: 30, isSide: true },
  { x: 5, y: TABLE_H - 5, captureR: 20.5, magnetR: 33, isSide: false },
  { x: TABLE_W - 5, y: TABLE_H - 5, captureR: 20.5, magnetR: 33, isSide: false },
];

const CORNER_GAP = 22;
const SIDE_GAP = 19.5;

export const RAILS: Segment[] = [
  { ax: CORNER_GAP, ay: 0, bx: TABLE_W - CORNER_GAP, by: 0 },
  { ax: CORNER_GAP, ay: TABLE_H, bx: TABLE_W - CORNER_GAP, by: TABLE_H },
  { ax: 0, ay: CORNER_GAP, bx: 0, by: TABLE_H / 2 - SIDE_GAP },
  { ax: 0, ay: TABLE_H / 2 + SIDE_GAP, bx: 0, by: TABLE_H - CORNER_GAP },
  { ax: TABLE_W, ay: CORNER_GAP, bx: TABLE_W, by: TABLE_H / 2 - SIDE_GAP },
  { ax: TABLE_W, ay: TABLE_H / 2 + SIDE_GAP, bx: TABLE_W, by: TABLE_H - CORNER_GAP },
];

// Tuned so green (~25%) rolls ~1 table length, yellow (~50%) ~2 lengths, red (100%) ~3 lengths
const SUBSTEPS = 18;
const BALL_RESTITUTION = 0.95;
const RAIL_RESTITUTION = 0.86;
const VISCOUS_FRICTION = 0.72;
const ROLL_DRAG = 36;
const STOP_SPEED = 5.0;

export function shotSpeedFromPower(power: number): number {
  const p = Math.max(0, Math.min(1, power));
  return MAX_SHOT_SPEED * (0.18 + Math.pow(p, 0.85) * 0.82);
}

/** Strike cue ball with normalized tip offset: tipX in [-1,1] (L/R english), tipY in [-1,1] (-1=follow/top, +1=draw/bottom) */
export function strikeCueBall(
  cue: Ball,
  dirX: number,
  dirY: number,
  power: number,
  tipX: number,
  tipY: number,
): number {
  const len = Math.hypot(dirX, dirY) || 1;
  const ux = dirX / len;
  const uy = dirY / len;
  const speed = shotSpeedFromPower(power);
  cue.vx = ux * speed;
  cue.vy = uy * speed;

  // Longitudinal follow / draw spin vector
  const followFactor = -Math.max(-1, Math.min(1, tipY)) * 0.92;
  cue.spinX = ux * speed * followFactor;
  cue.spinY = uy * speed * followFactor;

  // Lateral english scaled moderately by shot power
  const strengthScale = 0.55 + Math.min(1, power) * 0.45;
  cue.english = Math.max(-1, Math.min(1, tipX)) * strengthScale;
  return speed;
}

export function areBallsMoving(balls: Ball[]): boolean {
  for (const b of balls) {
    if (b.pocketed) continue;
    if (Math.hypot(b.vx, b.vy) > STOP_SPEED) return true;
  }
  return false;
}

export function stepPhysics(balls: Ball[], rawDt: number): PhysicsEvents {
  const dt = Math.min(rawDt, 0.035);
  const subDt = dt / SUBSTEPS;
  const events: PhysicsEvents = {
    ballHits: [],
    railHits: [],
    pocketed: [],
    cueScratched: false,
  };

  for (let s = 0; s < SUBSTEPS; s++) {
    // 1. Integrate + pocket funnel
    for (const b of balls) {
      if (b.pocketed) continue;
      b.x += b.vx * subDt;
      b.y += b.vy * subDt;

      const spd = Math.hypot(b.vx, b.vy);
      if (spd > 6 && !b.isCue) {
        for (const p of POCKETS) {
          const dx = p.x - b.x;
          const dy = p.y - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist < p.magnetR && dist > 1) {
            const pull = ((p.magnetR - dist) / p.magnetR) * 460;
            b.vx += (dx / dist) * pull * subDt;
            b.vy += (dy / dist) * pull * subDt;
          }
        }
      }

      for (const p of POCKETS) {
        if (Math.hypot(b.x - p.x, b.y - p.y) < p.captureR) {
          b.pocketed = true;
          b.sinkAnim = 0.01;
          b.sinkX = p.x;
          b.sinkY = p.y;
          b.vx = 0;
          b.vy = 0;
          b.spinX = 0;
          b.spinY = 0;
          b.english = 0;
          if (b.isCue) events.cueScratched = true;
          else events.pocketed.push(b);
          break;
        }
      }
    }

    // 2. Ball-to-ball elastic collision + follow/draw/SIT transfer
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (a.pocketed) continue;
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j];
        if (b.pocketed) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;
        const minDist = BALL_R * 2;
        if (distSq < minDist * minDist && distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minDist - dist) * 0.5;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const vn = rvx * nx + rvy * ny;
          if (vn < 0) {
            const jImp = (-(1 + BALL_RESTITUTION) * vn) * 0.5;
            a.vx -= jImp * nx;
            a.vy -= jImp * ny;
            b.vx += jImp * nx;
            b.vy += jImp * ny;

            // Follow / Draw transfer on cue ball impact along collision normal
            if (a.isCue) {
              const sNorm = a.spinX * nx + a.spinY * ny;
              a.vx += nx * sNorm * 0.58;
              a.vy += ny * sNorm * 0.58;
              // Slight spin-induced throw (SIT) on object ball
              const tx = -ny;
              const ty = nx;
              b.vx += tx * a.english * Math.abs(vn) * 0.045;
              b.vy += ty * a.english * Math.abs(vn) * 0.045;
              a.spinX *= 0.22;
              a.spinY *= 0.22;
              a.english *= 0.68;
            } else if (b.isCue) {
              const sNorm = -(b.spinX * nx + b.spinY * ny);
              b.vx -= nx * sNorm * 0.58;
              b.vy -= ny * sNorm * 0.58;
              const tx = -ny;
              const ty = nx;
              a.vx -= tx * b.english * Math.abs(vn) * 0.045;
              a.vy -= ty * b.english * Math.abs(vn) * 0.045;
              b.spinX *= 0.22;
              b.spinY *= 0.22;
              b.english *= 0.68;
            }

            const intensity = Math.min(1, Math.abs(vn) / 680);
            if (intensity > 0.06) {
              events.ballHits.push({
                x: (a.x + b.x) * 0.5,
                y: (a.y + b.y) * 0.5,
                intensity,
                aId: a.id,
                bId: b.id,
              });
            }
          }
        }
      }
    }

    // 3. Ball-to-rail collisions with universal English (sidespin) angle shift
    for (const b of balls) {
      if (b.pocketed) continue;
      for (const seg of RAILS) {
        const abx = seg.bx - seg.ax;
        const aby = seg.by - seg.ay;
        const abLenSq = abx * abx + aby * aby;
        const t = Math.max(0, Math.min(1, ((b.x - seg.ax) * abx + (b.y - seg.ay) * aby) / abLenSq));
        const cx = seg.ax + abx * t;
        const cy = seg.ay + aby * t;
        const dx = b.x - cx;
        const dy = b.y - cy;
        const distSq = dx * dx + dy * dy;
        if (distSq < BALL_R * BALL_R && distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          b.x += nx * (BALL_R - dist);
          b.y += ny * (BALL_R - dist);

          const vn = b.vx * nx + b.vy * ny;
          if (vn < 0) {
            const impactSpd = Math.abs(vn);
            b.vx -= (1 + RAIL_RESTITUTION) * vn * nx;
            b.vy -= (1 + RAIL_RESTITUTION) * vn * ny;

            // Universal shooter's right vector: top rail n=(0,1) -> rightVec=(1,0)
            let englishUsed = false;
            if (Math.abs(b.english) > 0.05) {
              const rx = ny;
              const ry = -nx;
              const kick = b.english * Math.max(90, impactSpd * 0.56);
              b.vx += rx * kick;
              b.vy += ry * kick;
              b.english *= 0.42;
              englishUsed = true;
            }
            b.spinX *= 0.65;
            b.spinY *= 0.65;

            const intensity = Math.min(1, impactSpd / 600);
            if (intensity > 0.1) {
              events.railHits.push({ x: cx, y: cy, intensity, englishUsed });
            }
          }
        }
      }

      if (b.x < -14 || b.x > TABLE_W + 14 || b.y < -14 || b.y > TABLE_H + 14) {
        b.x = Math.max(BALL_R, Math.min(TABLE_W - BALL_R, b.x));
        b.y = Math.max(BALL_R, Math.min(TABLE_H - BALL_R, b.y));
        b.vx *= -0.6;
        b.vy *= -0.6;
      }
    }
  }

  // 4. Cloth friction & gradual spin decay once per frame
  const damp = Math.exp(-VISCOUS_FRICTION * dt);
  const spinDamp = Math.exp(-0.42 * dt);
  const engDamp = Math.exp(-0.28 * dt);
  for (const b of balls) {
    if (b.pocketed) continue;
    b.vx *= damp;
    b.vy *= damp;
    b.spinX *= spinDamp;
    b.spinY *= spinDamp;
    b.english *= engDamp;

    const spd = Math.hypot(b.vx, b.vy);
    const nextSpd = Math.max(0, spd - ROLL_DRAG * dt);
    if (nextSpd <= STOP_SPEED) {
      b.vx = 0;
      b.vy = 0;
      b.spinX = 0;
      b.spinY = 0;
      b.english = 0;
    } else if (spd > 0) {
      const ratio = nextSpd / spd;
      b.vx *= ratio;
      b.vy *= ratio;
    }
  }

  return events;
}

/** Analytical ghost-ball aiming raycast including spin/english directional preview */
export function computeAimPreview(
  cue: Ball,
  dirX: number,
  dirY: number,
  balls: Ball[],
  tipX = 0,
  tipY = 0,
): AimPreview {
  const len = Math.hypot(dirX, dirY);
  if (len < 1e-4) return { hitType: 'none', ghostX: cue.x, ghostY: cue.y };
  const ux = dirX / len;
  const uy = dirY / len;

  let bestT = 9999;
  let hitType: 'ball' | 'rail' | 'none' = 'none';
  let hitBall: Ball | undefined;

  const minX = BALL_R;
  const maxX = TABLE_W - BALL_R;
  const minY = BALL_R;
  const maxY = TABLE_H - BALL_R;
  const wallCandidates: number[] = [];
  if (ux > 1e-5) wallCandidates.push((maxX - cue.x) / ux);
  if (ux < -1e-5) wallCandidates.push((minX - cue.x) / ux);
  if (uy > 1e-5) wallCandidates.push((maxY - cue.y) / uy);
  if (uy < -1e-5) wallCandidates.push((minY - cue.y) / uy);
  for (const wt of wallCandidates) {
    if (wt > 0 && wt < bestT) {
      bestT = wt;
      hitType = 'rail';
    }
  }

  const hitR = BALL_R * 2;
  const hitRSq = hitR * hitR;
  for (const b of balls) {
    if (b.pocketed || b.isCue) continue;
    const fx = b.x - cue.x;
    const fy = b.y - cue.y;
    const proj = fx * ux + fy * uy;
    if (proj <= 0) continue;
    const perpSq = fx * fx + fy * fy - proj * proj;
    if (perpSq >= hitRSq) continue;
    const t = proj - Math.sqrt(hitRSq - perpSq);
    if (t > 0 && t < bestT) {
      bestT = t;
      hitType = 'ball';
      hitBall = b;
    }
  }

  if (hitType === 'none' || bestT > 1000) {
    return { hitType: 'none', ghostX: cue.x, ghostY: cue.y };
  }

  const ghostX = cue.x + ux * bestT;
  const ghostY = cue.y + uy * bestT;

  if (hitType === 'ball' && hitBall) {
    const tdx = hitBall.x - ghostX;
    const tdy = hitBall.y - ghostY;
    const tLen = Math.hypot(tdx, tdy) || 1;
    const targetDirX = tdx / tLen;
    const targetDirY = tdy / tLen;

    // Tangent deflection + follow/draw push along impact normal
    const dot = ux * targetDirX + uy * targetDirY;
    const tanX = ux - dot * targetDirX;
    const tanY = uy - dot * targetDirY;
    const spinPush = -tipY * 0.62 * Math.max(0.25, dot);
    let postX = tanX + targetDirX * spinPush;
    let postY = tanY + targetDirY * spinPush;
    const pLen = Math.hypot(postX, postY);
    if (pLen > 0.05) {
      postX /= pLen;
      postY /= pLen;
    } else {
      postX = 0;
      postY = 0;
    }

    return {
      hitType: 'ball',
      ghostX,
      ghostY,
      targetDirX,
      targetDirY,
      cuePostDirX: postX,
      cuePostDirY: postY,
      hitBall,
    };
  }

  // Rail bounce with English bias preview
  let nx = 0;
  let ny = 0;
  if (Math.abs(ghostX - minX) < 1.5) nx = 1;
  else if (Math.abs(ghostX - maxX) < 1.5) nx = -1;
  else if (Math.abs(ghostY - minY) < 1.5) ny = 1;
  else ny = -1;

  const vn = ux * nx + uy * ny;
  let rdx = ux - (1 + RAIL_RESTITUTION) * vn * nx;
  let rdy = uy - (1 + RAIL_RESTITUTION) * vn * ny;
  if (Math.abs(tipX) > 0.05) {
    const rx = ny;
    const ry = -nx;
    const bias = tipX * Math.abs(vn) * 0.52;
    rdx += rx * bias;
    rdy += ry * bias;
  }
  const rLen = Math.hypot(rdx, rdy) || 1;
  return {
    hitType: 'rail',
    ghostX,
    ghostY,
    targetDirX: rdx / rLen,
    targetDirY: rdy / rLen,
  };
}

export function findSafeCueSpot(balls: Ball[]): { x: number; y: number } {
  const candidates = [
    { x: CUE_HOME_X, y: CUE_HOME_Y },
    { x: CUE_HOME_X - 38, y: CUE_HOME_Y },
    { x: CUE_HOME_X + 38, y: CUE_HOME_Y },
    { x: CUE_HOME_X, y: CUE_HOME_Y - 38 },
    { x: CUE_HOME_X, y: CUE_HOME_Y + 34 },
  ];
  for (const c of candidates) {
    const blocked = balls.some(
      (b) => !b.pocketed && !b.isCue && Math.hypot(b.x - c.x, b.y - c.y) < BALL_R * 2.25,
    );
    if (!blocked) return c;
  }
  return { x: CUE_HOME_X, y: CUE_HOME_Y };
}
