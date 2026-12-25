export const TABLE_W = 256;
export const TABLE_H = 420;
export const BALL_R = 11.2;
export const CUE_HOME_X = TABLE_W / 2;
export const CUE_HOME_Y = TABLE_H * 0.77;
export const MAX_SHOT_SPEED = 760;

export interface Pocket {
  x: number;
  y: number;
  captureR: number;
  magnetR: number;
  isSide: boolean;
}

export interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  accent: string;
  label: string;
  isCue: boolean;
  isGold: boolean;
  pocketed: boolean;
  /** Shrink animation when falling into a pocket (0 -> 1) */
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
  ballHits: { x: number; y: number; intensity: number }[];
  railHits: { x: number; y: number; intensity: number }[];
  pocketed: Ball[];
  cueScratched: boolean;
}

export interface AimPreview {
  hitType: 'ball' | 'rail' | 'none';
  ghostX: number;
  ghostY: number;
  targetDirX?: number;
  targetDirY?: number;
  deflectDirX?: number;
  deflectDirY?: number;
  hitBall?: Ball;
}

export const POCKETS: Pocket[] = [
  { x: 5, y: 5, captureR: 20, magnetR: 32, isSide: false },
  { x: TABLE_W - 5, y: 5, captureR: 20, magnetR: 32, isSide: false },
  { x: -1, y: TABLE_H / 2, captureR: 18.5, magnetR: 29, isSide: true },
  { x: TABLE_W + 1, y: TABLE_H / 2, captureR: 18.5, magnetR: 29, isSide: true },
  { x: 5, y: TABLE_H - 5, captureR: 20, magnetR: 32, isSide: false },
  { x: TABLE_W - 5, y: TABLE_H - 5, captureR: 20, magnetR: 32, isSide: false },
];

const CORNER_GAP = 21;
const SIDE_GAP = 19;

/** Explicit inner rail segments leaving realistic openings for all 6 pockets */
export const RAILS: Segment[] = [
  // Top rail
  { ax: CORNER_GAP, ay: 0, bx: TABLE_W - CORNER_GAP, by: 0 },
  // Bottom rail
  { ax: CORNER_GAP, ay: TABLE_H, bx: TABLE_W - CORNER_GAP, by: TABLE_H },
  // Left upper & lower rails
  { ax: 0, ay: CORNER_GAP, bx: 0, by: TABLE_H / 2 - SIDE_GAP },
  { ax: 0, ay: TABLE_H / 2 + SIDE_GAP, bx: 0, by: TABLE_H - CORNER_GAP },
  // Right upper & lower rails
  { ax: TABLE_W, ay: CORNER_GAP, bx: TABLE_W, by: TABLE_H / 2 - SIDE_GAP },
  { ax: TABLE_W, ay: TABLE_H / 2 + SIDE_GAP, bx: TABLE_W, by: TABLE_H - CORNER_GAP },
];

