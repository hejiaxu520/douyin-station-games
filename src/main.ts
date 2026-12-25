import './kit/shell.css';
import { isMuted, setMuted, sfx, unlockAudio } from './kit/audio';
import { installTouchGuard } from './kit/touchGuard';
import type { StationApp } from './kit/types';
import { bubbleDetoxApp } from './apps/bubble-detox';
import { perfectSliceApp } from './apps/perfect-slice';
import { miniPoolApp } from './apps/mini-pool';

declare const __STATION_APP__: string;

const APPS: Record<string, StationApp> = {
  bubble: bubbleDetoxApp,
  slice: perfectSliceApp,
  pool: miniPoolApp,
};

const appRoot = document.getElementById('app');
if (!appRoot) throw new Error('Missing #app root element');

const isStandalone = __STATION_APP__ === 'bubble' || __STATION_APP__ === 'slice' || __STATION_APP__ === 'pool';

// Build shell DOM
const viewport = document.createElement('div');
viewport.className = 'station-viewport';

const stage = document.createElement('div');
stage.className = 'station-stage';

const mountEl = document.createElement('div');
mountEl.className = 'station-mount';

// Top-right HUD utility buttons (Sound + Safe-zone toggle in portal/dev mode)
const hudTools = document.createElement('div');
hudTools.className = 'station-hud-tools';

const showDevSafeToggle = !isStandalone || import.meta.env.DEV;
const safeOverlay = document.createElement('div');
safeOverlay.className = 'douyin-safe-overlay';
safeOverlay.innerHTML = `
  <div class="dy-zone-top"><span>顶部状态/搜索区</span></div>
  <div class="dy-zone-right">
    <div class="dy-mock-circle">头像</div>
    <div class="dy-mock-circle">赞</div>
    <div class="dy-mock-circle">评</div>
    <div class="dy-mock-circle">转</div>
  </div>
  <div class="dy-zone-bottom">
    <span class="dy-tag">底部作者与文案遮挡区</span>
    <div><strong>@创作者昵称</strong> · #抖音小站 #解压小游戏</div>
  </div>
`;

let safeVisible = false;
if (showDevSafeToggle) {
  const safeBtn = document.createElement('button');
  safeBtn.className = 'station-icon-btn';
  safeBtn.type = 'button';
  safeBtn.title = '切换抖音端内遮挡安全区预览';
  safeBtn.textContent = '安全区';
  safeBtn.addEventListener('click', () => {
    safeVisible = !safeVisible;
    safeOverlay.classList.toggle('visible', safeVisible);
    safeBtn.classList.toggle('active', safeVisible);
    sfx.click();
  });
  hudTools.appendChild(safeBtn);
}

const muteBtn = document.createElement('button');
muteBtn.className = 'station-icon-btn';
muteBtn.type = 'button';
muteBtn.title = '开关音效';
const syncMuteUi = () => {
  const m = isMuted();
  muteBtn.textContent = m ? '静音' : '音效';
  muteBtn.classList.toggle('active', !m);
};
syncMuteUi();
muteBtn.addEventListener('click', () => {
  setMuted(!isMuted());
  syncMuteUi();
  if (!isMuted()) sfx.click();
});
hudTools.appendChild(muteBtn);

// Switcher only in portal mode
let switcherEl: HTMLDivElement | null = null;
if (!isStandalone) {
  switcherEl = document.createElement('div');
  switcherEl.className = 'portal-switcher';
  Object.values(APPS).forEach((entry) => {
    const btn = document.createElement('button');
    btn.className = 'portal-tab';
    btn.type = 'button';
    btn.dataset.app = entry.meta.id;
    btn.textContent = entry.meta.tag;
    btn.addEventListener('click', () => {
      sfx.click();
      launch(entry.meta.id);
    });
    switcherEl!.appendChild(btn);
  });
}

stage.appendChild(mountEl);
stage.appendChild(safeOverlay);
stage.appendChild(hudTools);
if (switcherEl) stage.appendChild(switcherEl);
viewport.appendChild(stage);
appRoot.appendChild(viewport);

installTouchGuard(stage);
stage.addEventListener('pointerdown', unlockAudio, { once: false, passive: true });

// Poster preview modal helper
function openPosterPreview(dataUrl: string, filename: string, title: string): void {
  const modal = document.createElement('div');
  modal.className = 'poster-modal';

  const img = document.createElement('img');
  img.src = dataUrl;
  img.alt = title;

  const tip = document.createElement('p');
  tip.className = 'poster-tip';
  tip.textContent = '长按图片可保存至相册，或点击下方下载';

  const actions = document.createElement('div');
  actions.className = 'poster-modal-actions';

  const dlBtn = document.createElement('button');
  dlBtn.type = 'button';
  dlBtn.className = 'poster-btn primary';
  dlBtn.textContent = '保存海报';
  dlBtn.addEventListener('click', () => {
    sfx.click();
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  });

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'poster-btn ghost';
  closeBtn.textContent = '返回';
  closeBtn.addEventListener('click', () => {
    sfx.click();
    modal.remove();
  });

  actions.appendChild(dlBtn);
  actions.appendChild(closeBtn);
  modal.appendChild(img);
  modal.appendChild(tip);
  modal.appendChild(actions);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.remove();
  });
  stage.appendChild(modal);
}

let cleanups: (() => void)[] = [];

function launch(appId: string): void {
  const chosen = APPS[appId] ?? APPS.bubble;

  // Run previous cleanup hooks
  for (const fn of cleanups) {
    try {
      fn();
    } catch {
      // Ignore cleanup errors
    }
  }
  cleanups = [];
  mountEl.innerHTML = '';

  if (switcherEl) {
    switcherEl.querySelectorAll('.portal-tab').forEach((el) => {
      el.classList.toggle('active', (el as HTMLElement).dataset.app === chosen.meta.id);
    });
    const url = new URL(window.location.href);
    url.searchParams.set('app', chosen.meta.id);
    window.history.replaceState({}, '', url.toString());
  }

  chosen.mount({
    container: mountEl,
    isStandalone,
    safeInsets: { top: 56, right: 64, bottom: 108, left: 14 },
    openPosterPreview,
    setStageTheme(bg: string, ink = '#2C231D') {
      stage.style.setProperty('--stage-bg', bg);
      stage.style.setProperty('--stage-ink', ink);
    },
    onCleanup(fn: () => void) {
      cleanups.push(fn);
    },
  });
}

const initialParam = new URLSearchParams(window.location.search).get('app');
const initialApp = isStandalone ? __STATION_APP__ : initialParam && APPS[initialParam] ? initialParam : 'bubble';
launch(initialApp);
