import { PieceKind } from '../types/game';
import { PieceSkinDef, argbToCss, pieceSkinOf } from './prefs';

function makeBodyGrad(
  ctx: CanvasRenderingContext2D,
  skin: PieceSkinDef,
  white: boolean,
  w = 0.42
): CanvasGradient {
  const g = ctx.createLinearGradient(-w, -0.78, w, 0.16);
  if (white) {
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.22, skin.whitePrimary);
    g.addColorStop(0.58, skin.whiteSecondary);
    g.addColorStop(0.84, skin.whitePrimary);
    g.addColorStop(1, skin.whiteSecondary);
  } else {
    g.addColorStop(0, '#6B778D');
    g.addColorStop(0.18, skin.blackPrimary);
    g.addColorStop(0.55, skin.blackSecondary);
    g.addColorStop(0.86, '#04060A');
    g.addColorStop(1, '#1E2636');
  }
  return g;
}

function accentCss(skin: PieceSkinDef, white: boolean, alpha = 255): string {
  return argbToCss(white ? skin.whiteAccent : skin.blackAccent, alpha);
}

function strokeCss(skin: PieceSkinDef, white: boolean): string {
  return skin.whiteStroke && white ? skin.whiteStroke : skin.blackStroke;
}

function paintFillAndStroke(
  ctx: CanvasRenderingContext2D,
  fill: string | CanvasGradient,
  stroke: string,
  lw = 0.024
) {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

// 1. GRAND STAUNTON — Classic tournament carved-wood / ivory silhouette
function drawStaunton(
  ctx: CanvasRenderingContext2D,
  kind: PieceKind,
  white: boolean,
  skin: PieceSkinDef
) {
  const fill = makeBodyGrad(ctx, skin, white);
  const stroke = strokeCss(skin, white);

  // Turned pedestal base
  ctx.beginPath();
  ctx.ellipse(0, 0.11, 0.36, 0.08, 0, 0, Math.PI * 2);
  paintFillAndStroke(ctx, fill, stroke, 0.022);
  ctx.beginPath();
  ctx.roundRect(-0.29, -0.02, 0.58, 0.11, 0.04);
  paintFillAndStroke(ctx, fill, stroke, 0.022);

  if (kind === 'P') {
    ctx.beginPath();
    ctx.moveTo(-0.2, -0.02);
    ctx.quadraticCurveTo(-0.1, -0.2, -0.08, -0.32);
    ctx.lineTo(0.08, -0.32);
    ctx.quadraticCurveTo(0.1, -0.2, 0.2, -0.02);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    // Collar
    ctx.beginPath();
    ctx.roundRect(-0.14, -0.36, 0.28, 0.055, 0.025);
    paintFillAndStroke(ctx, fill, stroke, 0.02);
    // Orb head
    ctx.beginPath();
    ctx.arc(0, -0.49, 0.145, 0, Math.PI * 2);
    paintFillAndStroke(ctx, fill, stroke, 0.022);
  } else if (kind === 'R') {
    // Tapered stone tower
    ctx.beginPath();
    ctx.moveTo(-0.22, -0.02);
    ctx.lineTo(-0.17, -0.46);
    ctx.lineTo(0.17, -0.46);
    ctx.lineTo(0.22, -0.02);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    // Crenellated battlement top
    ctx.beginPath();
    ctx.moveTo(-0.23, -0.46);
    ctx.lineTo(-0.23, -0.64);
    ctx.lineTo(-0.13, -0.64);
    ctx.lineTo(-0.13, -0.56);
    ctx.lineTo(-0.05, -0.56);
    ctx.lineTo(-0.05, -0.64);
    ctx.lineTo(0.05, -0.64);
    ctx.lineTo(0.05, -0.56);
    ctx.lineTo(0.13, -0.56);
    ctx.lineTo(0.13, -0.64);
    ctx.lineTo(0.23, -0.64);
    ctx.lineTo(0.23, -0.46);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
  } else if (kind === 'N') {
    ctx.beginPath();
    ctx.moveTo(-0.21, -0.02);
    ctx.quadraticCurveTo(-0.24, -0.32, -0.08, -0.54);
    ctx.lineTo(-0.04, -0.68);
    ctx.lineTo(0.06, -0.58);
    ctx.lineTo(0.26, -0.45);
    ctx.lineTo(0.21, -0.34);
    ctx.lineTo(0.07, -0.38);
    ctx.quadraticCurveTo(0.12, -0.22, 0.21, -0.02);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.024);
    // Carved mane & eye
    ctx.fillStyle = stroke;
    ctx.beginPath();
    ctx.arc(0.09, -0.49, 0.026, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'B') {
    ctx.beginPath();
    ctx.moveTo(-0.2, -0.02);
    ctx.quadraticCurveTo(-0.12, -0.22, -0.1, -0.36);
    ctx.lineTo(0.1, -0.36);
    ctx.quadraticCurveTo(0.12, -0.22, 0.2, -0.02);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    // Mitre dome
    ctx.beginPath();
    ctx.moveTo(0, -0.69);
    ctx.quadraticCurveTo(0.22, -0.52, 0.13, -0.36);
    ctx.lineTo(-0.13, -0.36);
    ctx.quadraticCurveTo(-0.22, -0.52, 0, -0.69);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    // Mitre diagonal cleft + finial
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 0.024;
    ctx.beginPath();
    ctx.moveTo(-0.02, -0.56);
    ctx.lineTo(0.09, -0.45);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -0.73, 0.04, 0, Math.PI * 2);
    paintFillAndStroke(ctx, fill, stroke, 0.02);
  } else if (kind === 'Q') {
    ctx.beginPath();
    ctx.moveTo(-0.22, -0.02);
    ctx.quadraticCurveTo(-0.12, -0.24, -0.1, -0.44);
    ctx.lineTo(0.1, -0.44);
    ctx.quadraticCurveTo(0.12, -0.24, 0.22, -0.02);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    // 5-point Queen coronet
    ctx.beginPath();
    ctx.moveTo(-0.13, -0.44);
    ctx.lineTo(-0.25, -0.64);
    ctx.lineTo(-0.11, -0.53);
    ctx.lineTo(0, -0.71);
    ctx.lineTo(0.11, -0.53);
    ctx.lineTo(0.25, -0.64);
    ctx.lineTo(0.13, -0.44);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    for (const [px, py] of [
      [-0.25, -0.66],
      [0, -0.73],
      [0.25, -0.66],
    ]) {
      ctx.beginPath();
      ctx.arc(px, py, 0.036, 0, Math.PI * 2);
      paintFillAndStroke(ctx, fill, stroke, 0.018);
    }
  } else {
    // King
    ctx.beginPath();
    ctx.moveTo(-0.23, -0.02);
    ctx.quadraticCurveTo(-0.13, -0.26, -0.11, -0.47);
    ctx.lineTo(0.11, -0.47);
    ctx.quadraticCurveTo(0.13, -0.26, 0.23, -0.02);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    ctx.beginPath();
    ctx.roundRect(-0.17, -0.58, 0.34, 0.12, 0.03);
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    // Cross finial
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 0.042;
    ctx.beginPath();
    ctx.moveTo(0, -0.58);
    ctx.lineTo(0, -0.77);
    ctx.moveTo(-0.09, -0.69);
    ctx.lineTo(0.09, -0.69);
    ctx.stroke();
    ctx.strokeStyle = white ? '#FFF5CC' : accentCss(skin, white);
    ctx.lineWidth = 0.018;
    ctx.stroke();
  }
}

