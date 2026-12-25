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

type ThemeId = 'work' | 'mood' | 'pure';
type ModeId = 'blitz' | 'zen';

interface BubbleTheme {
  id: ThemeId;
  short: string;
  label: string;
  bg: string;
  accent: string;
  domeTop: string;
  domeBottom: string;
  domeStroke: string;
  popFill: string;
  labels: string[];
  goldLabels: string[];
}

const THEMES: Record<ThemeId, BubbleTheme> = {
  work: {
    id: 'work',
    short: '打工人',
    label: '打工人怨气膜',
    bg: '#FFF2E6',
    accent: '#EE5A42',
    domeTop: '#FFFDF8',
    domeBottom: '#FFD9C8',
    domeStroke: '#B55742',
    popFill: '#F4DFD3',
    labels: [
      '早八', '已读', '改稿', '开会', '周一', 'KPI',
      '加班', '催单', '背锅', '待办', '补录', '拉群',
      '堵车', '打卡', '闹钟', '画饼', '复盘', '对齐',
      '抓手', '闭环', '加急', '微调', '返工', '排队',
      '消息', '红点', 'PPT', '周报', '日报', '请假',
    ],
    goldLabels: ['暴富', '准点', '加薪', '免会', '放假'],
  },
  mood: {
    id: 'mood',
    short: '清情绪',
    label: '情绪清零膜',
    bg: '#ECF7F2',
    accent: '#2D9B7E',
    domeTop: '#FCFFFD',
    domeBottom: '#BFEADB',
    domeStroke: '#2E7260',
    popFill: '#D4EAE2',
    labels: [
      '内耗', '焦虑', '熬夜', '拖延', '纠结', '失眠',
      '叹气', '嘴硬', '社恐', 'emo', '憋屈', '急躁',
      '后悔', '对比', '硬撑', '迷茫', '疲惫', '烦躁',
      '想多', '委屈', '紧绷', '心累', '走神', '放空',
      '瞎想', '怕错', '拧巴', '压抑', '失落', '低落',
    ],
    goldLabels: ['顺遂', '睡饱', '好运', '开心', '满分'],
  },
  pure: {
    id: 'pure',
    short: '极简白',
    label: '纯白拟真气泡膜',
    bg: '#F3F6FA',
    accent: '#3B78D8',
    domeTop: '#FFFFFF',
    domeBottom: '#D6E4F7',
    domeStroke: '#5E7EA8',
    popFill: '#DFE7F2',
    labels: [''],
    goldLabels: ['★'],
  },
};

interface Bubble {
  index: number;
  cx: number;
  cy: number;
  r: number;
  label: string;
  gold: boolean;
  popped: boolean;
  popAnim: number; // 0 -> 1 animation after pop
  wobble: number; // subtle spring bounce
  seed: number;
}

interface SavedStats {
  totalPopped: number;
  bestBlitz: number;
}

interface Diagnosis {
  title: string;
  subtitle: string;
  stamp: string;
  comment: string;
  styleTag: string;
}

const SAVE_KEY = 'station_bubble_detox_v1';
const COLS = 5;
const ROWS = 6;
const BLITZ_SECONDS = 30;