const SUBSTEPS = 12;
const BALL_RESTITUTION = 0.94;
const RAIL_RESTITUTION = 0.84;
const VISCOUS_FRICTION = 1.05;
const ROLL_DRAG = 52;
const STOP_SPEED = 5.5;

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
    // 1. Integrate + subtle pocket funnel assist
    for (const b of balls) {
      if (b.pocketed) continue;
      b.x += b.vx * subDt;
      b.y += b.vy * subDt;

      // Subtle magnetic pull when close to a pocket so near-misses feel juicy
      const spd = Math.hypot(b.vx, b.vy);
      if (spd > 6 && !b.isCue) {
        for (const p of POCKETS) {
          const dx = p.x - b.x;
          const dy = p.y - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist < p.magnetR && dist > 1) {
            const pull = ((p.magnetR - dist) / p.magnetR) * 440;
            b.vx += (dx / dist) * pull * subDt;
            b.vy += (dy / dist) * pull * subDt;
          }
        }
      }

      // Check pocket capture
      for (const p of POCKETS) {
        const d = Math.hypot(b.x - p.x, b.y - p.y);
        if (d < p.captureR) {
          b.pocketed = true;
          b.sinkAnim = 0.01;
          b.sinkX = p.x;
          b.sinkY = p.y;
          b.vx = 0;
          b.vy = 0;
          if (b.isCue) {
            events.cueScratched = true;
          } else {
            events.pocketed.push(b);
          }
          break;
        }
      }
    }

    // 2. Ball-to-ball elastic collisions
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
            const intensity = Math.min(1, Math.abs(vn) / 520);
            if (intensity > 0.08) {
              events.ballHits.push({
                x: (a.x + b.x) * 0.5,
                y: (a.y + b.y) * 0.5,
                intensity,
              });
            }
          }
        }
      }
    }

    // 3. Ball-to-rail segment collisions (handles rounded pocket jaws cleanly)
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
          const overlap = BALL_R - dist;
          b.x += nx * overlap;
          b.y += ny * overlap;
          const vn = b.vx * nx + b.vy * ny;
          if (vn < 0) {
            b.vx -= (1 + RAIL_RESTITUTION) * vn * nx;
            b.vy -= (1 + RAIL_RESTITUTION) * vn * ny;
            const intensity = Math.min(1, Math.abs(vn) / 480);
            if (intensity > 0.12) {
              events.railHits.push({ x: cx, y: cy, intensity });
            }
          }
        }
      }

      // Hard outer safety clamp so no ball can ever escape viewport bounds
      if (b.x < -14 || b.x > TABLE_W + 14 || b.y < -14 || b.y > TABLE_H + 14) {
        b.x = Math.max(BALL_R, Math.min(TABLE_W - BALL_R, b.x));
        b.y = Math.max(BALL_R, Math.min(TABLE_H - BALL_R, b.y));
        b.vx *= -0.6;
        b.vy *= -0.6;
      }
    }
  }

  // 4. Rolling friction once per outer frame
  const damp = Math.exp(-VISCOUS_FRICTION * dt);
  for (const b of balls) {
    if (b.pocketed) continue;
    b.vx *= damp;
    b.vy *= damp;
    const spd = Math.hypot(b.vx, b.vy);
    const nextSpd = Math.max(0, spd - ROLL_DRAG * dt);
    if (nextSpd <= STOP_SPEED) {
      b.vx = 0;
      b.vy = 0;
    } else if (spd > 0) {
      const ratio = nextSpd / spd;
      b.vx *= ratio;
      b.vy *= ratio;
    }
  }

  return events;
}

/** Analytical ghost-ball raycast for dual aiming guideline */
export function computeAimPreview(
  cue: Ball,
  dirX: number,
  dirY: number,
  balls: Ball[],
): AimPreview {
  const len = Math.hypot(dirX, dirY);
  if (len < 1e-4) {
    return { hitType: 'none', ghostX: cue.x, ghostY: cue.y };
  }
  const ux = dirX / len;
  const uy = dirY / len;

  let bestT = 9999;
  let hitType: 'ball' | 'rail' | 'none' = 'none';
  let hitBall: Ball | undefined;

  // Check ray vs inner box walls for fallback ghost point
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

  // Check ray vs every active object ball (sphere of radius 2*BALL_R)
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
    const thc = Math.sqrt(hitRSq - perpSq);
    const t = proj - thc;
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

    // Orthogonal cue deflection tangent vector
    const dot = ux * targetDirX + uy * targetDirY;
    let defX = ux - dot * targetDirX;
    let defY = uy - dot * targetDirY;
    const dLen = Math.hypot(defX, defY);
    if (dLen > 0.05) {
      defX /= dLen;
      defY /= dLen;
    } else {
      defX = 0;
      defY = 0;
    }
    return {
      hitType: 'ball',
      ghostX,
      ghostY,
      targetDirX,
      targetDirY,
      deflectDirX: defX,
      deflectDirY: defY,
      hitBall,
    };
  }

  // Rail reflection stub
  let rdx = ux;
  let rdy = uy;
  if (Math.abs(ghostX - minX) < 1.2 || Math.abs(ghostX - maxX) < 1.2) {
    rdx = -ux;
  } else {
    rdy = -uy;
  }
  return {
    hitType: 'rail',
    ghostX,
    ghostY,
    targetDirX: rdx,
    targetDirY: rdy,
  };
}

export function findSafeCueSpot(balls: Ball[]): { x: number; y: number } {
  const candidates = [
    { x: CUE_HOME_X, y: CUE_HOME_Y },
    { x: CUE_HOME_X - 36, y: CUE_HOME_Y },
    { x: CUE_HOME_X + 36, y: CUE_HOME_Y },
    { x: CUE_HOME_X, y: CUE_HOME_Y - 34 },
    { x: CUE_HOME_X, y: CUE_HOME_Y + 34 },
  ];
  for (const c of candidates) {
    const blocked = balls.some(
      (b) => !b.pocketed && !b.isCue && Math.hypot(b.x - c.x, b.y - c.y) < BALL_R * 2.2,
    );
    if (!blocked) return c;
  }
  return { x: CUE_HOME_X, y: CUE_HOME_Y };
}