// 2. SHOGUN RONIN — Japanese samurai armor & kabuto horns
function drawShogun(
  ctx: CanvasRenderingContext2D,
  kind: PieceKind,
  white: boolean,
  skin: PieceSkinDef
) {
  const fill = makeBodyGrad(ctx, skin, white);
  const stroke = strokeCss(skin, white);
  const trim = accentCss(skin, white);

  // Lacquered tiered kusazuri base
  for (let tier = 0; tier < 2; tier++) {
    const y = 0.02 - tier * 0.11;
    const w = 0.34 - tier * 0.05;
    ctx.beginPath();
    ctx.moveTo(-w, y + 0.08);
    ctx.lineTo(-w * 0.85, y);
    ctx.lineTo(w * 0.85, y);
    ctx.lineTo(w, y + 0.08);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
  }

  if (kind === 'P') {
    // Ashigaru foot soldier with wide conical kasa hat
    ctx.beginPath();
    ctx.moveTo(-0.16, -0.09);
    ctx.lineTo(-0.11, -0.34);
    ctx.lineTo(0.11, -0.34);
    ctx.lineTo(0.16, -0.09);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    ctx.beginPath();
    ctx.moveTo(-0.34, -0.35);
    ctx.quadraticCurveTo(0, -0.62, 0.34, -0.35);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, trim, 0.026);
  } else if (kind === 'R') {
    // Tiered Japanese Tenshu pagoda fortress
    for (let lv = 0; lv < 2; lv++) {
      const y0 = -0.1 - lv * 0.24;
      const bw = 0.22 - lv * 0.04;
      ctx.beginPath();
      ctx.rect(-bw * 0.72, y0 - 0.18, bw * 1.44, 0.18);
      paintFillAndStroke(ctx, fill, stroke, 0.02);
      // Upturned eaves roof
      ctx.beginPath();
      ctx.moveTo(-bw * 1.35, y0 - 0.2);
      ctx.quadraticCurveTo(-bw * 0.7, y0 - 0.14, 0, y0 - 0.28);
      ctx.quadraticCurveTo(bw * 0.7, y0 - 0.14, bw * 1.35, y0 - 0.2);
      ctx.lineTo(bw * 0.9, y0 - 0.12);
      ctx.lineTo(-bw * 0.9, y0 - 0.12);
      ctx.closePath();
      paintFillAndStroke(ctx, fill, trim, 0.022);
    }
  } else if (kind === 'N') {
    // Samurai armored warhorse with kabuto brow plate
    ctx.beginPath();
    ctx.moveTo(-0.2, -0.09);
    ctx.lineTo(-0.22, -0.42);
    ctx.lineTo(-0.08, -0.65);
    ctx.lineTo(0.05, -0.56);
    ctx.lineTo(0.27, -0.44);
    ctx.lineTo(0.22, -0.31);
    ctx.lineTo(0.04, -0.34);
    ctx.lineTo(0.18, -0.09);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.024);
    // Crescent brow ornament
    ctx.strokeStyle = trim;
    ctx.lineWidth = 0.032;
    ctx.beginPath();
    ctx.arc(0.06, -0.57, 0.11, Math.PI * 0.85, Math.PI * 1.9);
    ctx.stroke();
  } else if (kind === 'B') {
    // Warrior monk with Shakujo ring staff crest
    ctx.beginPath();
    ctx.moveTo(-0.18, -0.09);
    ctx.lineTo(-0.11, -0.4);
    ctx.lineTo(0.11, -0.4);
    ctx.lineTo(0.18, -0.09);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    ctx.beginPath();
    ctx.arc(0, -0.56, 0.16, 0, Math.PI * 2);
    paintFillAndStroke(ctx, fill, trim, 0.028);
    ctx.beginPath();
    ctx.arc(0, -0.56, 0.07, 0, Math.PI * 2);
    ctx.fillStyle = trim;
    ctx.fill();
  } else if (kind === 'Q') {
    // Onna-musha Empress with crossed fan/katana crest
    ctx.beginPath();
    ctx.moveTo(-0.21, -0.09);
    ctx.lineTo(-0.12, -0.44);
    ctx.lineTo(0.12, -0.44);
    ctx.lineTo(0.21, -0.09);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    // Twin crossed blades behind helmet
    ctx.strokeStyle = trim;
    ctx.lineWidth = 0.034;
    ctx.beginPath();
    ctx.moveTo(-0.26, -0.73);
    ctx.lineTo(0.22, -0.38);
    ctx.moveTo(0.26, -0.73);
    ctx.lineTo(-0.22, -0.38);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -0.52, 0.14, 0, Math.PI * 2);
    paintFillAndStroke(ctx, fill, stroke, 0.022);
  } else {
    // Shogun King with wide crescent Kabuto horns (Maedate)
    ctx.beginPath();
    ctx.moveTo(-0.22, -0.09);
    ctx.lineTo(-0.13, -0.45);
    ctx.lineTo(0.13, -0.45);
    ctx.lineTo(0.22, -0.09);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.024);
    // Kabuto bowl
    ctx.beginPath();
    ctx.arc(0, -0.48, 0.19, Math.PI, 0);
    ctx.lineTo(0.26, -0.42);
    ctx.lineTo(-0.26, -0.42);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.024);
    // Giant crescent gold/crimson horns
    ctx.fillStyle = trim;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 0.02;
    ctx.beginPath();
    ctx.moveTo(0, -0.53);
    ctx.quadraticCurveTo(-0.22, -0.62, -0.34, -0.78);
    ctx.quadraticCurveTo(-0.16, -0.71, 0, -0.61);
    ctx.quadraticCurveTo(0.16, -0.71, 0.34, -0.78);
    ctx.quadraticCurveTo(0.22, -0.62, 0, -0.53);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

