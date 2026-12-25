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
import { LEVELS, type PoolLevel, TIERS, type TierId } from './levels';
import {
  BALL_R,
  type Ball,
  CUE_HOME_X,
  CUE_HOME_Y,
  POCKETS,
  TABLE_H,
  TABLE_W,
  areBallsMoving,
  computeAimPreview,
  findSafeCueSpot,
  stepPhysics,
  strikeCueBall,
} from './physics';

interface SavedProgress {
  clearedIds: string[];
  bestCombo: number;
}

const SAVE_KEY = 'station_mini_pool_v2';
const FRAME_THICKNESS = 18;
const MAX_PULL_PX = 104;
const MIN_PULL_PX = 12;

function describeSpin(tx: number, ty: number): string {
  const parts: string[] = [];
  if (ty <= -0.28) parts.push('高杆');
  else if (ty >= 0.28) parts.push('低杆');
  if (tx <= -0.28) parts.push('左塞');
  else if (tx >= 0.28) parts.push('右塞');
  return parts.length > 0 ? parts.join('+') : '中杆';
}

function getRank(clearedCount: number, totalFouls: number, bestCombo: number): {
  title: string;
  stamp: string;
  comment: string;
} {
  if (clearedCount >= LEVELS.length) {
    return {
      title: '九关大满贯杆神',
      stamp: '通关封神',
      comment: '高低杆、加塞、顺序收台样样精通，台球厅老板见了都服！',
    };
  }
  if (clearedCount >= 6 || bestCombo >= 3) {
    return {
      title: '加塞魔术大师',
      stamp: '高手认证',
      comment: '不仅打得准，还懂控线走位，离全通关只差临门一杆。',
    };
  }
  if (clearedCount >= 2 && totalFouls <= 2) {
    return {
      title: '稳健杆法家',
      stamp: '手感丝滑',
      comment: '节奏稳得很，建议再挑战一下【一杆残局】练练左右塞！',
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
    subtitle: '迷你台球馆 v2',
    accent: '#1B7A69',
    tag: '打台球',
  },

  mount(ctx: StationContext) {
    const saved = safeGetJson<SavedProgress>(SAVE_KEY, { clearedIds: [], bestCombo: 0 });
    const clearedSet = new Set<string>(saved.clearedIds);
    ctx.setStageTheme('#F2ECE1', '#2B211A');

    const root = document.createElement('div');
    root.className = 'mp-root';
    root.innerHTML = `
      <div class="mp-header">
        <div>
          <span class="mp-kicker">迷你台球馆 v2 · 高低杆/加塞/残局</span>
          <h1 class="mp-title">一杆解压局</h1>
        </div>
        <div class="mp-rack-pill" id="mp-progress-pill">已通关 0 / ${LEVELS.length}</div>
      </div>
      <div class="mp-tier-bar">
        <div class="mp-tier-pills" id="mp-tier-pills"></div>
        <div class="mp-lvl-dots" id="mp-lvl-dots"></div>
      </div>
      <div class="mp-metrics">
        <div class="mp-metric"><small id="mp-m1-label">本台剩余</small><strong class="accent" id="mp-m1-val">6</strong></div>
        <div class="mp-metric"><small id="mp-m2-label">本台杆数</small><strong id="mp-m2-val">0</strong></div>
        <div class="mp-metric"><small id="mp-m3-label">最高连进</small><strong id="mp-m3-val">0</strong></div>
      </div>
      <div class="mp-table-wrap">
        <canvas class="mp-canvas" id="mp-canvas"></canvas>
        <div class="mp-toast" id="mp-toast"></div>
        <div class="mp-spin-popover" id="mp-spin-popover">
          <div class="mp-spin-head">
            <span>母球击点</span>
            <button type="button" class="mp-spin-close" id="mp-spin-close">×</button>
          </div>
          <div class="mp-spin-pad" id="mp-spin-pad">
            <span class="mp-spin-axis-label top">高</span>
            <span class="mp-spin-axis-label bot">低</span>
            <span class="mp-spin-axis-label left">左</span>
            <span class="mp-spin-axis-label right">右</span>
            <div class="mp-spin-dot" id="mp-spin-dot"></div>
          </div>
          <div class="mp-spin-footer">
            <span class="mp-spin-tag" id="mp-spin-tag">中杆</span>
            <button type="button" class="mp-spin-center-btn" id="mp-spin-reset">回中</button>
          </div>
        </div>
        <div class="mp-fail-banner" id="mp-fail-banner" style="display:none">
          <span id="mp-fail-text">差一点点，调整力度或击点再试！</span>
          <button type="button" id="mp-fail-retry">秒重开</button>
        </div>
      </div>
      <div class="mp-rack-label">
        <span id="mp-rack-name">经典开局</span>
        <span class="mp-rack-pill" id="mp-spin-hint" style="display:none"></span>
      </div>
      <div class="mp-actions">
        <button type="button" class="mp-spin-trigger" id="mp-spin-trigger" title="调整母球高低杆和左右塞">
          <span class="mp-spin-mini-ball"><span class="mp-spin-mini-dot" id="mp-mini-dot"></span></span>
          <span id="mp-mini-label">中杆</span>
        </button>
        <button type="button" class="mp-btn secondary" id="mp-reset-btn">重摆本台</button>
        <button type="button" class="mp-btn primary" id="mp-cert-btn">段位证</button>
      </div>
    `;
    ctx.container.appendChild(root);

    const progressPill = root.querySelector<HTMLDivElement>('#mp-progress-pill')!;
    const tierPillsEl = root.querySelector<HTMLDivElement>('#mp-tier-pills')!;
    const lvlDotsEl = root.querySelector<HTMLDivElement>('#mp-lvl-dots')!;
    const m1Label = root.querySelector<HTMLElement>('#mp-m1-label')!;
    const m1Val = root.querySelector<HTMLElement>('#mp-m1-val')!;
    const m2Label = root.querySelector<HTMLElement>('#mp-m2-label')!;
    const m2Val = root.querySelector<HTMLElement>('#mp-m2-val')!;
    const m3Label = root.querySelector<HTMLElement>('#mp-m3-label')!;
    const m3Val = root.querySelector<HTMLElement>('#mp-m3-val')!;
    const rackNameEl = root.querySelector<HTMLSpanElement>('#mp-rack-name')!;
    const spinHintEl = root.querySelector<HTMLSpanElement>('#mp-spin-hint')!;
    const toastEl = root.querySelector<HTMLDivElement>('#mp-toast')!;
    const canvas = root.querySelector<HTMLCanvasElement>('#mp-canvas')!;
    const resetBtn = root.querySelector<HTMLButtonElement>('#mp-reset-btn')!;
    const certBtn = root.querySelector<HTMLButtonElement>('#mp-cert-btn')!;
    const failBanner = root.querySelector<HTMLDivElement>('#mp-fail-banner')!;
    const failRetryBtn = root.querySelector<HTMLButtonElement>('#mp-fail-retry')!;

    // Spin picker elements
    const spinTrigger = root.querySelector<HTMLButtonElement>('#mp-spin-trigger')!;
    const spinPopover = root.querySelector<HTMLDivElement>('#mp-spin-popover')!;
    const spinClose = root.querySelector<HTMLButtonElement>('#mp-spin-close')!;
    const spinPad = root.querySelector<HTMLDivElement>('#mp-spin-pad')!;
    const spinDot = root.querySelector<HTMLDivElement>('#mp-spin-dot')!;
    const spinTag = root.querySelector<HTMLSpanElement>('#mp-spin-tag')!;
    const spinReset = root.querySelector<HTMLButtonElement>('#mp-spin-reset')!;
    const miniDot = root.querySelector<HTMLSpanElement>('#mp-mini-dot')!;
    const miniLabel = root.querySelector<HTMLSpanElement>('#mp-mini-label')!;

    const gctx = canvas.getContext('2d')!;
    let width = 300;
    let height = 400;
    let scale = 1;
    let originX = 0;
    let originY = 0;

    // Spin state (tipX: -1 left .. +1 right; tipY: -1 top/follow .. +1 bottom/draw)
    let tipX = 0;
    let tipY = 0;
    let spinDragging = false;

    // Level & gameplay state
    let levelIdx = 0;
    let balls: Ball[] = [];
    let preShotSnapshot: Map<number, { x: number; y: number }> = new Map();
    let particles: Particle[] = [];
    let texts: FloatingText[] = [];
    let totalStrokes = 0;
    let rackStrokes = 0;
    let totalPocketed = 0;
    let totalFouls = 0;
    let shotPocketed = 0;
    let bestCombo = saved.bestCombo;
    let firstHitBallOrder: number | null = null;
    let shotRequiredOrder: number | null = null;
    let shotInProgress = false;
    let pendingAdvanceTimer = 0;
    let pendingScratch = false;
    let puzzleFailed = false;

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

    function currentLevel(): PoolLevel {
      return LEVELS[levelIdx];
    }

    function syncSpinUi(): void {
      const pctX = 50 + tipX * 36;
      const pctY = 50 + tipY * 36;
      spinDot.style.left = `${pctX}%`;
      spinDot.style.top = `${pctY}%`;
      miniDot.style.left = `${pctX}%`;
      miniDot.style.top = `${pctY}%`;
      const desc = describeSpin(tipX, tipY);
      spinTag.textContent = desc;
      miniLabel.textContent = desc;
    }

    function updateSpinFromPointer(clientX: number, clientY: number): void {
      const rect = spinPad.getBoundingClientRect();
      const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((clientY - rect.top) / rect.height) * 2 - 1;
      const len = Math.hypot(nx, ny);
      const maxR = 0.86;
      let cx = nx;
      let cy = ny;
      if (len > maxR) {
        cx = (nx / len) * maxR;
        cy = (ny / len) * maxR;
      }
      // Subtle snap to dead-center when very close
      if (Math.hypot(cx, cy) < 0.14) {
        cx = 0;
        cy = 0;
      }
      tipX = Math.max(-1, Math.min(1, cx / maxR));
      tipY = Math.max(-1, Math.min(1, cy / maxR));
      syncSpinUi();
    }

    spinTrigger.addEventListener('click', () => {
      sfx.click();
      spinPopover.classList.toggle('open');
    });
    spinClose.addEventListener('click', () => {
      sfx.click();
      spinPopover.classList.remove('open');
    });
    spinReset.addEventListener('click', () => {
      sfx.click();
      tipX = 0;
      tipY = 0;
      syncSpinUi();
    });
    spinPad.addEventListener('pointerdown', (e) => {
      spinDragging = true;
      try {
        spinPad.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      updateSpinFromPointer(e.clientX, e.clientY);
    });
    spinPad.addEventListener('pointermove', (e) => {
      if (!spinDragging) return;
      updateSpinFromPointer(e.clientX, e.clientY);
    });
    spinPad.addEventListener('pointerup', () => {
      spinDragging = false;
    });
    spinPad.addEventListener('pointercancel', () => {
      spinDragging = false;
    });

    function showToast(msg: string): void {
      toastEl.textContent = msg;
      toastEl.classList.add('visible');
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => toastEl.classList.remove('visible'), 2100);
    }

    function getCue(): Ball {
      return balls[0];
    }

    function remainingObjectBalls(): Ball[] {
      return balls.filter((b) => !b.isCue && !b.pocketed);
    }

    function getRequiredOrder(): number | null {
      const rem = remainingObjectBalls();
      if (rem.length === 0) return null;
      return Math.min(...rem.map((b) => b.order));
    }

    function renderTierControls(): void {
      const cur = currentLevel();
      tierPillsEl.innerHTML = '';
      TIERS.forEach((tier) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `mp-tier-btn ${cur.tier === tier.id ? 'active' : ''}`;
        btn.textContent = tier.label;
        btn.addEventListener('click', () => {
          sfx.click();
          const firstIdx = LEVELS.findIndex((l) => l.tier === tier.id);
          if (firstIdx >= 0) loadLevel(firstIdx, true);
        });
        tierPillsEl.appendChild(btn);
      });

      const tierLevels = LEVELS.map((l, idx) => ({ l, idx })).filter((x) => x.l.tier === cur.tier);
      lvlDotsEl.innerHTML = '';
      tierLevels.forEach(({ l, idx }, i) => {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = `mp-lvl-dot ${idx === levelIdx ? 'active' : ''} ${clearedSet.has(l.id) ? 'cleared' : ''}`;
        dot.textContent = String(i + 1);
        dot.title = l.name;
        dot.addEventListener('click', () => {
          sfx.click();
          loadLevel(idx, true);
        });
        lvlDotsEl.appendChild(dot);
      });
    }

    function syncHud(): void {
      const lv = currentLevel();
      const rem = remainingObjectBalls();
      progressPill.textContent = `已通关 ${clearedSet.size} / ${LEVELS.length}`;
      rackNameEl.textContent = lv.name;

      if (lv.recommendedSpin) {
        spinHintEl.style.display = 'inline-block';
        spinHintEl.textContent = lv.recommendedSpin;
      } else {
        spinHintEl.style.display = 'none';
      }

      if (lv.ordered) {
        const nextOrd = getRequiredOrder();
        m1Label.textContent = '下一目标';
        m1Val.textContent = nextOrd !== null ? `${nextOrd}号` : '清空';
        m1Val.className = 'accent';
      } else {
        m1Label.textContent = '本台剩余';
        m1Val.textContent = String(rem.length);
        m1Val.className = 'accent';
      }

      if (lv.shotLimit !== undefined) {
        const left = Math.max(0, lv.shotLimit - rackStrokes);
        m2Label.textContent = '剩余杆数';
        m2Val.textContent = `${left} 杆`;
        m2Val.className = left === 0 && rem.length > 0 ? 'warn' : '';
      } else {
        m2Label.textContent = '本台杆数';
        m2Val.textContent = String(rackStrokes);
        m2Val.className = '';
      }

      m3Label.textContent = lv.ordered ? '犯规次数' : '最高连进';
      m3Val.textContent = lv.ordered ? String(totalFouls) : String(bestCombo);
      m3Val.className = lv.ordered && totalFouls > 0 ? 'warn' : '';

      renderTierControls();
    }

    function loadLevel(index: number, showTip = true): void {
      window.clearTimeout(pendingAdvanceTimer);
      pendingAdvanceTimer = 0;
      levelIdx = index;
      rackStrokes = 0;
      shotInProgress = false;
      shotPocketed = 0;
      pendingScratch = false;
      puzzleFailed = false;
      failBanner.style.display = 'none';
      isAiming = false;
      firstHitBallOrder = null;
      shotRequiredOrder = null;

      const lv = currentLevel();
      const cuePos = lv.cueStart ?? { x: CUE_HOME_X, y: CUE_HOME_Y };
      balls = [
        {
          id: 0,
          order: 0,
          x: cuePos.x,
          y: cuePos.y,
          vx: 0,
          vy: 0,
          spinX: 0,
          spinY: 0,
          english: 0,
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
        ...lv.balls.map((sb, i) => ({
          id: i + 1,
          order: sb.order,
          x: sb.x,
          y: sb.y,
          vx: 0,
          vy: 0,
          spinX: 0,
          spinY: 0,
          english: 0,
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
      if (showTip) showToast(lv.tip);
    }

    function closeCert(): void {
      if (certBackdrop) {
        certBackdrop.remove();
        certBackdrop = null;
      }
    }

    function saveProgress(): void {
      safeSetJson<SavedProgress>(SAVE_KEY, {
        clearedIds: [...clearedSet],
        bestCombo,
      });
    }

    function showCertificate(): void {
      if (certBackdrop) return;
      sfx.stamp();
      saveProgress();

      const rank = getRank(clearedSet.size, totalFouls, bestCombo);
      const backdrop = document.createElement('div');
      backdrop.className = 'mp-cert-backdrop';
      backdrop.innerHTML = `
        <div class="mp-cert-card">
          <div class="mp-cert-stamp">${rank.stamp}</div>
          <span class="mp-cert-tag">迷你台球馆 v2 · 段位证书</span>
          <h2 class="mp-cert-title">${rank.title}</h2>
          <p class="mp-cert-comment">${rank.comment}</p>
          <div class="mp-cert-stats">
            <div class="mp-stat-box"><small>已通关关卡</small><strong>${clearedSet.size} / ${LEVELS.length}</strong></div>
            <div class="mp-stat-box"><small>一杆最高连进</small><strong>${bestCombo} 颗</strong></div>
            <div class="mp-stat-box"><small>累计落袋</small><strong>${totalPocketed} 颗</strong></div>
            <div class="mp-stat-box"><small>累计击球</small><strong>${totalStrokes} 杆</strong></div>
          </div>
          <div class="mp-cert-actions">
            <button type="button" class="mp-btn secondary" id="mp-cert-close">继续挑战</button>
            <button type="button" class="mp-btn primary" id="mp-cert-poster">保存段位海报</button>
          </div>
        </div>
      `;

      backdrop.querySelector('#mp-cert-close')!.addEventListener('click', () => {
        sfx.click();
        closeCert();
      });

      backdrop.querySelector('#mp-cert-poster')!.addEventListener('click', () => {
        sfx.click();
        const url = generatePosterDataUrl({
          kicker: '一杆解压局 v2 · 段位证书',
          title: '迷你台球馆通关成绩单',
          headline: rank.title,
          subtitle: `已征服 ${clearedSet.size} / ${LEVELS.length} 道台球挑战`,
          stampText: rank.stamp,
          stampColor: '#D94136',
          bgTop: '#EAF5F1',
          bgBottom: '#FFF8EE',
          accent: '#1B7A69',
          ink: '#2B211A',
          stats: [
            { label: '已通关关卡', value: `${clearedSet.size} / ${LEVELS.length}`, highlight: true },
            { label: '一杆最高连进', value: `${bestCombo} 颗` },
            { label: '累计落袋', value: `${totalPocketed} 颗` },
            { label: '累计击球', value: `${totalStrokes} 杆` },
          ],
          comment: rank.comment,
          footerCta: '评论区晒出你的通关数，看看谁能过右塞残局',
          customDraw: (pctx, x, y, w, h) => {
            const tw = w - 120;
            const th = h - 44;
            const tx = x + 60;
            const ty = y + 22;
            pctx.fillStyle = '#6A3D24';
            pctx.fillRect(tx - 10, ty - 10, tw + 20, th + 20);
            pctx.fillStyle = '#1B7A69';
            pctx.fillRect(tx, ty, tw, th);
            const demoColors = ['#FFFDF9', '#EE5A42', '#222428', '#3B78D8', '#E86A92'];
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
        ctx.openPosterPreview(url, `mini-pool-v2-${clearedSet.size}.png`, '台球段位证书海报');
      });

      certBackdrop = backdrop;
      root.appendChild(backdrop);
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
      scale = Math.min((width - 6) / outerW, (height - 6) / outerH);
      originX = (width - TABLE_W * scale) * 0.5;
      originY = (height - TABLE_H * scale) * 0.5;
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
      if (shotInProgress || pendingAdvanceTimer || certBackdrop || puzzleFailed) return;
      if (getCue().pocketed) return;
      spinPopover.classList.remove('open');
      isAiming = true;
      const rect = canvas.getBoundingClientRect();
      dragAnchor = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      dragCurrent = { ...dragAnchor };
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore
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
      if (pull < MIN_PULL_PX) return;

      // Save pre-shot snapshot in case an ordered-mode foul requires rolling back pocketed ball
      preShotSnapshot = new Map(balls.map((b) => [b.id, { x: b.x, y: b.y }]));
      firstHitBallOrder = null;
      shotRequiredOrder = currentLevel().ordered ? getRequiredOrder() : null;

      const cue = getCue();
      strikeCueBall(cue, dirX, dirY, power, tipX, tipY);

      totalStrokes += 1;
      rackStrokes += 1;
      shotPocketed = 0;
      shotInProgress = true;
      sfx.cueStrike(power);
      haptic(Math.round(8 + power * 14));
      spawnBurst(particles, cue.x, cue.y, '#FFFFFF', 5, { speed: 80, gravity: 0, size: 3.5 });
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
      loadLevel(levelIdx, false);
      showToast('已重新摆球，再试一杆～');
    });

    failRetryBtn.addEventListener('click', () => {
      sfx.click();
      loadLevel(levelIdx, false);
    });

    certBtn.addEventListener('click', () => {
      sfx.click();
      showCertificate();
    });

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

    function drawTable(): void {
      const outerX = -FRAME_THICKNESS;
      const outerY = -FRAME_THICKNESS;
      const outerW = TABLE_W + FRAME_THICKNESS * 2;
      const outerH = TABLE_H + FRAME_THICKNESS * 2;

      gctx.fillStyle = 'rgba(43, 33, 26, 0.22)';
      gctx.beginPath();
      roundRectPath(outerX, outerY + 6, outerW, outerH, 22);
      gctx.fill();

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

      gctx.fillStyle = '#DFB358';
      const cSz = 26;
      [
        [outerX, outerY],
        [outerX + outerW - cSz, outerY],
        [outerX, outerY + outerH - cSz],
        [outerX + outerW - cSz, outerY + outerH - cSz],
      ].forEach(([cx, cy]) => gctx.fillRect(cx + 2, cy + 2, cSz - 4, cSz - 4));

      gctx.fillStyle = '#114F43';
      gctx.beginPath();
      roundRectPath(-5, -5, TABLE_W + 10, TABLE_H + 10, 8);
      gctx.fill();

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

      gctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      gctx.lineWidth = 1.2;
      gctx.beginPath();
      gctx.moveTo(0, CUE_HOME_Y);
      gctx.lineTo(TABLE_W, CUE_HOME_Y);
      gctx.stroke();
      gctx.beginPath();
      gctx.arc(CUE_HOME_X, CUE_HOME_Y, 26, Math.PI, 0, false);
      gctx.stroke();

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

    function shadeHex(hex: string, amt: number): string {
      const num = parseInt(hex.slice(1), 16);
      const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + amt));
      const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + amt));
      const b = Math.max(0, Math.min(255, (num & 255) + amt));
      return `rgb(${r},${g},${b})`;
    }

    function drawBall(b: Ball, requiredOrder: number | null): void {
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

      // Highlight ring on next target ball in Ordered tier
      if (!b.isCue && !b.pocketed && requiredOrder !== null && b.order === requiredOrder) {
        const pulse = (Math.sin(elapsed * 5.2) + 1) * 0.5;
        gctx.strokeStyle = `rgba(255, 224, 102, ${0.55 + pulse * 0.45})`;
        gctx.lineWidth = 2.6;
        gctx.beginPath();
        gctx.arc(x, y, r + 3.5 + pulse * 2.5, 0, Math.PI * 2);
        gctx.stroke();
      }

      gctx.beginPath();
      gctx.arc(x + 2.2, y + 3.4, r * 0.96, 0, Math.PI * 2);
      gctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      gctx.fill();

      const bg = gctx.createRadialGradient(x - r * 0.34, y - r * 0.36, r * 0.08, x, y, r);
      bg.addColorStop(0, '#FFFFFF');
      bg.addColorStop(0.28, b.color);
      bg.addColorStop(1, b.isCue ? '#D8D1C7' : shadeHex(b.color, -38));
      gctx.beginPath();
      gctx.arc(x, y, r, 0, Math.PI * 2);
      gctx.fillStyle = bg;
      gctx.fill();

      if (!b.isCue) {
        gctx.beginPath();
        gctx.arc(x, y, r * 0.46, 0, Math.PI * 2);
        gctx.fillStyle = b.accent;
        gctx.fill();

        gctx.fillStyle = b.isGold ? '#7C4200' : b.label === '8' ? '#111111' : '#2B211A';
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
        } else if (b.label === '8') {
          gctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
          gctx.lineWidth = 1.2;
          gctx.beginPath();
          gctx.arc(x, y, r - 0.7, 0, Math.PI * 2);
          gctx.stroke();
        }
      } else if (!shotInProgress && !isAiming && !b.pocketed) {
        const pulse = (Math.sin(elapsed * 4.2) + 1) * 0.5;
        gctx.strokeStyle = `rgba(255, 255, 255, ${0.28 + pulse * 0.4})`;
        gctx.lineWidth = 1.8;
        gctx.beginPath();
        gctx.arc(x, y, r + 3 + pulse * 3, 0, Math.PI * 2);
        gctx.stroke();
      }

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

      const aim = computeAimPreview(cue, dirX, dirY, balls, tipX, tipY);

      gctx.save();
      // Balanced medium-short cue aim line
      const ghostDist = Math.hypot(aim.ghostX - cue.x, aim.ghostY - cue.y);
      const maxCueLine = 128;
      const drawLen = aim.hitType === 'none' ? maxCueLine : Math.min(ghostDist, maxCueLine);
      gctx.setLineDash([4, 5]);
      gctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      gctx.lineWidth = 2;
      gctx.beginPath();
      gctx.moveTo(cue.x, cue.y);
      gctx.lineTo(cue.x + dirX * drawLen, cue.y + dirY * drawLen);
      gctx.stroke();
      gctx.setLineDash([]);

      if (aim.hitType !== 'none' && ghostDist <= 210) {
        gctx.strokeStyle = 'rgba(255, 255, 255, 0.68)';
        gctx.lineWidth = 1.4;
        gctx.beginPath();
        gctx.arc(aim.ghostX, aim.ghostY, BALL_R, 0, Math.PI * 2);
        gctx.stroke();
      }

      if (aim.hitType === 'ball' && ghostDist <= 210 && aim.targetDirX !== undefined && aim.targetDirY !== undefined && aim.hitBall) {
        gctx.strokeStyle = '#FFD166';
        gctx.lineWidth = 2.4;
        gctx.beginPath();
        gctx.moveTo(aim.hitBall.x, aim.hitBall.y);
        gctx.lineTo(aim.hitBall.x + aim.targetDirX * 42, aim.hitBall.y + aim.targetDirY * 42);
        gctx.stroke();

        // Short follow/stun/draw indicator stub
        if (aim.cuePostDirX !== undefined && aim.cuePostDirY !== undefined && (Math.abs(aim.cuePostDirX) > 0.05 || Math.abs(aim.cuePostDirY) > 0.05)) {
          gctx.strokeStyle = tipY < -0.25 ? '#7AE582' : tipY > 0.25 ? '#FF9F89' : 'rgba(173, 240, 232, 0.72)';
          gctx.lineWidth = 1.8;
          gctx.setLineDash([3, 3]);
          gctx.beginPath();
          gctx.moveTo(aim.ghostX, aim.ghostY);
          gctx.lineTo(aim.ghostX + aim.cuePostDirX * 34, aim.ghostY + aim.cuePostDirY * 34);
          gctx.stroke();
          gctx.setLineDash([]);
        }
      } else if (aim.hitType === 'rail' && aim.targetDirX !== undefined && aim.targetDirY !== undefined && Math.abs(tipX) > 0.25) {
        // Short rail bounce direction hint only when English is applied
        gctx.strokeStyle = 'rgba(122, 229, 130, 0.85)';
        gctx.lineWidth = 2;
        gctx.beginPath();
        gctx.moveTo(aim.ghostX, aim.ghostY);
        gctx.lineTo(aim.ghostX + aim.targetDirX * 48, aim.ghostY + aim.targetDirY * 48);
        gctx.stroke();
      }

      // Power ring + % indicator
      const pColor = power < 0.42 ? '#7AE582' : power < 0.76 ? '#FFD166' : '#EE5A42';
      gctx.strokeStyle = pColor;
      gctx.lineWidth = 3.4;
      gctx.beginPath();
      gctx.arc(cue.x, cue.y, BALL_R + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.08, power));
      gctx.stroke();

      gctx.fillStyle = '#FFFDF9';
      gctx.font = '900 10px "PingFang SC", "Microsoft YaHei", sans-serif';
      gctx.textAlign = 'center';
      gctx.textBaseline = 'middle';
      const labelY = Math.max(20, cue.y - BALL_R - 16);
      gctx.fillStyle = 'rgba(43, 33, 26, 0.78)';
      gctx.fillRect(cue.x - 26, labelY - 8, 52, 16);
      gctx.fillStyle = pColor;
      gctx.fillText(`${Math.round(power * 100)}%`, cue.x, labelY + 0.5);

      // Wooden pool cue pulling back
      const offset = BALL_R + 7 + power * 42;
      const cueLen = 114;
      const startX = cue.x - dirX * offset;
      const startY = cue.y - dirY * offset;
      const endX = startX - dirX * cueLen;
      const endY = startY - dirY * cueLen;

      gctx.strokeStyle = 'rgba(0,0,0,0.28)';
      gctx.lineWidth = 6.5;
      gctx.lineCap = 'round';
      gctx.beginPath();
      gctx.moveTo(startX + 2, startY + 4);
      gctx.lineTo(endX + 2, endY + 4);
      gctx.stroke();

      gctx.strokeStyle = '#E8C592';
      gctx.lineWidth = 5;
      gctx.beginPath();
      gctx.moveTo(startX, startY);
      gctx.lineTo(endX, endY);
      gctx.stroke();

      gctx.strokeStyle = '#4A2B18';
      gctx.lineWidth = 6.2;
      gctx.beginPath();
      gctx.moveTo(startX - dirX * 50, startY - dirY * 50);
      gctx.lineTo(endX, endY);
      gctx.stroke();

      gctx.strokeStyle = '#3B78D8';
      gctx.lineWidth = 4.6;
      gctx.beginPath();
      gctx.moveTo(startX, startY);
      gctx.lineTo(startX - dirX * 4, startY - dirY * 4);
      gctx.stroke();

      gctx.restore();
    }

    function frame(now: number): void {
      const dt = Math.min(0.035, Math.max(0.001, (now - lastFrame) / 1000));
      lastFrame = now;
      elapsed += dt;

      if (shotInProgress) {
        const events = stepPhysics(balls, dt);

        if (events.ballHits.length > 0) {
          // Record first object ball contacted by the cue ball for Ordered mode
          if (firstHitBallOrder === null) {
            const cueHit = events.ballHits.find((h) => h.aId === 0 || h.bId === 0);
            if (cueHit) {
              const otherId = cueHit.aId === 0 ? cueHit.bId : cueHit.aId;
              const otherBall = balls.find((b) => b.id === otherId);
              if (otherBall) firstHitBallOrder = otherBall.order;
            }
          }
          if (now - lastClackAt > 40) {
            const strongest = events.ballHits.reduce((a, b) => (b.intensity > a.intensity ? b : a));
            sfx.clack(strongest.intensity);
            lastClackAt = now;
            if (strongest.intensity > 0.55) {
              shakeTime = 0.06;
              shakeAmp = strongest.intensity * 3;
            }
            spawnBurst(particles, strongest.x, strongest.y, '#FFFFFF', 3, {
              speed: 75,
              gravity: 0,
              size: 2.5,
            });
          }
        }

        if (events.railHits.length > 0 && now - lastCushionAt > 65) {
          const strongest = events.railHits.reduce((a, b) => (b.intensity > a.intensity ? b : a));
          sfx.cushion(strongest.intensity);
          lastCushionAt = now;
          if (strongest.englishUsed) {
            texts.push({
              x: Math.max(40, Math.min(TABLE_W - 40, strongest.x)),
              y: Math.max(24, Math.min(TABLE_H - 24, strongest.y)),
              vy: -32,
              text: '加塞偏转!',
              color: '#7AE582',
              size: 12,
              life: 0,
              maxLife: 0.65,
            });
          }
        }

        for (const pBall of events.pocketed) {
          const lv = currentLevel();
          // Ordered mode foul check if hit wrong ball first
          const wrongOrder =
            Boolean(lv.ordered) &&
            shotRequiredOrder !== null &&
            firstHitBallOrder !== null &&
            firstHitBallOrder !== shotRequiredOrder;

          if (wrongOrder) {
            // Return ball gently to pre-shot spot
            const prev = preShotSnapshot.get(pBall.id);
            pBall.pocketed = false;
            pBall.sinkAnim = 0;
            pBall.x = prev?.x ?? TABLE_W / 2;
            pBall.y = prev?.y ?? TABLE_H / 2;
            pBall.vx = 0;
            pBall.vy = 0;
            sfx.nope();
            showToast(`犯规！需先撞 ${shotRequiredOrder} 号球`);
            continue;
          }

          shotPocketed += 1;
          totalPocketed += 1;
          if (shotPocketed > bestCombo) {
            bestCombo = shotPocketed;
            saveProgress();
          }
          sfx.pocket(shotPocketed);
          haptic(18);
          spawnBurst(particles, pBall.sinkX, pBall.sinkY, pBall.isGold ? '#FFD166' : pBall.color, 12, {
            speed: 145,
            gravity: 120,
            shape: pBall.isGold ? 'star' : 'circle',
            size: 5,
            includeRing: true,
          });
          const potLabel =
            shotPocketed >= 2
              ? `一杆 ${shotPocketed} 连进!`
              : pBall.label === '8'
                ? '黑八入袋!'
                : pBall.isGold
                  ? '金球入袋!'
                  : '进洞!';
          const potColor = pBall.label === '8' ? '#222428' : pBall.isGold || shotPocketed >= 2 ? '#D97706' : '#1B7A69';
          texts.push({
            x: Math.max(46, Math.min(TABLE_W - 46, pBall.sinkX)),
            y: Math.max(30, pBall.sinkY - 10),
            vy: -42,
            text: potLabel,
            color: potColor,
            size: shotPocketed >= 2 ? 17 : 14,
            life: 0,
            maxLife: 0.9,
          });
          syncHud();
        }

        if (events.cueScratched) {
          pendingScratch = true;
          sfx.nope();
          showToast('母球洗袋，自动归位继续～');
        }

        if (!areBallsMoving(balls)) {
          shotInProgress = false;
          const lv = currentLevel();

          if (lv.ordered && shotRequiredOrder !== null && firstHitBallOrder !== shotRequiredOrder) {
            totalFouls += 1;
            if (firstHitBallOrder === null) showToast(`没撞到 ${shotRequiredOrder} 号球哦`);
            else showToast(`犯规！本杆需先撞 ${shotRequiredOrder} 号球`);
          }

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
            cue.spinX = 0;
            cue.spinY = 0;
            cue.english = 0;
          }

          const remCount = remainingObjectBalls().length;
          if (remCount === 0 && !pendingAdvanceTimer) {
            clearedSet.add(lv.id);
            saveProgress();
            sfx.finish();
            texts.push({
              x: TABLE_W / 2,
              y: TABLE_H / 2 - 18,
              vy: -24,
              text: `通关！${rackStrokes} 杆`,
              color: '#FFD166',
              size: 24,
              life: 0,
              maxLife: 1.0,
            });
            if (levelIdx < LEVELS.length - 1) {
              pendingAdvanceTimer = window.setTimeout(() => {
                loadLevel(levelIdx + 1, true);
              }, 900);
            } else {
              pendingAdvanceTimer = window.setTimeout(() => {
                pendingAdvanceTimer = 0;
                showCertificate();
              }, 900);
            }
          } else if (lv.shotLimit !== undefined && rackStrokes >= lv.shotLimit && remCount > 0) {
            puzzleFailed = true;
            failBanner.style.display = 'flex';
            sfx.nope();
          }

          syncHud();
        }
      }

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
      const reqOrd = currentLevel().ordered ? getRequiredOrder() : null;
      for (const b of balls) drawBall(b, reqOrd);
      updateAndDrawParticles(gctx, particles, dt);
      updateAndDrawTexts(gctx, texts, dt);
      gctx.restore();

      rafId = requestAnimationFrame(frame);
    }

    syncSpinUi();
    resize();
    loadLevel(0, true);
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