function pickDiagnosis(stats: {
  popped: number;
  goldPopped: number;
  dragCount: number;
  tapCount: number;
  maxCombo: number;
  peakCps: number;
  mode: ModeId;
}): Diagnosis {
  const dragRatio = stats.popped > 0 ? stats.dragCount / stats.popped : 0;

  if (stats.goldPopped >= 4) {
    return {
      title: '天选锦鲤捕手',
      subtitle: '眼神极准，专门对着好运泡下手',
      stamp: '欧气爆棚',
      comment: '别人捏怨气，你专捡黄金彩蛋，建议立刻去买杯奶茶庆祝。',
      styleTag: '寻宝猎手型',
    };
  }
  if (dragRatio >= 0.58 && stats.popped >= 18) {
    return {
      title: '狂暴推土机',
      subtitle: '一指横扫整排，怨气连根拔起',
      stamp: '彻底爽透',
      comment: '绝不和烦恼讲道理，能一滑清场绝不多点一下！',
      styleTag: '连滑清场型',
    };
  }
  if (stats.peakCps >= 6.5 || stats.maxCombo >= 20) {
    return {
      title: '无影手速之王',
      subtitle: '手指残影拉满，压力根本追不上你',
      stamp: '超标解压',
      comment: '这手速抢演唱会门票都稳了，评论区敢不敢报个战绩？',
      styleTag: '极速爆发型',
    };
  }
  if (dragRatio <= 0.2 && stats.popped >= 12) {
    return {
      title: '精准点杀狙击手',
      subtitle: '一颗一颗处决，仪式感拉满',
      stamp: '已清零',
      comment: '有条不紊把坏情绪逐个击破，是个狠人也是个体面人。',
      styleTag: '优雅点杀型',
    };
  }
  return {
    title: '情绪稳定禅师',
    subtitle: '慢悠悠捏完，内心波澜不惊',
    stamp: '心态稳健',
    comment: '不急不躁，听着咔咔声放空三秒，世界又顺眼了一点。',
    styleTag: '佛系疗愈型',
  };
}

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const bubbleDetoxApp: StationApp = {
  meta: {
    id: 'bubble',
    title: '怨气气泡膜',
    subtitle: '解压诊疗所',
    accent: '#EE5A42',
    tag: '气泡膜',
  },

  mount(ctx: StationContext) {
    let themeId: ThemeId = 'work';
    let mode: ModeId = 'blitz';
    const saved = safeGetJson<SavedStats>(SAVE_KEY, { totalPopped: 0, bestBlitz: 0 });

    const root = document.createElement('div');
    root.className = 'bd-root';
    root.style.setProperty('--bd-accent', THEMES[themeId].accent);
    ctx.setStageTheme(THEMES[themeId].bg);

    root.innerHTML = `
      <div class="bd-header">
        <div class="bd-title-group">
          <span class="bd-kicker">解压诊疗所 · 9:16 试玩版</span>
          <h1 class="bd-title">怨气气泡膜</h1>
        </div>
        <div class="bd-total-badge" id="bd-saved-badge">累计 ${saved.totalPopped} 颗</div>
      </div>
      <div class="bd-controls-row">
        <div class="bd-pill-group" id="bd-theme-pills"></div>
        <div class="bd-pill-group" id="bd-mode-pills">
          <button type="button" class="bd-pill mode-active" data-mode="blitz">30秒狂捏</button>
          <button type="button" class="bd-pill" data-mode="zen">无限禅</button>
        </div>
      </div>
      <div class="bd-metrics">
        <div class="bd-metric">
          <span class="bd-metric-label">本轮已捏</span>
          <span class="bd-metric-val" id="bd-popped">0</span>
        </div>
        <div class="bd-metric">
          <span class="bd-metric-label">连击</span>
          <span class="bd-metric-val hot" id="bd-combo">x0</span>
        </div>
        <div class="bd-metric">
          <span class="bd-metric-label" id="bd-right-label">剩余秒数</span>
          <span class="bd-metric-val" id="bd-right-val">${BLITZ_SECONDS}s</span>
        </div>
      </div>
      <div class="bd-board-wrap">
        <div class="bd-sheet-frame">
          <canvas class="bd-canvas" id="bd-canvas"></canvas>
          <div class="bd-hint-bar" id="bd-hint">轻点单爆 · 按住拖动一排连爆</div>
        </div>
      </div>
      <div class="bd-footer-actions">
        <button type="button" class="bd-btn secondary" id="bd-reset-btn">换张新膜</button>
        <button type="button" class="bd-btn primary" id="bd-report-btn">出诊断书</button>
      </div>
    `;

    ctx.container.appendChild(root);

    const themePills = root.querySelector<HTMLDivElement>('#bd-theme-pills')!;
    const modePills = root.querySelector<HTMLDivElement>('#bd-mode-pills')!;
    const savedBadge = root.querySelector<HTMLDivElement>('#bd-saved-badge')!;
    const poppedEl = root.querySelector<HTMLSpanElement>('#bd-popped')!;
    const comboEl = root.querySelector<HTMLSpanElement>('#bd-combo')!;
    const rightLabelEl = root.querySelector<HTMLSpanElement>('#bd-right-label')!;
    const rightValEl = root.querySelector<HTMLSpanElement>('#bd-right-val')!;
    const hintEl = root.querySelector<HTMLDivElement>('#bd-hint')!;
    const canvas = root.querySelector<HTMLCanvasElement>('#bd-canvas')!;
    const resetBtn = root.querySelector<HTMLButtonElement>('#bd-reset-btn')!;
    const reportBtn = root.querySelector<HTMLButtonElement>('#bd-report-btn')!;

    // Build theme buttons
    Object.values(THEMES).forEach((t) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `bd-pill ${t.id === themeId ? 'active' : ''}`;
      btn.dataset.theme = t.id;
      btn.textContent = t.short;
      btn.addEventListener('click', () => {
        if (themeId === t.id) return;
        sfx.click();
        themeId = t.id;
        root.style.setProperty('--bd-accent', THEMES[themeId].accent);
        ctx.setStageTheme(THEMES[themeId].bg);
        themePills.querySelectorAll('.bd-pill').forEach((el) => {
          el.classList.toggle('active', (el as HTMLElement).dataset.theme === themeId);
        });
        resetRound(true);
      });
      themePills.appendChild(btn);
    });

    modePills.querySelectorAll<HTMLButtonElement>('.bd-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.mode as ModeId;
        if (mode === nextMode) return;
        sfx.click();
        mode = nextMode;
        modePills.querySelectorAll('.bd-pill').forEach((el) => {
          el.classList.toggle('mode-active', (el as HTMLElement).dataset.mode === mode);
        });
        resetRound(true);
      });
    });

    const gctx = canvas.getContext('2d')!;
    let width = 300;
    let height = 380;
    let bubbles: Bubble[] = [];
    let particles: Particle[] = [];
    let texts: FloatingText[] = [];

    // Round state
    let popped = 0;
    let sheetPopped = 0;
    let goldPopped = 0;
    let dragCount = 0;
    let tapCount = 0;
    let combo = 0;
    let maxCombo = 0;
    let lastPopTime = 0;
    let recentPopTimes: number[] = [];
    let peakCps = 0;
    let timeLeft = BLITZ_SECONDS;
    let timerRunning = false;
    let roundFinished = false;
    let shakeTime = 0;
    let shakeAmp = 0;
    let isPointerDown = false;
    let hasMovedSinceDown = false;
    let lastHitIndex = -1;
    let resultBackdrop: HTMLDivElement | null = null;
    let rafId = 0;
    let lastFrame = performance.now();
    let elapsed = 0;

    function layoutBubbles(): void {
      const padX = 16;
      const padY = 20;
      const availW = Math.max(120, width - padX * 2);
      const availH = Math.max(160, height - padY * 2);
      const cellW = availW / COLS;
      const cellH = availH / ROWS;
      const r = Math.max(16, Math.min(cellW, cellH) * 0.43);

      for (const b of bubbles) {
        const col = b.index % COLS;
        const row = Math.floor(b.index / COLS);
        const stagger = row % 2 === 1 ? cellW * 0.08 : -cellW * 0.08;
        b.cx = padX + cellW * (col + 0.5) + stagger;
        b.cy = padY + cellH * (row + 0.5);
        b.r = r;
      }
    }

    function generateSheet(): void {
      const theme = THEMES[themeId];
      const pool = theme.id === 'pure' ? Array(COLS * ROWS).fill('') : shuffle(theme.labels);
      const goldCount = theme.id === 'pure' ? 2 : 3;
      const goldSet = new Set<number>();
      while (goldSet.size < goldCount) {
        goldSet.add(Math.floor(Math.random() * COLS * ROWS));
      }

      sheetPopped = 0;
      bubbles = Array.from({ length: COLS * ROWS }, (_, idx) => {
        const isGold = goldSet.has(idx);
        const label = isGold
          ? theme.goldLabels[Math.floor(Math.random() * theme.goldLabels.length)]
          : pool[idx % pool.length];
        return {
          index: idx,
          cx: 0,
          cy: 0,
          r: 22,
          label,
          gold: isGold,
          popped: false,
          popAnim: 0,
          wobble: 1,
          seed: Math.random() * 100,
        };
      });
      layoutBubbles();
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
      layoutBubbles();
    }

    function syncMetrics(): void {
      poppedEl.textContent = String(popped);
      comboEl.textContent = `x${combo}`;
      savedBadge.textContent = `累计 ${saved.totalPopped} 颗`;
      if (mode === 'blitz') {
        rightLabelEl.textContent = '剩余秒数';
        rightValEl.textContent = `${Math.ceil(Math.max(0, timeLeft))}s`;
        rightValEl.classList.toggle('hot', timerRunning && timeLeft <= 7);
      } else {
        rightLabelEl.textContent = '本张剩余';
        rightValEl.textContent = `${COLS * ROWS - sheetPopped}`;
        rightValEl.classList.remove('hot');
      }
    }

    function closeResult(): void {
      if (resultBackdrop) {
        resultBackdrop.remove();
        resultBackdrop = null;
      }
    }

    function resetRound(fullReset: boolean): void {
      closeResult();
      roundFinished = false;
      isPointerDown = false;
      lastHitIndex = -1;
      if (fullReset) {
        popped = 0;
        goldPopped = 0;
        dragCount = 0;
        tapCount = 0;
        combo = 0;
        maxCombo = 0;
        peakCps = 0;
        recentPopTimes = [];
        timeLeft = BLITZ_SECONDS;
        timerRunning = false;
        hintEl.classList.remove('hidden');
      }
      generateSheet();
      syncMetrics();
    }

    function showResult(): void {
      if (resultBackdrop) return;
      roundFinished = true;
      timerRunning = false;
      sfx.stamp();
      if (mode === 'blitz' && popped > saved.bestBlitz) {
        saved.bestBlitz = popped;
        safeSetJson(SAVE_KEY, saved);
      }

      const diag = pickDiagnosis({
        popped,
        goldPopped,
        dragCount,
        tapCount,
        maxCombo,
        peakCps,
        mode,
      });

      const theme = THEMES[themeId];
      const backdrop = document.createElement('div');
      backdrop.className = 'bd-result-backdrop';
      backdrop.style.setProperty('--bd-accent', theme.accent);

      const modeText = mode === 'blitz' ? '30 秒狂捏诊断' : '无限禅模式诊断';
      backdrop.innerHTML = `
        <div class="bd-result-card">
          <div class="bd-stamp">${diag.stamp}</div>
          <span class="bd-result-tag">${theme.label} · ${modeText}</span>
          <h2 class="bd-result-title">${diag.title}</h2>
          <p class="bd-result-sub">${diag.comment}</p>
          <div class="bd-result-grid">
            <div class="bd-result-cell"><small>本轮捏爆</small><strong>${popped} 颗</strong></div>
            <div class="bd-result-cell"><small>最高手速</small><strong>${peakCps.toFixed(1)} 颗/秒</strong></div>
            <div class="bd-result-cell"><small>黄金彩蛋</small><strong>${goldPopped} 颗</strong></div>
            <div class="bd-result-cell"><small>最高连击</small><strong>x${maxCombo}</strong></div>
          </div>
          <div class="bd-result-actions">
            <button type="button" class="bd-btn secondary" id="bd-res-retry">再来一张</button>
            <button type="button" class="bd-btn primary" id="bd-res-poster">保存诊断海报</button>
          </div>
        </div>
      `;

      backdrop.querySelector('#bd-res-retry')!.addEventListener('click', () => {
        sfx.click();
        resetRound(true);
      });

      backdrop.querySelector('#bd-res-poster')!.addEventListener('click', () => {
        sfx.click();
        const url = generatePosterDataUrl({
          kicker: `${theme.label} · 诊断书`,
          title: '今天不想当大人 · 解压诊疗所',
          headline: diag.title,
          subtitle: diag.subtitle,
          stampText: diag.stamp,
          stampColor: '#D94136',
          bgTop: theme.bg,
          bgBottom: '#FFFFFF',
          accent: theme.accent,
          badgeIcon: 'bubble',
          stats: [
            { label: '本轮捏爆', value: `${popped} 颗`, highlight: true },
            { label: '最高手速', value: `${peakCps.toFixed(1)}/秒` },
            { label: '黄金幸运泡', value: `${goldPopped} 颗` },
            { label: '解压人格', value: diag.styleTag },
          ],
          comment: diag.comment,
          footerCta: '评论区报出你的捏爆颗数，看看谁最需要解压',
        });
        ctx.openPosterPreview(url, `bubble-detox-${popped}.png`, '精神状态诊断书');
      });

      resultBackdrop = backdrop;
      root.appendChild(backdrop);
    }

    function popBubble(b: Bubble, isDrag: boolean): void {
      if (b.popped || roundFinished) return;
      hintEl.classList.add('hidden');
      if (mode === 'blitz' && !timerRunning) {
        timerRunning = true;
      }

      const now = performance.now();
      if (now - lastPopTime < 950) {
        combo += 1;
      } else {
        combo = 1;
      }
      lastPopTime = now;
      maxCombo = Math.max(maxCombo, combo);

      recentPopTimes.push(now);
      recentPopTimes = recentPopTimes.filter((t) => now - t <= 1000);
      peakCps = Math.max(peakCps, recentPopTimes.length);

      b.popped = true;
      b.popAnim = 0.01;
      popped += 1;
      sheetPopped += 1;
      saved.totalPopped += 1;
      if (popped % 5 === 0 || sheetPopped === COLS * ROWS) {
        safeSetJson(SAVE_KEY, saved);
      }

      if (isDrag) dragCount += 1;
      else tapCount += 1;

      const theme = THEMES[themeId];
      if (b.gold) {
        goldPopped += 1;
        sfx.gold();
        haptic(20);
        shakeTime = 0.12;
        shakeAmp = 4.2;
        spawnBurst(particles, b.cx, b.cy, '#FFB703', 14, {
          speed: 230,
          shape: 'star',
          size: 7.5,
          includeRing: true,
        });
        texts.push({
          x: b.cx,
          y: b.cy - 12,
          vy: -88,
          text: `${b.label} +1!`,
          color: '#D97706',
          size: 18,
          life: 0,
          maxLife: 0.78,
        });
      } else {
        sfx.pop(combo);
        haptic(10);
        shakeTime = 0.06;
        shakeAmp = Math.min(3.5, 1.5 + combo * 0.08);
        spawnBurst(particles, b.cx, b.cy, theme.accent, 8, {
          speed: 175,
          shape: 'shard',
          size: 5.8,
          includeRing: true,
        });
        const isMilestone = combo >= 10 && combo % 5 === 0;
        const canSpawnLabel = isMilestone || !isDrag || texts.length < 2;
        if (canSpawnLabel) {
          const labelText = isMilestone
            ? `连击 x${combo}!`
            : b.label
              ? `再见${b.label}`
              : 'POP!';
          texts.push({
            x: b.cx,
            y: b.cy - 10 - (texts.length % 2) * 18,
            vy: -76,
            text: labelText,
            color: isMilestone ? theme.accent : '#2C231D',
            size: isMilestone ? 17 : 13,
            life: 0,
            maxLife: 0.62,
          });
        }
      }

      // Auto-refill sheet when cleared!
      if (sheetPopped >= COLS * ROWS) {
        safeSetJson(SAVE_KEY, saved);
        if (mode === 'blitz') {
          sfx.finish();
          texts.push({
            x: width / 2,
            y: height / 2,
            vy: -40,
            text: '整张清零！换新膜！',
            color: theme.accent,
            size: 22,
            life: 0,
            maxLife: 0.85,
          });
          window.setTimeout(() => {
            if (!roundFinished && mode === 'blitz') {
              generateSheet();
              syncMetrics();
            }
          }, 260);
        } else {
          sfx.finish();
          window.setTimeout(() => {
            if (!roundFinished) showResult();
          }, 340);
        }
      }

      syncMetrics();
    }

    function hitTest(clientX: number, clientY: number): Bubble | null {
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      for (const b of bubbles) {
        if (b.popped) continue;
        const dx = x - b.cx;
        const dy = y - b.cy;
        if (dx * dx + dy * dy <= (b.r * 1.12) * (b.r * 1.12)) {
          return b;
        }
      }
      return null;
    }

    const onPointerDown = (e: PointerEvent) => {
      if (roundFinished) return;
      isPointerDown = true;
      hasMovedSinceDown = false;
      lastHitIndex = -1;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore pointer capture failures
      }
      const hit = hitTest(e.clientX, e.clientY);
      if (hit) {
        lastHitIndex = hit.index;
        popBubble(hit, false);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isPointerDown || roundFinished) return;
      hasMovedSinceDown = true;
      const hit = hitTest(e.clientX, e.clientY);
      if (hit && hit.index !== lastHitIndex) {
        lastHitIndex = hit.index;
        popBubble(hit, hasMovedSinceDown);
      }
    };

    const onPointerUp = () => {
      isPointerDown = false;
      lastHitIndex = -1;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);

    resetBtn.addEventListener('click', () => {
      sfx.click();
      resetRound(true);
    });

    reportBtn.addEventListener('click', () => {
      sfx.click();
      safeSetJson(SAVE_KEY, saved);
      showResult();
    });

    function drawBubble(b: Bubble, theme: BubbleTheme): void {
      const { cx, cy, r } = b;
      gctx.save();
      gctx.translate(cx, cy);

      if (b.popped) {
        const settle = Math.min(1, b.popAnim);
        // Deflated wrinkled crater
        const rx = r * (0.94 + Math.sin(settle * Math.PI) * 0.08);
        const ry = r * (0.91 - Math.sin(settle * Math.PI) * 0.04);

        gctx.beginPath();
        gctx.ellipse(0, 1, rx, ry, 0, 0, Math.PI * 2);
        gctx.fillStyle = b.gold ? '#F9EBC3' : theme.popFill;
        gctx.fill();
        gctx.strokeStyle = 'rgba(44, 35, 29, 0.14)';
        gctx.lineWidth = 1.6;
        gctx.stroke();

        // Wrinkle crease lines
        gctx.strokeStyle = 'rgba(44, 35, 29, 0.18)';
        gctx.lineWidth = 1.3;
        gctx.lineCap = 'round';
        gctx.beginPath();
        gctx.moveTo(-r * 0.45, -r * 0.25);
        gctx.quadraticCurveTo(0, r * 0.05, r * 0.42, -r * 0.16);
        gctx.moveTo(-r * 0.34, r * 0.26);
        gctx.quadraticCurveTo(0, r * 0.08, r * 0.36, r * 0.3);
        gctx.stroke();

        if (b.label) {
          gctx.fillStyle = 'rgba(44, 35, 29, 0.22)';
          gctx.font = `700 ${Math.max(10, Math.round(r * 0.42))}px "PingFang SC", "Microsoft YaHei", sans-serif`;
          gctx.textAlign = 'center';
          gctx.textBaseline = 'middle';
          gctx.fillText(b.label, 0, 0);
        }
        gctx.restore();
        return;
      }

      // Subtle breathing wobble
      const idle = 1 + Math.sin(elapsed * 2.6 + b.seed) * 0.022;
      gctx.scale(idle, 1 / idle);

      // Soft drop shadow
      gctx.beginPath();
      gctx.arc(0, 4.5, r * 0.96, 0, Math.PI * 2);
      gctx.fillStyle = b.gold ? 'rgba(217, 119, 6, 0.28)' : 'rgba(44, 35, 29, 0.14)';
      gctx.fill();

      // Main plastic dome gradient
      const grad = gctx.createRadialGradient(-r * 0.32, -r * 0.34, r * 0.1, 0, 0, r);
      if (b.gold) {
        grad.addColorStop(0, '#FFFDF0');
        grad.addColorStop(0.55, '#FFE074');
        grad.addColorStop(1, '#F5A623');
      } else {
        grad.addColorStop(0, theme.domeTop);
        grad.addColorStop(0.68, theme.domeBottom);
        grad.addColorStop(1, `${theme.domeStroke}44`);
      }

      gctx.beginPath();
      gctx.arc(0, 0, r, 0, Math.PI * 2);
      gctx.fillStyle = grad;
      gctx.fill();

      // Outer rim
      gctx.strokeStyle = b.gold ? '#B4690E' : `${theme.domeStroke}88`;
      gctx.lineWidth = b.gold ? 2.4 : 1.9;
      gctx.stroke();

      // Top-left glossy crescent highlight
      gctx.beginPath();
      gctx.ellipse(-r * 0.32, -r * 0.32, r * 0.28, r * 0.14, -0.68, 0, Math.PI * 2);
      gctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      gctx.fill();

      // Bottom-right rim bounce light
      gctx.beginPath();
      gctx.arc(r * 0.34, r * 0.36, r * 0.1, 0, Math.PI * 2);
      gctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      gctx.fill();

      // Animated sparkle glint on golden bubble
      if (b.gold) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5 + b.seed);
        gctx.fillStyle = `rgba(255, 255, 255, ${0.5 + pulse * 0.5})`;
        gctx.beginPath();
        gctx.arc(r * 0.38, -r * 0.36, 3 + pulse * 2.2, 0, Math.PI * 2);
        gctx.fill();
      }

      // Label text
      if (b.label) {
        gctx.fillStyle = b.gold ? '#78350F' : '#2C231D';
        gctx.font = `900 ${Math.max(11, Math.round(r * 0.44))}px "PingFang SC", "Microsoft YaHei", sans-serif`;
        gctx.textAlign = 'center';
        gctx.textBaseline = 'middle';
        gctx.fillText(b.label, 0, 2);
      }

      gctx.restore();
    }

    function frame(now: number): void {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
      lastFrame = now;
      elapsed += dt;

      if (mode === 'blitz' && timerRunning && !roundFinished) {
        const prevCeil = Math.ceil(timeLeft);
        timeLeft -= dt;
        if (timeLeft <= 0) {
          timeLeft = 0;
          syncMetrics();
          showResult();
        } else if (Math.ceil(timeLeft) !== prevCeil) {
          syncMetrics();
        }
      }

      gctx.clearRect(0, 0, width, height);

      // Subtle plastic sheet dot texture
      gctx.fillStyle = 'rgba(44, 35, 29, 0.035)';
      for (let y = 16; y < height; y += 22) {
        for (let x = 16; x < width; x += 22) {
          gctx.beginPath();
          gctx.arc(x, y, 1.1, 0, Math.PI * 2);
          gctx.fill();
        }
      }

      gctx.save();
      if (shakeTime > 0) {
        shakeTime -= dt;
        const dx = (Math.random() - 0.5) * shakeAmp * 2;
        const dy = (Math.random() - 0.5) * shakeAmp * 2;
        gctx.translate(dx, dy);
      }

      const theme = THEMES[themeId];
      for (const b of bubbles) {
        if (b.popped && b.popAnim < 1) {
          b.popAnim = Math.min(1, b.popAnim + dt * 5.2);
        }
        drawBubble(b, theme);
      }

      updateAndDrawParticles(gctx, particles, dt);
      updateAndDrawTexts(gctx, texts, dt);
      gctx.restore();

      rafId = requestAnimationFrame(frame);
    }

    resize();
    generateSheet();
    syncMetrics();

    const ro = new ResizeObserver(() => resize());
    ro.observe(canvas);
    rafId = requestAnimationFrame(frame);

    ctx.onCleanup(() => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      closeResult();
    });
  },
};