// 3. PHARAOH ANUBIS — Egyptian stepped pyramid, Nemes & Jackal
function drawPharaoh(
  ctx: CanvasRenderingContext2D,
  kind: PieceKind,
  white: boolean,
  skin: PieceSkinDef
) {
  const fill = makeBodyGrad(ctx, skin, white);
  const stroke = strokeCss(skin, white);
  const trim = accentCss(skin, white);

  // Stepped sandstone/basalt plinth
  ctx.beginPath();
  ctx.rect(-0.34, 0.02, 0.68, 0.09);
  paintFillAndStroke(ctx, fill, stroke, 0.022);
  ctx.beginPath();
  ctx.rect(-0.26, -0.06, 0.52, 0.08);
  paintFillAndStroke(ctx, fill, stroke, 0.022);

  if (kind === 'P') {
    // Lotus bud pillar
    ctx.beginPath();
    ctx.moveTo(-0.16, -0.06);
    ctx.lineTo(-0.09, -0.38);
    ctx.lineTo(0.09, -0.38);
    ctx.lineTo(0.16, -0.06);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    ctx.beginPath();
    ctx.moveTo(0, -0.6);
    ctx.quadraticCurveTo(0.2, -0.46, 0.1, -0.34);
    ctx.lineTo(-0.1, -0.34);
    ctx.quadraticCurveTo(-0.2, -0.46, 0, -0.6);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, trim, 0.024);
  } else if (kind === 'R') {
    // Egyptian Obelisk monument
    ctx.beginPath();
    ctx.moveTo(-0.22, -0.06);
    ctx.lineTo(-0.14, -0.58);
    ctx.lineTo(0, -0.75);
    ctx.lineTo(0.14, -0.58);
    ctx.lineTo(0.22, -0.06);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    // Gold pyramidion tip
    ctx.beginPath();
    ctx.moveTo(-0.14, -0.58);
    ctx.lineTo(0, -0.75);
    ctx.lineTo(0.14, -0.58);
    ctx.closePath();
    paintFillAndStroke(ctx, trim, stroke, 0.02);
  } else if (kind === 'N') {
    // Anubis Jackal silhouette with tall pointed ears
    ctx.beginPath();
    ctx.moveTo(-0.18, -0.06);
    ctx.lineTo(-0.16, -0.48);
    ctx.lineTo(-0.19, -0.76);
    ctx.lineTo(-0.07, -0.56);
    ctx.lineTo(0.02, -0.74);
    ctx.lineTo(0.07, -0.52);
    ctx.lineTo(0.28, -0.44);
    ctx.lineTo(0.24, -0.35);
    ctx.lineTo(0.04, -0.36);
    ctx.lineTo(0.17, -0.06);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, trim, 0.024);
    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.arc(0.08, -0.47, 0.026, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'B') {
    // Solar Scarab / Ankh staff
    ctx.beginPath();
    ctx.moveTo(-0.17, -0.06);
    ctx.lineTo(-0.08, -0.4);
    ctx.lineTo(0.08, -0.4);
    ctx.lineTo(0.17, -0.06);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    // Solar wing disk
    ctx.strokeStyle = trim;
    ctx.lineWidth = 0.028;
    ctx.beginPath();
    ctx.moveTo(-0.28, -0.48);
    ctx.quadraticCurveTo(0, -0.62, 0.28, -0.48);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, -0.58, 0.09, 0.12, 0, 0, Math.PI * 2);
    paintFillAndStroke(ctx, trim, stroke, 0.022);
  } else if (kind === 'Q') {
    // Isis Queen with horned solar disk crown
    ctx.beginPath();
    ctx.moveTo(-0.2, -0.06);
    ctx.lineTo(-0.11, -0.48);
    ctx.lineTo(0.11, -0.48);
    ctx.lineTo(0.2, -0.06);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    ctx.strokeStyle = trim;
    ctx.lineWidth = 0.032;
    ctx.beginPath();
    ctx.arc(0, -0.62, 0.16, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -0.63, 0.095, 0, Math.PI * 2);
    paintFillAndStroke(ctx, trim, stroke, 0.02);
  } else {
    // Pharaoh King with flared striped Nemes headdress + Uraeus
    ctx.beginPath();
    ctx.moveTo(-0.21, -0.06);
    ctx.lineTo(-0.29, -0.34);
    ctx.lineTo(-0.14, -0.58);
    ctx.lineTo(0.14, -0.58);
    ctx.lineTo(0.29, -0.34);
    ctx.lineTo(0.21, -0.06);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, trim, 0.024);
    // Double crown spire
    ctx.beginPath();
    ctx.moveTo(-0.08, -0.58);
    ctx.lineTo(0, -0.79);
    ctx.lineTo(0.08, -0.58);
    ctx.closePath();
    paintFillAndStroke(ctx, trim, stroke, 0.022);
  }
}

