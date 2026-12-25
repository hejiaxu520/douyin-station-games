import './styles.css';
import { haptic, sfx } from '../../kit/audio';
import {
  type FloatingText,
  type Particle,
  spawnBurst,
  updateAndDrawParticles,
  updateAndDrawTexts,
} from '../../kit/fx';
import { generatePosterDataUrl } from '../../kit/poster';
import { safeGetJson, safeSetJson } from '../../kit/storage';
import type { StationApp, StationContext } from '../../kit/types';
import {
  BALL_R,
  type Ball,
  CUE_HOME_X,
  CUE_HOME_Y,
  MAX_SHOT_SPEED,
  POCKETS,
  TABLE_H,
  TABLE_W,
  areBallsMoving,
  computeAimPreview,
  findSafeCueSpot,
  stepPhysics,
} from './physics';

interface RackSpec {
  name: string;
  tip: string;
  balls: { x: number; y: number; color: string; accent: string; label: string; gold?: boolean }[];
}

interface SavedBest {
  bestTotalStrokes: number | null;
}

const SAVE_KEY = 'station_mini_pool_v1';
const FRAME_THICKNESS = 18;
const MAX_PULL_PX = 128;
const MIN_PULL_PX = 14;

const PALETTE = [
  { color: '#EE5A42', accent: '#FFF2EE', label: '1' },
  { color: '#F4A236', accent: '#FFF8E8', label: '2' },
  { color: '#3B78D8', accent: '#EFF5FF', label: '3' },
  { color: '#9B6EE0', accent: '#F6F0FF', label: '4' },
  { color: '#38B088', accent: '#ECFAF4', label: '5' },
  { color: '#E86A92', accent: '#FFF0F5', label: '6' },
  { color: '#E06D3C', accent: '#FFF3EC', label: '7' },
];

const RACKS: RackSpec[] = [
  {
    name: '经典开局 · 6 球三角阵',
    tip: '任一位置向后拉杆蓄力，瞄准尖端冲散球堆！',
    balls: (() => {
      const cx = TABLE_W / 2;
      const topY = 128;
      const d = BALL_R * 2.1;
      const dy = d * 0.87;
      return [
        { x: cx, y: topY + dy * 2, ...PALETTE[0] },
        { x: cx - d * 0.5, y: topY + dy, ...PALETTE[1] },
        { x: cx + d * 0.5, y: topY + dy, ...PALETTE[2] },
        { x: cx - d, y: topY, ...PALETTE[3] },
        { x: cx, y: topY, color: '#F5B82E', accent: '#FFFCE6', label: '8', gold: true },
        { x: cx + d, y: topY, ...PALETTE[4] },
      ];
    })(),
  },
  {
    name: '双廊狙击 · 7 球通道阵',
    tip: '两侧球正对袋口，试试连进解压感',
    balls: [
      { x: 46, y: 66, ...PALETTE[0] },
      { x: TABLE_W - 46, y: 66, ...PALETTE[1] },
      { x: 46, y: 174, ...PALETTE[2] },
      { x: TABLE_W - 46, y: 174, ...PALETTE[3] },
      { x: TABLE_W / 2, y: 138, color: '#F5B82E', accent: '#FFFCE6', label: '8', gold: true },
      { x: TABLE_W / 2 - 34, y: 98, ...PALETTE[4] },
      { x: TABLE_W / 2 + 34, y: 98, ...PALETTE[5] },
    ],
  },
  {
    name: '一杆爆裂 · 8 球菱形阵',
    tip: '终局大爆散，看你一杆最多能进几颗',
    balls: (() => {
      const cx = TABLE_W / 2;
      const cy = 128;
      const d = BALL_R * 2.12;
      return [
        { x: cx, y: cy + d * 2, ...PALETTE[0] },
        { x: cx - d * 0.65, y: cy + d, ...PALETTE[1] },
        { x: cx + d * 0.65, y: cy + d, ...PALETTE[2] },
        { x: cx - d * 1.3, y: cy, ...PALETTE[3] },
        { x: cx, y: cy, color: '#F5B82E', accent: '#FFFCE6', label: '8', gold: true },
        { x: cx + d * 1.3, y: cy, ...PALETTE[4] },
        { x: cx - d * 0.65, y: cy - d, ...PALETTE[5] },
        { x: cx + d * 0.65, y: cy - d, ...PALETTE[6] },
      ];
    })(),
  },
];

