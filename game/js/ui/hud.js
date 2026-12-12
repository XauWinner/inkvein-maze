// HUD drawing helpers: ink-on-paper panels, meters and cooldown docks.

export function drawInkMeterBar(ctx, x, y, w, h, fraction, inkColor, label, textColor) {
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
  const filled = Math.max(0, Math.min(1, fraction));
  ctx.fillStyle = filled < 0.22 ? '#c8281c' : inkColor;
  if (filled > 0.01) {
    ctx.beginPath(); ctx.roundRect(x + 2, y + 2, (w - 4) * filled, h - 4, (h - 4) / 2); ctx.fill();
  }
  ctx.fillStyle = textColor;
  ctx.font = 'bold 13px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 10, y + h / 2 + 1);
}

export function drawPaperPanel(ctx, x, y, w, h, fill, stroke) {
  ctx.save();
  ctx.shadowColor = 'rgba(20,14,6,0.35)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

export function drawAbilityDockSlot(ctx, x, y, size, glyph, label, keyLabel, cooldownFrac, ready, colors) {
  drawPaperPanel(ctx, x, y, size, size, colors.panel, colors.stroke);
  ctx.save();
  if (!ready) {
    ctx.fillStyle = 'rgba(20,16,10,0.45)';
    const h = size * Math.min(1, cooldownFrac);
    ctx.fillRect(x + 2, y + size - h, size - 4, h - 2);
  }
  ctx.fillStyle = ready ? colors.accent : colors.muted;
  ctx.font = `bold ${Math.round(size * 0.42)}px Georgia, serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(glyph, x + size / 2, y + size / 2 - 6);
  ctx.fillStyle = colors.text;
  ctx.font = 'bold 10px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(keyLabel, x + size / 2, y + size - 11);
  ctx.font = '11px Georgia, serif';
  ctx.fillText(label, x + size / 2, y + size + 13);
  ctx.restore();
}

export function drawStampPips(ctx, x, y, collected, total, accent) {
  for (let i = 0; i < total; i++) {
    const px = x + i * 34;
    ctx.save();
    ctx.translate(px, y);
    ctx.rotate(-0.06 + i * 0.05);
    ctx.fillStyle = i < collected ? accent : 'rgba(120,100,70,0.35)';
    ctx.beginPath(); ctx.roundRect(-12, -12, 24, 24, 4); ctx.fill();
    ctx.strokeStyle = i < collected ? '#fff4e0' : 'rgba(90,70,45,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6, -6); ctx.lineTo(6, -6); ctx.moveTo(0, -6); ctx.lineTo(0, 6);
    ctx.moveTo(-6, 2); ctx.lineTo(6, 2);
    ctx.stroke();
    ctx.restore();
  }
}