// 4. CRYSTAL PRISM — Faceted diamond shards with refraction highlights
function drawCrystal(
  ctx: CanvasRenderingContext2D,
  kind: PieceKind,
  white: boolean,
  skin: PieceSkinDef
) {
  const fill = makeBodyGrad(ctx, skin, white);
  const trim = accentCss(skin, white);
  const edge = white ? '#FFFFFF' : '#E879F9';

  const drawShard = (pts: [number, number][]) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    paintFillAndStroke(ctx, fill, edge, 0.024);
    // Inner prism facet line
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
    const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    ctx.strokeStyle = trim;
    ctx.lineWidth = 0.014;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += 2) {
      ctx.moveTo(pts[i][0], pts[i][1]);
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  };

  // Hexagonal base crystal
  drawShard([
    [-0.33, 0.06],
    [-0.22, -0.05],
    [0.22, -0.05],
    [0.33, 0.06],
    [0.18, 0.13],
    [-0.18, 0.13],
  ]);

  if (kind === 'P') {
    drawShard([
      [0, -0.58],
      [0.17, -0.32],
      [0.12, -0.05],
      [-0.12, -0.05],
      [-0.17, -0.32],
    ]);
  } else if (kind === 'R') {
    drawShard([
      [-0.22, -0.05],
      [-0.22, -0.58],
      [-0.08, -0.66],
      [0.08, -0.66],
      [0.22, -0.58],
      [0.22, -0.05],
    ]);
  } else if (kind === 'N') {
    drawShard([
      [-0.19, -0.05],
      [-0.21, -0.45],
      [-0.04, -0.71],
      [0.06, -0.57],
      [0.28, -0.45],
      [0.16, -0.3],
      [0.04, -0.35],
      [0.18, -0.05],
    ]);
  } else if (kind === 'B') {
    drawShard([
      [0, -0.75],
      [0.21, -0.4],
      [0.13, -0.05],
      [-0.13, -0.05],
      [-0.21, -0.4],
    ]);
  } else if (kind === 'Q') {
    drawShard([
      [-0.17, -0.05],
      [-0.28, -0.54],
      [-0.11, -0.44],
      [0, -0.77],
      [0.11, -0.44],
      [0.28, -0.54],
      [0.17, -0.05],
    ]);
  } else {
    // King: giant triple-spire crystal
    drawShard([
      [-0.2, -0.05],
      [-0.28, -0.48],
      [-0.13, -0.42],
      [0, -0.82],
      [0.13, -0.42],
      [0.28, -0.48],
      [0.2, -0.05],
    ]);
  }
}

