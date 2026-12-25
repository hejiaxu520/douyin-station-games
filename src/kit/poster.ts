export interface PosterStat {
  label: string;
  value: string;
  highlight?: boolean;
}

export interface PosterOptions {
  kicker: string;
  title: string;
  headline: string;
  subtitle: string;
  stampText: string;
  stampColor?: string;
  bgTop: string;
  bgBottom: string;
  accent: string;
  ink?: string;
  stats: PosterStat[];
  comment: string;
  footerCta: string;
  badgeIcon?: 'bubble' | 'cake';
  customDraw?: (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => void;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const chars = Array.from(text);
  const lines: string[] = [];
  let line = '';
  for (const ch of chars) {
    if (ch === '\n') {
      lines.push(line);
      line = '';
      continue;
    }
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function generatePosterDataUrl(opts: PosterOptions): string {
  const W = 720;
  const H = 1280;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const ink = opts.ink ?? '#2C231D';

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, opts.bgTop);
  grad.addColorStop(1, opts.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle dot grid pattern
  ctx.fillStyle = 'rgba(44, 35, 29, 0.045)';
  for (let y = 32; y < H; y += 36) {
    for (let x = 32; x < W; x += 36) {
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Main paper card
  const cx = 54;
  const cy = 78;
  const cw = W - 108;
  const ch = H - 156;

  ctx.save();
  ctx.shadowColor = 'rgba(44, 35, 29, 0.14)';
  ctx.shadowBlur = 38;
  ctx.shadowOffsetY = 18;
  drawRoundedRect(ctx, cx, cy, cw, ch, 36);
  ctx.fillStyle = '#FFFDF9';
  ctx.fill();
  ctx.restore();

  // Card border
  drawRoundedRect(ctx, cx, cy, cw, ch, 36);
  ctx.strokeStyle = 'rgba(44, 35, 29, 0.12)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Dashed inner receipt frame
  drawRoundedRect(ctx, cx + 22, cy + 22, cw - 44, ch - 44, 24);
  ctx.setLineDash([8, 8]);
  ctx.strokeStyle = 'rgba(44, 35, 29, 0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.setLineDash([]);

  // Top kicker pill
  ctx.font = '700 22px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
  const kickerW = ctx.measureText(opts.kicker).width + 48;
  drawRoundedRect(ctx, W / 2 - kickerW / 2, cy + 56, kickerW, 46, 23);
  ctx.fillStyle = opts.accent;
  ctx.fill();
  ctx.fillStyle = '#FFFDF9';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(opts.kicker, W / 2, cy + 79);

  // Title
  ctx.fillStyle = 'rgba(44, 35, 29, 0.62)';
  ctx.font = '600 26px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(opts.title, W / 2, cy + 146);

  // Decorative divider
  ctx.strokeStyle = 'rgba(44, 35, 29, 0.12)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx + 68, cy + 184);
  ctx.lineTo(cx + cw - 68, cy + 184);
  ctx.stroke();

  // Main headline
  ctx.fillStyle = ink;
  ctx.font = '900 58px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
  const headLines = wrapLines(ctx, opts.headline, cw - 110);
  let hy = cy + 258;
  for (const line of headLines) {
    ctx.fillText(line, W / 2, hy);
    hy += 72;
  }

  // Subtitle
  ctx.fillStyle = 'rgba(44, 35, 29, 0.7)';
  ctx.font = '600 26px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(opts.subtitle, W / 2, hy + 10);

  // Visual artwork slot
  const artY = hy + 52;
  const artH = 220;
  drawRoundedRect(ctx, cx + 52, artY, cw - 104, artH, 24);
  ctx.fillStyle = `${opts.accent}14`;
  ctx.fill();
  ctx.strokeStyle = `${opts.accent}33`;
  ctx.lineWidth = 2;
  ctx.stroke();

  if (opts.customDraw) {
    ctx.save();
    opts.customDraw(ctx, cx + 52, artY, cw - 104, artH);
    ctx.restore();
  } else {
    // Simple playful geometric illustration
    const midX = W / 2;
    const midY = artY + artH / 2;
    if (opts.badgeIcon === 'cake') {
      drawRoundedRect(ctx, midX - 96, midY - 46, 192, 92, 22);
      ctx.fillStyle = '#FFE0B5';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(midX - 6, midY - 68);
      ctx.lineTo(midX + 6, midY + 68);
      ctx.strokeStyle = opts.accent;
      ctx.lineWidth = 5;
      ctx.stroke();
    } else {
      for (let i = -1; i <= 1; i++) {
        const bx = midX + i * 105;
        const by = midY + (i === 0 ? -12 : 14);
        ctx.beginPath();
        ctx.arc(bx, by, i === 0 ? 48 : 36, 0, Math.PI * 2);
        ctx.fillStyle = i === 0 ? opts.accent : '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 3.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(bx - 12, by - 14, i === 0 ? 11 : 8, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        ctx.fill();
      }
    }
  }

  // Stats grid (2 columns)
  const statStartY = artY + artH + 40;
  const gap = 20;
  const boxW = (cw - 104 - gap) / 2;
  const boxH = 104;

  opts.stats.slice(0, 4).forEach((s, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const bx = cx + 52 + col * (boxW + gap);
    const by = statStartY + row * (boxH + gap);

    drawRoundedRect(ctx, bx, by, boxW, boxH, 20);
    ctx.fillStyle = s.highlight ? `${opts.accent}18` : '#F7F3EE';
    ctx.fill();
    ctx.strokeStyle = s.highlight ? opts.accent : 'rgba(44, 35, 29, 0.08)';
    ctx.lineWidth = s.highlight ? 2.5 : 1.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(44, 35, 29, 0.56)';
    ctx.font = '600 21px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText(s.label, bx + boxW / 2, by + 34);

    ctx.fillStyle = s.highlight ? opts.accent : ink;
    ctx.font = '900 32px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText(s.value, bx + boxW / 2, by + 72);
  });

  // Comment line (prefer breaking cleanly at Chinese comma when multi-line)
  const commentY = statStartY + 2 * (boxH + gap) + 46;
  ctx.fillStyle = 'rgba(44, 35, 29, 0.8)';
  ctx.font = '600 22px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
  ctx.textAlign = 'center';
  const fullComment = `“${opts.comment}”`;
  const maxCommentW = cw - 110;
  let commentLines: string[];
  if (ctx.measureText(fullComment).width <= maxCommentW) {
    commentLines = [fullComment];
  } else {
    const midComma = fullComment.lastIndexOf('，', Math.floor(fullComment.length * 0.72));
    if (midComma > 4 && ctx.measureText(fullComment.slice(0, midComma + 1)).width <= maxCommentW) {
      commentLines = [fullComment.slice(0, midComma + 1), fullComment.slice(midComma + 1)];
    } else {
      commentLines = wrapLines(ctx, fullComment, maxCommentW);
    }
  }
  const lineStartY = commentLines.length === 1 ? commentY + 14 : commentY;
  commentLines.slice(0, 2).forEach((line, i) => {
    ctx.fillText(line.trim(), W / 2, lineStartY + i * 34);
  });

  // Tilted rubber stamp seal straddling bottom-right of artwork frame (zero text overlap)
  const stampColor = opts.stampColor ?? '#D94136';
  ctx.save();
  ctx.translate(cx + cw - 126, artY + artH - 10);
  ctx.rotate(-0.18);
  ctx.scale(0.88, 0.88);
  drawRoundedRect(ctx, -84, -36, 168, 72, 12);
  ctx.strokeStyle = stampColor;
  ctx.lineWidth = 6;
  ctx.stroke();
  drawRoundedRect(ctx, -74, -26, 148, 52, 8);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = stampColor;
  ctx.font = '900 30px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(opts.stampText, 0, 2);
  ctx.restore();

  // Bottom CTA bar
  ctx.strokeStyle = 'rgba(44, 35, 29, 0.1)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx + 64, cy + ch - 110);
  ctx.lineTo(cx + cw - 64, cy + ch - 110);
  ctx.stroke();

  ctx.fillStyle = 'rgba(44, 35, 29, 0.56)';
  ctx.font = '700 22px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(opts.footerCta, W / 2, cy + ch - 68);

  return canvas.toDataURL('image/png');
}
