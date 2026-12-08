// Mapa estatico para o PDF: desenha num <canvas> os tiles do OpenStreetMap e os
// produtores (cor do grupo), enquadrando todos os pontos. Nao depende do mapa
// Leaflet da tela (zoom/arraste do usuario nao interferem no PDF).
//
// Sem acesso aos tiles (offline, bloqueio de rede), o mapa sai sem o fundo, com
// os pontos sobre uma grade simples — o PDF nunca falha por causa do mapa base.

const TILE_SIZE = 256;
const TILE_URL = (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
const DRAW_ORDER = { G3: 0, G2: 1, G1: 2 }; // G1 (raro) por cima dos demais

// Web Mercator: lat/lng -> pixel absoluto no zoom informado.
function project(lat, lng, zoom) {
  const scale = TILE_SIZE * 2 ** zoom;
  const sin = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  return {
    x: ((lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

function loadTile(url, timeoutMs) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous"; // OSM envia CORS: o canvas continua exportavel
    const timer = setTimeout(() => {
      img.onload = img.onerror = null;
      resolve(null);
    }, timeoutMs);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function bounds(points) {
  return points.reduce(
    (b, p) => ({
      minX: Math.min(b.minX, p.x),
      maxX: Math.max(b.maxX, p.x),
      minY: Math.min(b.minY, p.y),
      maxY: Math.max(b.maxY, p.y),
    }),
    { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity },
  );
}

function drawFallbackGrid(ctx, width, height) {
  ctx.fillStyle = "#eef2f6";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "#dbe3ea";
  ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += 60) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
}

// Etiqueta alinhada a direita, com a base em `y`.
function drawBadge(ctx, text, right, y) {
  ctx.font = "11px Helvetica, Arial, sans-serif";
  const w = ctx.measureText(text).width + 12;
  const left = right - w;
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillRect(left, y - 15, w, 17);
  ctx.fillStyle = "#334155";
  ctx.fillText(text, left + 6, y - 3);
}

// points: [{ lat, lng, group }]; colors: { G1: "#...", ... }
// Retorna { dataUrl, width, height, plotted, tilesLoaded, tilesTotal } ou null sem pontos.
export async function renderStaticMap(
  points,
  { colors = {}, width = 920, height = 540, padding = 40, maxZoom = 12, scale = 2, timeoutMs = 9000, withTiles = true } = {},
) {
  const valid = points.filter((p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng));
  if (!valid.length) return null;

  // Maior zoom em que todos os pontos cabem na area util.
  let zoom = maxZoom;
  for (; zoom > 2; zoom -= 1) {
    const b = bounds(valid.map((p) => project(p.lat, p.lng, zoom)));
    if (b.maxX - b.minX <= width - padding * 2 && b.maxY - b.minY <= height - padding * 2) break;
  }
  const projected = valid.map((p) => ({ ...p, ...project(p.lat, p.lng, zoom) }));
  const b = bounds(projected);
  const originX = (b.minX + b.maxX) / 2 - width / 2;
  const originY = (b.minY + b.maxY) / 2 - height / 2;

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.imageSmoothingQuality = "high";
  drawFallbackGrid(ctx, width, height);

  let tilesLoaded = 0;
  let tilesTotal = 0;
  if (withTiles) {
    const count = 2 ** zoom;
    const x0 = Math.floor(originX / TILE_SIZE);
    const x1 = Math.floor((originX + width) / TILE_SIZE);
    const y0 = Math.max(0, Math.floor(originY / TILE_SIZE));
    const y1 = Math.min(count - 1, Math.floor((originY + height) / TILE_SIZE));
    const jobs = [];
    for (let tx = x0; tx <= x1; tx += 1) {
      for (let ty = y0; ty <= y1; ty += 1) {
        const wrapped = ((tx % count) + count) % count;
        jobs.push(loadTile(TILE_URL(zoom, wrapped, ty), timeoutMs).then((img) => ({ img, tx, ty })));
      }
    }
    tilesTotal = jobs.length;
    for (const { img, tx, ty } of await Promise.all(jobs)) {
      if (!img) continue;
      ctx.drawImage(img, tx * TILE_SIZE - originX, ty * TILE_SIZE - originY, TILE_SIZE, TILE_SIZE);
      tilesLoaded += 1;
    }
  }

  projected.sort((a, c) => (DRAW_ORDER[a.group] ?? -1) - (DRAW_ORDER[c.group] ?? -1));
  for (const p of projected) {
    const x = p.x - originX;
    const y = p.y - originY;
    ctx.beginPath();
    ctx.arc(x, y, 5.2, 0, Math.PI * 2);
    ctx.fillStyle = colors[p.group] ?? "#64748b";
    ctx.globalAlpha = 0.92;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
  }

  // Atribuicao exigida pelo OpenStreetMap. Sem tiles, o aviso sai na legenda do PDF.
  if (tilesLoaded) drawBadge(ctx, "© OpenStreetMap contributors", width - 4, height - 4);

  let dataUrl;
  try {
    dataUrl = canvas.toDataURL("image/jpeg", 0.88);
  } catch {
    // Canvas "contaminado" (tile sem CORS): refaz so com os pontos.
    if (withTiles) return renderStaticMap(points, { colors, width, height, padding, maxZoom, scale, timeoutMs, withTiles: false });
    throw new Error("Não foi possível desenhar o mapa.");
  }
  return { dataUrl, width, height, plotted: projected.length, tilesLoaded, tilesTotal };
}