// 5. NORDIC MINIMALIST — Pure Bauhaus architectural geometry
function drawNordic(
  ctx: CanvasRenderingContext2D,
  kind: PieceKind,
  white: boolean,
  skin: PieceSkinDef
) {
  const fill = makeBodyGrad(ctx, skin, white);
  const stroke = strokeCss(skin, white);
  const trim = accentCss(skin, white);

  // Clean flat disk base
  ctx.beginPath();
  ctx.roundRect(-0.31, 0.01, 0.62, 0.1, 0.05);
  paintFillAndStroke(ctx, fill, stroke, 0.02);

  if (kind === 'P') {
    ctx.beginPath();
    ctx.moveTo(-0.15, 0.01);
    ctx.lineTo(-0.07, -0.33);
    ctx.lineTo(0.07, -0.33);
    ctx.lineTo(0.15, 0.01);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.02);
    ctx.beginPath();
    ctx.arc(0, -0.47, 0.13, 0, Math.PI * 2);
    paintFillAndStroke(ctx, fill, trim, 0.024);
  } else if (kind === 'R') {
    ctx.beginPath();
    ctx.roundRect(-0.18, -0.54, 0.36, 0.55, 0.03);
    paintFillAndStroke(ctx, fill, stroke, 0.02);
    ctx.fillStyle = trim;
    ctx.fillRect(-0.12, -0.62, 0.24, 0.05);
  } else if (kind === 'N') {
    // Clean Scandinavian geometric L-knight silhouette
    ctx.beginPath();
    ctx.moveTo(-0.18, 0.01);
    ctx.lineTo(-0.18, -0.58);
    ctx.arc(-0.02, -0.58, 0.16, Math.PI, 0, false);
    ctx.lineTo(0.24, -0.42);
    ctx.lineTo(0.24, -0.31);
    ctx.lineTo(0.02, -0.31);
    ctx.lineTo(0.16, 0.01);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, trim, 0.022);
  } else if (kind === 'B') {
    ctx.beginPath();
    ctx.moveTo(-0.18, 0.01);
    ctx.lineTo(0, -0.68);
    ctx.lineTo(0.18, 0.01);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.02);
    ctx.strokeStyle = trim;
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    ctx.moveTo(-0.09, -0.38);
    ctx.lineTo(0.09, -0.52);
    ctx.stroke();
  } else if (kind === 'Q') {
    ctx.beginPath();
    ctx.moveTo(-0.19, 0.01);
    ctx.lineTo(-0.13, -0.46);
    ctx.lineTo(0.13, -0.46);
    ctx.lineTo(0.19, 0.01);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.02);
    ctx.beginPath();
    ctx.arc(0, -0.59, 0.14, 0, Math.PI * 2);
    paintFillAndStroke(ctx, fill, trim, 0.028);
  } else {
    ctx.beginPath();
    ctx.moveTo(-0.2, 0.01);
    ctx.lineTo(-0.14, -0.52);
    ctx.lineTo(0.14, -0.52);
    ctx.lineTo(0.2, 0.01);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.02);
    // Floating geometric halo bar
    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.roundRect(-0.22, -0.65, 0.44, 0.07, 0.035);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -0.74, 0.045, 0, Math.PI * 2);
    ctx.fill();
  }
}