function getRank(strokes: number, clearedAll: boolean, bestCombo: number): {
  title: string;
  stamp: string;
  comment: string;
} {
  if (clearedAll && strokes <= 10) {
    return {
      title: '一杆清台大魔王',
      stamp: '封神杆法',
      comment: '球桌是你的主场，这走位连台球厅老板都得递巧克粉！',
    };
  }
  if (clearedAll && (strokes <= 15 || bestCombo >= 3)) {
    return {
      title: '角度魔术师',
      stamp: '丝滑清台',
      comment: '双线预判玩得飞起，一杆落袋的声响听得太解压了。',
    };
  }
  if (clearedAll) {
    return {
      title: '稳健杆法家',
      stamp: '全盘清空',
      comment: '不急不躁稳稳收袋，每一杆都有自己的小节奏！',
    };
  }
  return {
    title: '快乐描边大师',
    stamp: '重在解压',
    comment: '进不进无所谓，听那一串清脆的瓷球撞击声就已经爽到了。',
  };
}

export const miniPoolApp: StationApp = {
  meta: {
    id: 'pool',
    title: '一杆解压局',
    subtitle: '迷你台球馆',
    accent: '#1B7A69',
    tag: '打台球',
  },

  mount(ctx: StationContext) {
    const saved = safeGetJson<SavedBest>(SAVE_KEY, { bestTotalStrokes: null });
    ctx.setStageTheme('#F2ECE1', '#2B211A');

    const root = document.createElement('div');
    root.className = 'mp-root';
    root.innerHTML = `
      <div class="mp-header">
        <div>
          <span class="mp-kicker">迷你台球馆 · 9:16 爽感版</span>
          <h1 class="mp-title">一杆解压局</h1>
        </div>
        <div class="mp-rack-pill" id="mp-rack-pill">第 1 / ${RACKS.length} 台</div>
      </div>
      <div class="mp-metrics">
        <div class="mp-metric"><small>本台剩余</small><strong class="accent" id="mp-remain">6</strong></div>
        <div class="mp-metric"><small>总杆数</small><strong id="mp-strokes">0</strong></div>
        <div class="mp-metric"><small>一杆最高进</small><strong id="mp-best-combo">0</strong></div>
      </div>
      <div class="mp-table-wrap">
        <canvas class="mp-canvas" id="mp-canvas"></canvas>
        <div class="mp-toast" id="mp-toast"></div>
      </div>
      <div class="mp-rack-label" id="mp-rack-label">${RACKS[0].name}</div>
      <div class="mp-actions">
        <button type="button" class="mp-btn secondary" id="mp-reset-btn">重摆本台</button>
        <button type="button" class="mp-btn primary" id="mp-cert-btn">出段位证</button>
      </div>
    `;
    ctx.container.appendChild(root);

    const rackPillEl = root.querySelector<HTMLDivElement>('#mp-rack-pill')!;
    const remainEl = root.querySelector<HTMLElement>('#mp-remain')!;
    const strokesEl = root.querySelector<HTMLElement>('#mp-strokes')!;
    const bestComboEl = root.querySelector<HTMLElement>('#mp-best-combo')!;
    const rackLabelEl = root.querySelector<HTMLDivElement>('#mp-rack-label')!;
    const toastEl = root.querySelector<HTMLDivElement>('#mp-toast')!;
    const canvas = root.querySelector<HTMLCanvasElement>('#mp-canvas')!;
    const resetBtn = root.querySelector<HTMLButtonElement>('#mp-reset-btn')!;
    const certBtn = root.querySelector<HTMLButtonElement>('#mp-cert-btn')!;
    const gctx = canvas.getContext('2d')!;

    let width = 300;
    let height = 400;
    let scale = 1;
    let originX = 0;
    let originY = 0;

    let rackIdx = 0;
    let balls: Ball[] = [];
    let particles: Particle[] = [];
    let texts: FloatingText[] = [];
    let totalStrokes = 0;
    let rackStrokes = 0;
    let totalPocketed = 0;
    let shotPocketed = 0;
    let bestCombo = 0;
    let shotInProgress = false;
    let pendingAdvanceTimer = 0;
    let pendingScratch = false;
    let clearedAll = false;
    let rackRecords: { name: string; strokes: number }[] = [];

    let isAiming = false;
    let dragAnchor = { x: 0, y: 0 };
    let dragCurrent = { x: 0, y: 0 };
    let toastTimer = 0;
    let shakeTime = 0;
    let shakeAmp = 0;
    let lastClackAt = 0;
    let lastCushionAt = 0;
    let certBackdrop: HTMLDivElement | null = null;
    let rafId = 0;
    let lastFrame = performance.now();
    let elapsed = 0;

    function showToast(msg: string): void {
      toastEl.textContent = msg;
      toastEl.classList.add('visible');
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => toastEl.classList.remove('visible'), 1700);
    }

    function getCue(): Ball {
      return balls[0];
    }

    function remainingObjectBalls(): number {
      return balls.filter((b) => !b.isCue && !b.pocketed).length;
    }

    function syncHud(): void {
      rackPillEl.textContent = `第 ${rackIdx + 1} / ${RACKS.length} 台`;
      remainEl.textContent = String(remainingObjectBalls());
      strokesEl.textContent = String(totalStrokes);
      bestComboEl.textContent = String(bestCombo);
      rackLabelEl.textContent = RACKS[rackIdx].name;
    }

    function loadRack(index: number, showTip = true): void {
      window.clearTimeout(pendingAdvanceTimer);
      pendingAdvanceTimer = 0;
      rackIdx = index;
      rackStrokes = 0;
      shotInProgress = false;
      shotPocketed = 0;
      pendingScratch = false;
      isAiming = false;
      const spec = RACKS[index];
      balls = [
        {
          id: 0,
          x: CUE_HOME_X,
          y: CUE_HOME_Y,
          vx: 0,
          vy: 0,
          color: '#FFFDF9',
          accent: '#FFFFFF',
          label: '',
          isCue: true,
          isGold: false,
          pocketed: false,
          sinkAnim: 0,
          sinkX: 0,
          sinkY: 0,
        },
        ...spec.balls.map((sb, i) => ({
          id: i + 1,
          x: sb.x,
          y: sb.y,
          vx: 0,
          vy: 0,
          color: sb.color,
          accent: sb.accent,
          label: sb.label,
          isCue: false,
          isGold: Boolean(sb.gold),
          pocketed: false,
          sinkAnim: 0,
          sinkX: 0,
          sinkY: 0,
        })),
      ];
      syncHud();
      if (showTip) showToast(spec.tip);
    }

    function closeCert(): void {
      if (certBackdrop) {
        certBackdrop.remove();
        certBackdrop = null;
      }
    }

    function restartCampaign(): void {
      closeCert();
      totalStrokes = 0;
      totalPocketed = 0;
      bestCombo = 0;
      clearedAll = false;
      rackRecords = [];
      particles = [];
      texts = [];
      loadRack(0, true);
    }

    function resize(): void {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      gctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const outerW = TABLE_W + FRAME_THICKNESS * 2;
      const outerH = TABLE_H + FRAME_THICKNESS * 2;
      scale = Math.min((width - 8) / outerW, (height - 8) / outerH);
      originX = (width - TABLE_W * scale) * 0.5;
      originY = (height - TABLE_H * scale) * 0.5;
    }

    function showCertificate(): void {
      if (certBackdrop) return;
      sfx.stamp();
      if (clearedAll && (saved.bestTotalStrokes === null || totalStrokes < saved.bestTotalStrokes)) {
        saved.bestTotalStrokes = totalStrokes;
        safeSetJson(SAVE_KEY, saved);
      }

      const rank = getRank(totalStrokes, clearedAll, bestCombo);
      const rackSummary = rackRecords.length > 0 ? `（各台：${rackRecords.map((r) => `${r.strokes}杆`).join(' / ')}）` : '';
      const backdrop = document.createElement('div');
      backdrop.className = 'mp-cert-backdrop';
      backdrop.innerHTML = `
        <div class="mp-cert-card">
          <div class="mp-cert-stamp">${rank.stamp}</div>
          <span class="mp-cert-tag">迷你台球馆 · 段位证书</span>
          <h2 class="mp-cert-title">${rank.title}</h2>
          <p class="mp-cert-comment">${rank.comment}${rackSummary}</p>
          <div class="mp-cert-stats">
            <div class="mp-stat-box"><small>总击球杆数</small><strong>${totalStrokes} 杆</strong></div>
            <div class="mp-stat-box"><small>已落袋彩球</small><strong>${totalPocketed} 颗</strong></div>
            <div class="mp-stat-box"><small>一杆最高连进</small><strong>${bestCombo} 颗</strong></div>
            <div class="mp-stat-box"><small>历史最佳清台</small><strong>${saved.bestTotalStrokes !== null ? `${saved.bestTotalStrokes} 杆` : '待解锁'}</strong></div>
          </div>
          <div class="mp-cert-actions">
            <button type="button" class="mp-btn secondary" id="mp-cert-retry">再打一局</button>
            <button type="button" class="mp-btn primary" id="mp-cert-poster">保存段位海报</button>
          </div>
        </div>
      `;

      backdrop.querySelector('#mp-cert-retry')!.addEventListener('click', () => {
        sfx.click();
        restartCampaign();
      });

      backdrop.querySelector('#mp-cert-poster')!.addEventListener('click', () => {
        sfx.click();
        const url = generatePosterDataUrl({
          kicker: '一杆解压局 · 台球段位',
          title: '迷你台球馆清台成绩单',
          headline: rank.title,
          subtitle: clearedAll ? `3 台总计 ${totalStrokes} 杆清空` : `已落袋 ${totalPocketed} 颗彩球`,
          stampText: rank.stamp,
          stampColor: '#D94136',
          bgTop: '#EAF5F1',
          bgBottom: '#FFF8EE',
          accent: '#1B7A69',
          ink: '#2B211A',
          stats: [
            { label: '总击球杆数', value: `${totalStrokes} 杆`, highlight: true },
            { label: '一杆最高连进', value: `${bestCombo} 颗` },
            { label: '累计落袋', value: `${totalPocketed} 颗` },
            { label: '历史最佳清台', value: saved.bestTotalStrokes !== null ? `${saved.bestTotalStrokes} 杆` : '--' },
          ],
          comment: rank.comment,
          footerCta: '评论区晒出你的清台杆数，看看谁才是杆王',
          customDraw: (pctx, x, y, w, h) => {
            // Mini pool table illustration inside poster
            const tw = w - 120;
            const th = h - 44;
            const tx = x + 60;
            const ty = y + 22;
            pctx.fillStyle = '#6A3D24';
            pctx.fillRect(tx - 10, ty - 10, tw + 20, th + 20);
            pctx.fillStyle = '#1B7A69';
            pctx.fillRect(tx, ty, tw, th);
            const demoColors = ['#FFFDF9', '#EE5A42', '#F5B82E', '#3B78D8', '#E86A92'];
            demoColors.forEach((c, idx) => {
              const bx = tx + tw * (0.2 + idx * 0.15);
              const by = ty + th * (idx % 2 === 0 ? 0.42 : 0.62);
              pctx.beginPath();
              pctx.arc(bx, by, 16, 0, Math.PI * 2);
              pctx.fillStyle = c;
              pctx.fill();
              pctx.strokeStyle = '#2B211A';
              pctx.lineWidth = 2.5;
              pctx.stroke();
              pctx.beginPath();
              pctx.arc(bx - 5, by - 5, 4, 0, Math.PI * 2);
              pctx.fillStyle = 'rgba(255,255,255,0.75)';
              pctx.fill();
            });
          },
        });
        ctx.openPosterPreview(url, `mini-pool-${totalStrokes}.png`, '台球段位证书海报');
      });

      certBackdrop = backdrop;
      root.appendChild(backdrop);
    }

    function getAimVector(): { dirX: number; dirY: number; pull: number; power: number } {
      const dx = dragAnchor.x - dragCurrent.x;
      const dy = dragAnchor.y - dragCurrent.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1) return { dirX: 0, dirY: -1, pull: 0, power: 0 };
      const power = Math.max(0, Math.min(1, (dist - MIN_PULL_PX) / (MAX_PULL_PX - MIN_PULL_PX)));
      return { dirX: dx / dist, dirY: dy / dist, pull: dist, power };
    }

    const onPointerDown = (e: PointerEvent) => {
      if (shotInProgress || pendingAdvanceTimer || certBackdrop) return;
      if (getCue().pocketed) return;
      isAiming = true;
      const rect = canvas.getBoundingClientRect();
      dragAnchor = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      dragCurrent = { ...dragAnchor };
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isAiming) return;
      const rect = canvas.getBoundingClientRect();
      dragCurrent = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const onPointerUp = () => {
      if (!isAiming) return;
      isAiming = false;
      const { dirX, dirY, pull, power } = getAimVector();
      if (pull < MIN_PULL_PX) {
        return;
      }
      const cue = getCue();
      const speed = Math.max(115, MAX_SHOT_SPEED * (0.14 + power * 0.86));
      cue.vx = dirX * speed;
      cue.vy = dirY * speed;
      totalStrokes += 1;
      rackStrokes += 1;
      shotPocketed = 0;
      shotInProgress = true;
      sfx.cueStrike(power);
      haptic(Math.round(8 + power * 14));
      spawnBurst(particles, cue.x, cue.y, '#FFFFFF', 5, {
        speed: 75,
        gravity: 0,
        size: 3.5,
      });
      syncHud();
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', () => {
      isAiming = false;
    });

    resetBtn.addEventListener('click', () => {
      sfx.click();
      loadRack(rackIdx, false);
      showToast('已重新摆球，继续解压～');
    });

    certBtn.addEventListener('click', () => {
      sfx.click();
      showCertificate();
    });

    function drawTable(): void {
      const outerX = -FRAME_THICKNESS;
      const outerY = -FRAME_THICKNESS;
      const outerW = TABLE_W + FRAME_THICKNESS * 2;
      const outerH = TABLE_H + FRAME_THICKNESS * 2;

      // Ground drop shadow
      gctx.fillStyle = 'rgba(43, 33, 26, 0.2)';
      gctx.beginPath();
      roundRectPath(outerX, outerY + 6, outerW, outerH, 22);
      gctx.fill();

      // Walnut outer frame
      const fg = gctx.createLinearGradient(outerX, outerY, outerX + outerW, outerY + outerH);
      fg.addColorStop(0, '#7E4D31');
      fg.addColorStop(0.5, '#643921');
      fg.addColorStop(1, '#4C2A17');
      gctx.fillStyle = fg;
      gctx.beginPath();
      roundRectPath(outerX, outerY, outerW, outerH, 20);
      gctx.fill();
      gctx.strokeStyle = '#331C0F';
      gctx.lineWidth = 2;
      gctx.stroke();

      // Brass corner brackets
      gctx.fillStyle = '#DFB358';
      const cSz = 26;
      const corners = [
        [outerX, outerY],
        [outerX + outerW - cSz, outerY],
        [outerX, outerY + outerH - cSz],
        [outerX + outerW - cSz, outerY + outerH - cSz],
      ];
      for (const [cx, cy] of corners) {
        gctx.fillRect(cx + 2, cy + 2, cSz - 4, cSz - 4);
      }

      // Inner dark cushion border
      gctx.fillStyle = '#114F43';
      gctx.beginPath();
      roundRectPath(-5, -5, TABLE_W + 10, TABLE_H + 10, 8);
      gctx.fill();

      // Emerald velvet felt surface
      const feltGrad = gctx.createRadialGradient(
        TABLE_W * 0.5,
        TABLE_H * 0.4,
        24,
        TABLE_W * 0.5,
        TABLE_H * 0.5,
        TABLE_H * 0.72,
      );
      feltGrad.addColorStop(0, '#27917D');
      feltGrad.addColorStop(1, '#166758');
      gctx.fillStyle = feltGrad;
      gctx.fillRect(0, 0, TABLE_W, TABLE_H);

      // Subtle baulk line & head spot
      gctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      gctx.lineWidth = 1.2;
      gctx.beginPath();
      gctx.moveTo(0, CUE_HOME_Y);
      gctx.lineTo(TABLE_W, CUE_HOME_Y);
      gctx.stroke();
      gctx.beginPath();
      gctx.arc(CUE_HOME_X, CUE_HOME_Y, 26, Math.PI, 0, false);
      gctx.stroke();

      gctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      gctx.beginPath();
      gctx.arc(CUE_HOME_X, CUE_HOME_Y, 2.5, 0, Math.PI * 2);
      gctx.arc(TABLE_W / 2, 128, 2.5, 0, Math.PI * 2);
      gctx.fill();

      // Diamond rail sights
      gctx.fillStyle = 'rgba(244, 214, 146, 0.85)';
      [0.25, 0.75].forEach((t) => {
        gctx.beginPath();
        gctx.arc(-9, TABLE_H * t, 2, 0, Math.PI * 2);
        gctx.arc(TABLE_W + 9, TABLE_H * t, 2, 0, Math.PI * 2);
        gctx.fill();
      });
      [0.33, 0.67].forEach((t) => {
        gctx.beginPath();
        gctx.arc(TABLE_W * t, -9, 2, 0, Math.PI * 2);
        gctx.arc(TABLE_W * t, TABLE_H + 9, 2, 0, Math.PI * 2);
        gctx.fill();
      });

      // 6 pockets with leather rim
      for (const p of POCKETS) {
        gctx.beginPath();
        gctx.arc(p.x, p.y, p.captureR - 1, 0, Math.PI * 2);
        gctx.fillStyle = '#0D1A17';
        gctx.fill();
        gctx.strokeStyle = '#B88B4A';
        gctx.lineWidth = 2;
        gctx.stroke();
      }
    }

    function roundRectPath(x: number, y: number, w: number, h: number, r: number): void {
      gctx.moveTo(x + r, y);
      gctx.lineTo(x + w - r, y);
      gctx.quadraticCurveTo(x + w, y, x + w, y + r);
      gctx.lineTo(x + w, y + h - r);
      gctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      gctx.lineTo(x + r, y + h);
      gctx.quadraticCurveTo(x, y + h, x, y + h - r);
      gctx.lineTo(x, y + r);
      gctx.quadraticCurveTo(x, y, x + r, y);
      gctx.closePath();
    }

    function drawBall(b: Ball): void {
      let x = b.x;
      let y = b.y;
      let r = BALL_R;
      let alpha = 1;

      if (b.pocketed) {
        if (b.sinkAnim >= 1) return;
        const t = b.sinkAnim;
        x = b.x + (b.sinkX - b.x) * t;
        y = b.y + (b.sinkY - b.y) * t;
        r = BALL_R * (1 - t * 0.72);
        alpha = 1 - t;
      }

      gctx.save();
      gctx.globalAlpha = alpha;

      // Cast shadow on felt
      gctx.beginPath();
      gctx.arc(x + 2.2, y + 3.4, r * 0.96, 0, Math.PI * 2);
      gctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      gctx.fill();

      // Sphere gradient
      const bg = gctx.createRadialGradient(x - r * 0.34, y - r * 0.36, r * 0.08, x, y, r);
      bg.addColorStop(0, '#FFFFFF');
      bg.addColorStop(0.28, b.color);
      bg.addColorStop(1, b.isCue ? '#D8D1C7' : shadeHex(b.color, -38));
      gctx.beginPath();
      gctx.arc(x, y, r, 0, Math.PI * 2);
      gctx.fillStyle = bg;
      gctx.fill();

      // Number circle for object balls
      if (!b.isCue) {
        gctx.beginPath();
        gctx.arc(x, y, r * 0.46, 0, Math.PI * 2);
        gctx.fillStyle = b.accent;
        gctx.fill();

        gctx.fillStyle = b.isGold ? '#7C4200' : '#2B211A';
        gctx.font = '900 8px "PingFang SC", "Microsoft YaHei", sans-serif';
        gctx.textAlign = 'center';
        gctx.textBaseline = 'middle';
        gctx.fillText(b.label, x, y + 0.5);

        if (b.isGold) {
          gctx.strokeStyle = '#FFF7B8';
          gctx.lineWidth = 1.6;
          gctx.beginPath();
          gctx.arc(x, y, r - 0.8, 0, Math.PI * 2);
          gctx.stroke();
        }
      } else if (!shotInProgress && !isAiming && !b.pocketed) {
        // Gentle inviting pulse halo around cue ball when ready
        const pulse = (Math.sin(elapsed * 4.2) + 1) * 0.5;
        gctx.strokeStyle = `rgba(255, 255, 255, ${0.28 + pulse * 0.42})`;
        gctx.lineWidth = 1.8;
        gctx.beginPath();
        gctx.arc(x, y, r + 3 + pulse * 3.5, 0, Math.PI * 2);
        gctx.stroke();
      }

      // Gloss highlight dot
      gctx.beginPath();
      gctx.arc(x - r * 0.34, y - r * 0.34, r * 0.2, 0, Math.PI * 2);
      gctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      gctx.fill();

      gctx.restore();
    }

    function drawAimOverlay(): void {
      const cue = getCue();
      if (!isAiming || cue.pocketed) return;
      const { dirX, dirY, pull, power } = getAimVector();
      if (pull < MIN_PULL_PX) {
        // Subtle cancel ring
        gctx.save();
        gctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
        gctx.lineWidth = 1.5;
        gctx.setLineDash([4, 4]);
        gctx.beginPath();
        gctx.arc(cue.x, cue.y, BALL_R + 7, 0, Math.PI * 2);
        gctx.stroke();
        gctx.restore();
        return;
      }

      const aim = computeAimPreview(cue, dirX, dirY, balls);

      gctx.save();
      // Main dashed cue aim line
      gctx.setLineDash([5, 5]);
      gctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      gctx.lineWidth = 2;
      gctx.beginPath();
      gctx.moveTo(cue.x, cue.y);
      gctx.lineTo(aim.ghostX, aim.ghostY);
      gctx.stroke();
      gctx.setLineDash([]);

      // Ghost ball indicator
      if (aim.hitType !== 'none') {
        gctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
        gctx.lineWidth = 1.6;
        gctx.beginPath();
        gctx.arc(aim.ghostX, aim.ghostY, BALL_R, 0, Math.PI * 2);
        gctx.stroke();
      }

      // Target ball predicted path (gold!)
      if (aim.hitType === 'ball' && aim.targetDirX !== undefined && aim.targetDirY !== undefined && aim.hitBall) {
        gctx.strokeStyle = '#FFD166';
        gctx.lineWidth = 2.6;
        gctx.beginPath();
        gctx.moveTo(aim.hitBall.x, aim.hitBall.y);
        gctx.lineTo(aim.hitBall.x + aim.targetDirX * 110, aim.hitBall.y + aim.targetDirY * 110);
        gctx.stroke();

        // Cue tangent deflection stub
        if (aim.deflectDirX !== undefined && aim.deflectDirY !== undefined && (Math.abs(aim.deflectDirX) > 0.05 || Math.abs(aim.deflectDirY) > 0.05)) {
          gctx.strokeStyle = 'rgba(173, 240, 232, 0.72)';
          gctx.lineWidth = 1.6;
          gctx.beginPath();
          gctx.moveTo(aim.ghostX, aim.ghostY);
          gctx.lineTo(aim.ghostX + aim.deflectDirX * 42, aim.ghostY + aim.deflectDirY * 42);
          gctx.stroke();
        }
      } else if (aim.hitType === 'rail' && aim.targetDirX !== undefined && aim.targetDirY !== undefined) {
        gctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        gctx.lineWidth = 1.8;
        gctx.beginPath();
        gctx.moveTo(aim.ghostX, aim.ghostY);
        gctx.lineTo(aim.ghostX + aim.targetDirX * 52, aim.ghostY + aim.targetDirY * 52);
        gctx.stroke();
      }

      // Power ring around cue ball
      const pColor = power < 0.45 ? '#7AE582' : power < 0.78 ? '#FFD166' : '#EE5A42';
      gctx.strokeStyle = pColor;
      gctx.lineWidth = 3.2;
      gctx.beginPath();
      gctx.arc(cue.x, cue.y, BALL_R + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.08, power));
      gctx.stroke();

      // Wooden pool cue stick sliding back with power
      const offset = BALL_R + 7 + power * 42;
      const cueLen = 118;
      const startX = cue.x - dirX * offset;
      const startY = cue.y - dirY * offset;
      const endX = startX - dirX * cueLen;
      const endY = startY - dirY * cueLen;

      // Shadow
      gctx.strokeStyle = 'rgba(0,0,0,0.28)';
      gctx.lineWidth = 6.5;
      gctx.lineCap = 'round';
      gctx.beginPath();
      gctx.moveTo(startX + 2, startY + 4);
      gctx.lineTo(endX + 2, endY + 4);
      gctx.stroke();

      // Wood shaft
      gctx.strokeStyle = '#E8C592';
      gctx.lineWidth = 5;
      gctx.beginPath();
      gctx.moveTo(startX, startY);
      gctx.lineTo(endX, endY);
      gctx.stroke();

      // Dark handle butt
      const buttStartX = startX - dirX * 52;
      const buttStartY = startY - dirY * 52;
      gctx.strokeStyle = '#4A2B18';
      gctx.lineWidth = 6.2;
      gctx.beginPath();
      gctx.moveTo(buttStartX, buttStartY);
      gctx.lineTo(endX, endY);
      gctx.stroke();

      // Blue chalk tip
      gctx.strokeStyle = '#3B78D8';
      gctx.lineWidth = 4.6;
      gctx.beginPath();
      gctx.moveTo(startX, startY);
      gctx.lineTo(startX - dirX * 4, startY - dirY * 4);
      gctx.stroke();

      gctx.restore();
    }

    function shadeHex(hex: string, amt: number): string {
      const num = parseInt(hex.slice(1), 16);
      const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + amt));
      const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + amt));
      const b = Math.max(0, Math.min(255, (num & 255) + amt));
      return `rgb(${r},${g},${b})`;
    }

    function frame(now: number): void {
      const dt = Math.min(0.035, Math.max(0.001, (now - lastFrame) / 1000));
      lastFrame = now;
      elapsed += dt;

      if (shotInProgress) {
        const events = stepPhysics(balls, dt);

        if (events.ballHits.length > 0 && now - lastClackAt > 42) {
          const strongest = events.ballHits.reduce((a, b) => (b.intensity > a.intensity ? b : a));
          sfx.clack(strongest.intensity);
          lastClackAt = now;
          if (strongest.intensity > 0.6) {
            shakeTime = 0.06;
            shakeAmp = strongest.intensity * 3;
          }
          spawnBurst(particles, strongest.x, strongest.y, '#FFFFFF', 3, {
            speed: 75,
            gravity: 0,
            size: 2.5,
          });
        }

        if (events.railHits.length > 0 && now - lastCushionAt > 65) {
          const strongest = events.railHits.reduce((a, b) => (b.intensity > a.intensity ? b : a));
          sfx.cushion(strongest.intensity);
          lastCushionAt = now;
        }

        for (const pBall of events.pocketed) {
          shotPocketed += 1;
          totalPocketed += 1;
          bestCombo = Math.max(bestCombo, shotPocketed);
          sfx.pocket(shotPocketed);
          haptic(18);
          spawnBurst(particles, pBall.sinkX, pBall.sinkY, pBall.isGold ? '#FFD166' : pBall.color, 12, {
            speed: 145,
            gravity: 120,
            shape: pBall.isGold ? 'star' : 'circle',
            size: 5,
            includeRing: true,
          });
          texts.push({
            x: Math.max(46, Math.min(TABLE_W - 46, pBall.sinkX)),
            y: Math.max(30, pBall.sinkY - 10),
            vy: -42,
            text: shotPocketed >= 2 ? `一杆 ${shotPocketed} 连进!` : pBall.isGold ? '金球入袋!' : '进洞!',
            color: pBall.isGold || shotPocketed >= 2 ? '#D97706' : '#1B7A69',
            size: shotPocketed >= 2 ? 17 : 14,
            life: 0,
            maxLife: 0.9,
          });
          syncHud();
        }

        if (events.cueScratched) {
          pendingScratch = true;
          sfx.nope();
          showToast('母球洗袋啦，自动归位继续打～');
        }

        if (!areBallsMoving(balls)) {
          shotInProgress = false;
          if (pendingScratch) {
            pendingScratch = false;
            const spot = findSafeCueSpot(balls);
            const cue = getCue();
            cue.pocketed = false;
            cue.sinkAnim = 0;
            cue.x = spot.x;
            cue.y = spot.y;
            cue.vx = 0;
            cue.vy = 0;
          }
          if (remainingObjectBalls() === 0 && !pendingAdvanceTimer) {
            rackRecords.push({ name: RACKS[rackIdx].name, strokes: rackStrokes });
            sfx.finish();
            texts.push({
              x: TABLE_W / 2,
              y: TABLE_H / 2 - 20,
              vy: -24,
              text: `清台！${rackStrokes} 杆`,
              color: '#FFD166',
              size: 24,
              life: 0,
              maxLife: 1.0,
            });
            if (rackIdx < RACKS.length - 1) {
              pendingAdvanceTimer = window.setTimeout(() => {
                loadRack(rackIdx + 1, true);
              }, 850);
            } else {
              clearedAll = true;
              pendingAdvanceTimer = window.setTimeout(() => {
                pendingAdvanceTimer = 0;
                showCertificate();
              }, 850);
            }
          }
          syncHud();
        }
      }

      // Advance sink animations
      for (const b of balls) {
        if (b.pocketed && b.sinkAnim < 1) {
          b.sinkAnim = Math.min(1, b.sinkAnim + dt * 4.5);
        }
      }

      gctx.clearRect(0, 0, width, height);
      gctx.save();
      let sx = 0;
      let sy = 0;
      if (shakeTime > 0) {
        shakeTime -= dt;
        sx = (Math.random() - 0.5) * shakeAmp * 2;
        sy = (Math.random() - 0.5) * shakeAmp * 2;
      }
      gctx.translate(originX + sx, originY + sy);
      gctx.scale(scale, scale);

      drawTable();
      drawAimOverlay();
      for (const b of balls) {
        drawBall(b);
      }
      updateAndDrawParticles(gctx, particles, dt);
      updateAndDrawTexts(gctx, texts, dt);
      gctx.restore();

      rafId = requestAnimationFrame(frame);
    }

    resize();
    loadRack(0, true);
    const ro = new ResizeObserver(() => resize());
    ro.observe(canvas);
    rafId = requestAnimationFrame(frame);

    ctx.onCleanup(() => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.clearTimeout(toastTimer);
      window.clearTimeout(pendingAdvanceTimer);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      closeCert();
    });
  },
};