// 6. CYBER MECHA — Hard-surface robotic armor & glowing visors
function drawMecha(
  ctx: CanvasRenderingContext2D,
  kind: PieceKind,
  white: boolean,
  skin: PieceSkinDef
) {
  const fill = makeBodyGrad(ctx, skin, white);
  const stroke = strokeCss(skin, white);
  const visor = accentCss(skin, white);

  // Hex thruster plinth
  ctx.beginPath();
  ctx.moveTo(-0.34, 0.08);
  ctx.lineTo(-0.28, -0.03);
  ctx.lineTo(0.28, -0.03);
  ctx.lineTo(0.34, 0.08);
  ctx.lineTo(0.24, 0.14);
  ctx.lineTo(-0.24, 0.14);
  ctx.closePath();
  paintFillAndStroke(ctx, fill, stroke, 0.022);

  if (kind === 'P') {
    // Tactical Drone unit
    ctx.beginPath();
    ctx.moveTo(-0.18, -0.03);
    ctx.lineTo(-0.15, -0.45);
    ctx.lineTo(0, -0.56);
    ctx.lineTo(0.15, -0.45);
    ctx.lineTo(0.18, -0.03);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    ctx.fillStyle = visor;
    ctx.fillRect(-0.11, -0.41, 0.22, 0.07);
  } else if (kind === 'R') {
    // Heavy Siege Bunker with dual shoulder pods
    ctx.beginPath();
    ctx.rect(-0.25, -0.58, 0.5, 0.55);
    paintFillAndStroke(ctx, fill, stroke, 0.024);
    ctx.fillStyle = visor;
    ctx.fillRect(-0.18, -0.46, 0.36, 0.06);
    ctx.fillRect(-0.26, -0.64, 0.14, 0.08);
    ctx.fillRect(0.12, -0.64, 0.14, 0.08);
  } else if (kind === 'N') {
    // Angular Cyber-Mech Steed
    ctx.beginPath();
    ctx.moveTo(-0.2, -0.03);
    ctx.lineTo(-0.23, -0.44);
    ctx.lineTo(-0.07, -0.67);
    ctx.lineTo(0.06, -0.56);
    ctx.lineTo(0.29, -0.44);
    ctx.lineTo(0.23, -0.3);
    ctx.lineTo(0.03, -0.35);
    ctx.lineTo(0.2, -0.03);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.024);
    // Glowing cyber visor slit
    ctx.strokeStyle = visor;
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.moveTo(0.04, -0.49);
    ctx.lineTo(0.21, -0.42);
    ctx.stroke();
  } else if (kind === 'B') {
    // Sensor Recon Unit with twin antennas
    ctx.beginPath();
    ctx.moveTo(-0.2, -0.03);
    ctx.lineTo(-0.14, -0.52);
    ctx.lineTo(0, -0.66);
    ctx.lineTo(0.14, -0.52);
    ctx.lineTo(0.2, -0.03);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    ctx.strokeStyle = visor;
    ctx.lineWidth = 0.026;
    ctx.beginPath();
    ctx.moveTo(-0.11, -0.55);
    ctx.lineTo(-0.18, -0.75);
    ctx.moveTo(0.11, -0.55);
    ctx.lineTo(0.18, -0.75);
    ctx.stroke();
    ctx.fillStyle = visor;
    ctx.beginPath();
    ctx.arc(0, -0.42, 0.06, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'Q') {
    // Valkyrie Winged Mech
    ctx.beginPath();
    ctx.moveTo(-0.22, -0.03);
    ctx.lineTo(-0.14, -0.52);
    ctx.lineTo(0.14, -0.52);
    ctx.lineTo(0.22, -0.03);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    // Twin shoulder fins
    ctx.fillStyle = visor;
    ctx.beginPath();
    ctx.moveTo(-0.14, -0.44);
    ctx.lineTo(-0.34, -0.74);
    ctx.lineTo(-0.08, -0.55);
    ctx.lineTo(0.08, -0.55);
    ctx.lineTo(0.34, -0.74);
    ctx.lineTo(0.14, -0.44);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -0.58, 0.075, 0, Math.PI * 2);
    paintFillAndStroke(ctx, fill, visor, 0.024);
  } else {
    // King: Gundam-style Command V-Fin Mech
    ctx.beginPath();
    ctx.moveTo(-0.24, -0.03);
    ctx.lineTo(-0.16, -0.56);
    ctx.lineTo(0.16, -0.56);
    ctx.lineTo(0.24, -0.03);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.024);
    ctx.fillStyle = visor;
    ctx.fillRect(-0.12, -0.44, 0.24, 0.065);
    // V-Fin crest
    ctx.strokeStyle = visor;
    ctx.lineWidth = 0.042;
    ctx.beginPath();
    ctx.moveTo(-0.32, -0.75);
    ctx.lineTo(0, -0.56);
    ctx.lineTo(0.32, -0.75);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -0.56);
    ctx.lineTo(0, -0.78);
    ctx.stroke();
  }
}

// 7. HOLO WIREFRAME — Translucent glowing dual-stroke laser vector
function drawHolo(
  ctx: CanvasRenderingContext2D,
  kind: PieceKind,
  white: boolean,
  skin: PieceSkinDef
) {
  const glow = accentCss(skin, white, 230);
  const core = '#FFFFFF';
  const fill = accentCss(skin, white, white ? 44 : 52);

  const wire = (drawFn: () => void) => {
    ctx.save();
    ctx.fillStyle = fill;
    drawFn();
    ctx.fill();
    ctx.strokeStyle = glow;
    ctx.lineWidth = 0.055;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = core;
    ctx.lineWidth = 0.018;
    ctx.stroke();
    ctx.restore();
  };

  // Orbital base reticle
  wire(() => {
    ctx.beginPath();
    ctx.ellipse(0, 0.06, 0.34, 0.1, 0, 0, Math.PI * 2);
  });

  if (kind === 'P') {
    wire(() => {
      ctx.beginPath();
      ctx.moveTo(-0.16, 0.02);
      ctx.lineTo(0, -0.36);
      ctx.lineTo(0.16, 0.02);
      ctx.closePath();
    });
    wire(() => {
      ctx.beginPath();
      ctx.arc(0, -0.47, 0.11, 0, Math.PI * 2);
    });
  } else if (kind === 'R') {
    wire(() => {
      ctx.beginPath();
      ctx.rect(-0.2, -0.58, 0.4, 0.6);
    });
    wire(() => {
      ctx.beginPath();
      ctx.rect(-0.24, -0.66, 0.48, 0.1);
    });
  } else if (kind === 'N') {
    wire(() => {
      ctx.beginPath();
      ctx.moveTo(-0.18, 0.02);
      ctx.lineTo(-0.2, -0.45);
      ctx.lineTo(-0.04, -0.68);
      ctx.lineTo(0.26, -0.45);
      ctx.lineTo(0.16, -0.32);
      ctx.lineTo(0.02, -0.35);
      ctx.lineTo(0.18, 0.02);
      ctx.closePath();
    });
  } else if (kind === 'B') {
    wire(() => {
      ctx.beginPath();
      ctx.moveTo(0, -0.71);
      ctx.lineTo(0.21, -0.34);
      ctx.lineTo(0.14, 0.02);
      ctx.lineTo(-0.14, 0.02);
      ctx.lineTo(-0.21, -0.34);
      ctx.closePath();
    });
  } else if (kind === 'Q') {
    wire(() => {
      ctx.beginPath();
      ctx.moveTo(-0.19, 0.02);
      ctx.lineTo(-0.26, -0.52);
      ctx.lineTo(-0.09, -0.4);
      ctx.lineTo(0, -0.75);
      ctx.lineTo(0.09, -0.4);
      ctx.lineTo(0.26, -0.52);
      ctx.lineTo(0.19, 0.02);
      ctx.closePath();
    });
  } else {
    wire(() => {
      ctx.beginPath();
      ctx.moveTo(-0.21, 0.02);
      ctx.lineTo(-0.15, -0.52);
      ctx.lineTo(0.15, -0.52);
      ctx.lineTo(0.21, 0.02);
      ctx.closePath();
    });
    wire(() => {
      ctx.beginPath();
      ctx.arc(0, -0.64, 0.14, 0, Math.PI * 2);
    });
  }
}

// 8. GOTHIC CATHEDRAL — Medieval pointed arches & sharp spires
function drawGothic(
  ctx: CanvasRenderingContext2D,
  kind: PieceKind,
  white: boolean,
  skin: PieceSkinDef
) {
  const fill = makeBodyGrad(ctx, skin, white);
  const stroke = strokeCss(skin, white);
  const trim = accentCss(skin, white);

  // Gothic pointed plinth
  ctx.beginPath();
  ctx.moveTo(-0.33, 0.11);
  ctx.lineTo(-0.25, -0.04);
  ctx.lineTo(0.25, -0.04);
  ctx.lineTo(0.33, 0.11);
  ctx.closePath();
  paintFillAndStroke(ctx, fill, stroke, 0.022);

  if (kind === 'P') {
    ctx.beginPath();
    ctx.moveTo(-0.17, -0.04);
    ctx.lineTo(-0.09, -0.38);
    ctx.lineTo(0, -0.59);
    ctx.lineTo(0.09, -0.38);
    ctx.lineTo(0.17, -0.04);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
  } else if (kind === 'R') {
    // Cathedral twin-spire tower
    ctx.beginPath();
    ctx.moveTo(-0.22, -0.04);
    ctx.lineTo(-0.22, -0.52);
    ctx.lineTo(-0.15, -0.72);
    ctx.lineTo(-0.07, -0.5);
    ctx.lineTo(0.07, -0.5);
    ctx.lineTo(0.15, -0.72);
    ctx.lineTo(0.22, -0.52);
    ctx.lineTo(0.22, -0.04);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
  } else if (kind === 'N') {
    // Iron-barded warhorse
    ctx.beginPath();
    ctx.moveTo(-0.2, -0.04);
    ctx.lineTo(-0.23, -0.44);
    ctx.lineTo(-0.09, -0.69);
    ctx.lineTo(0.02, -0.58);
    ctx.lineTo(0.29, -0.46);
    ctx.lineTo(0.2, -0.31);
    ctx.lineTo(0.04, -0.34);
    ctx.lineTo(0.19, -0.04);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, trim, 0.024);
  } else if (kind === 'B') {
    // Tall pointed lancet spire + gothic cross
    ctx.beginPath();
    ctx.moveTo(-0.19, -0.04);
    ctx.lineTo(-0.14, -0.42);
    ctx.lineTo(0, -0.76);
    ctx.lineTo(0.14, -0.42);
    ctx.lineTo(0.19, -0.04);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    ctx.strokeStyle = trim;
    ctx.lineWidth = 0.028;
    ctx.beginPath();
    ctx.moveTo(0, -0.56);
    ctx.lineTo(0, -0.32);
    ctx.moveTo(-0.09, -0.46);
    ctx.lineTo(0.09, -0.46);
    ctx.stroke();
  } else if (kind === 'Q') {
    // Thorny rose-crown spire
    ctx.beginPath();
    ctx.moveTo(-0.21, -0.04);
    ctx.lineTo(-0.14, -0.46);
    ctx.lineTo(-0.28, -0.67);
    ctx.lineTo(-0.1, -0.53);
    ctx.lineTo(0, -0.77);
    ctx.lineTo(0.1, -0.53);
    ctx.lineTo(0.28, -0.67);
    ctx.lineTo(0.14, -0.46);
    ctx.lineTo(0.21, -0.04);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, trim, 0.022);
  } else {
    // King: spiked iron sovereign crown & sword hilt
    ctx.beginPath();
    ctx.moveTo(-0.22, -0.04);
    ctx.lineTo(-0.17, -0.52);
    ctx.lineTo(-0.27, -0.68);
    ctx.lineTo(-0.1, -0.56);
    ctx.lineTo(0, -0.8);
    ctx.lineTo(0.1, -0.56);
    ctx.lineTo(0.27, -0.68);
    ctx.lineTo(0.17, -0.52);
    ctx.lineTo(0.22, -0.04);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.024);
    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.arc(0, -0.42, 0.055, 0, Math.PI * 2);
    ctx.fill();
  }
}

// 9. IMPERIAL DRAGON — Mythic dragon horns, phoenix crown & dragon pearl
function drawDragon(
  ctx: CanvasRenderingContext2D,
  kind: PieceKind,
  white: boolean,
  skin: PieceSkinDef
) {
  const fill = makeBodyGrad(ctx, skin, white);
  const stroke = strokeCss(skin, white);
  const pearl = accentCss(skin, white);

  // Cloud scroll pedestal
  ctx.beginPath();
  ctx.moveTo(-0.33, 0.09);
  ctx.quadraticCurveTo(-0.36, -0.02, -0.24, -0.04);
  ctx.lineTo(0.24, -0.04);
  ctx.quadraticCurveTo(0.36, -0.02, 0.33, 0.09);
  ctx.closePath();
  paintFillAndStroke(ctx, fill, stroke, 0.022);

  if (kind === 'P') {
    // Dragon-scale vanguard
    ctx.beginPath();
    ctx.moveTo(-0.17, -0.04);
    ctx.quadraticCurveTo(-0.18, -0.35, 0, -0.56);
    ctx.quadraticCurveTo(0.18, -0.35, 0.17, -0.04);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    ctx.fillStyle = pearl;
    ctx.beginPath();
    ctx.arc(0, -0.34, 0.055, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'R') {
    // Dragon Gate Pavilion
    ctx.beginPath();
    ctx.moveTo(-0.21, -0.04);
    ctx.lineTo(-0.18, -0.48);
    ctx.lineTo(-0.3, -0.56);
    ctx.lineTo(0, -0.71);
    ctx.lineTo(0.3, -0.56);
    ctx.lineTo(0.18, -0.48);
    ctx.lineTo(0.21, -0.04);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
  } else if (kind === 'N') {
    // Horned Eastern Dragon head with whiskers
    ctx.beginPath();
    ctx.moveTo(-0.18, -0.04);
    ctx.quadraticCurveTo(-0.26, -0.36, -0.09, -0.58);
    ctx.lineTo(-0.18, -0.78);
    ctx.lineTo(-0.02, -0.62);
    ctx.lineTo(0.12, -0.74);
    ctx.lineTo(0.08, -0.56);
    ctx.lineTo(0.29, -0.45);
    ctx.lineTo(0.23, -0.33);
    ctx.lineTo(0.05, -0.36);
    ctx.lineTo(0.19, -0.04);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.024);
    ctx.fillStyle = pearl;
    ctx.beginPath();
    ctx.arc(0.08, -0.48, 0.032, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'B') {
    // Celestial Dragon Pearl orb held in twin claws
    ctx.beginPath();
    ctx.moveTo(-0.17, -0.04);
    ctx.lineTo(-0.1, -0.4);
    ctx.lineTo(0.1, -0.4);
    ctx.lineTo(0.17, -0.04);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    ctx.arc(0, -0.54, 0.18, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -0.57, 0.11, 0, Math.PI * 2);
    paintFillAndStroke(ctx, pearl, stroke, 0.02);
  } else if (kind === 'Q') {
    // Phoenix Empress wing crown
    ctx.beginPath();
    ctx.moveTo(-0.2, -0.04);
    ctx.lineTo(-0.12, -0.46);
    ctx.lineTo(0.12, -0.46);
    ctx.lineTo(0.2, -0.04);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    ctx.beginPath();
    ctx.moveTo(-0.12, -0.46);
    ctx.quadraticCurveTo(-0.34, -0.64, -0.26, -0.77);
    ctx.quadraticCurveTo(-0.1, -0.62, 0, -0.76);
    ctx.quadraticCurveTo(0.1, -0.62, 0.26, -0.77);
    ctx.quadraticCurveTo(0.34, -0.64, 0.12, -0.46);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    ctx.fillStyle = pearl;
    ctx.beginPath();
    ctx.arc(0, -0.56, 0.055, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Imperial Dragon King with sweeping antlers & floating pearl
    ctx.beginPath();
    ctx.moveTo(-0.21, -0.04);
    ctx.lineTo(-0.14, -0.5);
    ctx.lineTo(0.14, -0.5);
    ctx.lineTo(0.21, -0.04);
    ctx.closePath();
    paintFillAndStroke(ctx, fill, stroke, 0.022);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.moveTo(-0.08, -0.5);
    ctx.quadraticCurveTo(-0.26, -0.62, -0.3, -0.79);
    ctx.moveTo(0.08, -0.5);
    ctx.quadraticCurveTo(0.26, -0.62, 0.3, -0.79);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -0.66, 0.095, 0, Math.PI * 2);
    paintFillAndStroke(ctx, pearl, stroke, 0.022);
  }
}

export function drawProceduralSkinPiece(
  ctx: CanvasRenderingContext2D,
  skinId: number,
  kind: PieceKind,
  white: boolean
) {
  const skin = pieceSkinOf(skinId);
  ctx.save();
  // Flip Knight for black side symmetrically (just like bitmaps)
  if (!white && kind === 'N') {
    ctx.scale(-1, 1);
  }
  switch (skinId) {
    case 1:
      drawStaunton(ctx, kind, white, skin);
      break;
    case 2:
      drawShogun(ctx, kind, white, skin);
      break;
    case 3:
      drawPharaoh(ctx, kind, white, skin);
      break;
    case 4:
      drawCrystal(ctx, kind, white, skin);
      break;
    case 5:
      drawNordic(ctx, kind, white, skin);
      break;
    case 6:
      drawMecha(ctx, kind, white, skin);
      break;
    case 7:
      drawHolo(ctx, kind, white, skin);
      break;
    case 8:
      drawGothic(ctx, kind, white, skin);
      break;
    case 9:
      drawDragon(ctx, kind, white, skin);
      break;
    default:
      drawStaunton(ctx, kind, white, skin);
      break;
  }
  ctx.restore();
}
