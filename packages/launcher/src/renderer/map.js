/* The map Diorama draws during the game, read from the player's own files. */
let gameMaps = [];
/** `scale` is in screen pixels for one tile unit of 128 blocks: 512 shows the pixels as they were drawn. */
const mapView = { map: null, u: 0, v: 0, scale: 512 };
const mapTiles = new Map();
let mapWaiting = 0, mapFrame = 0;
const MAP_NEAREST = 1536, MAP_FARTHEST = 40, MAP_AT_ONCE = 6;

const mapShrink = () => Math.max(0, Math.min(4, Math.floor(Math.log2(512 / (mapView.scale * devicePixelRatio)))));
function drawMapSoon() { mapFrame ||= requestAnimationFrame(() => { mapFrame = 0; drawMap(); }); }

async function loadTile(map, u, v, shrink) {
  const key = `${map.id} ${u} ${v}`, kept = mapTiles.get(key);
  mapWaiting++;
  mapTiles.set(key, { ...kept, shrink, busy: true });
  let image = kept?.image;
  try {
    const pixels = await api.getMapTile({ map: map.id, u, v, shrink });
    if (pixels) image = await createImageBitmap(new ImageData(new Uint8ClampedArray(pixels), 512 >> shrink));
  } catch (error) { log(error.message); }
  mapTiles.set(key, { image, shrink, busy: false });
  mapWaiting--;
  // The oldest tiles go first: a tile seen again is put back at the end.
  for (const [old, tile] of mapTiles) { if (mapTiles.size <= 400) break; if (!tile.busy) { tile.image?.close(); mapTiles.delete(old); } }
  drawMapSoon();
}

function drawMap() {
  const canvas = el('map-canvas'), box = canvas.getBoundingClientRect(), map = mapView.map;
  if (!map || !box.width) return;
  const ratio = devicePixelRatio, wide = Math.round(box.width * ratio), high = Math.round(box.height * ratio);
  if (canvas.width !== wide || canvas.height !== high) { canvas.width = wide; canvas.height = high; }
  const g = canvas.getContext('2d');
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, box.width, box.height);
  g.imageSmoothingEnabled = mapView.scale * ratio < 512;
  const { scale } = mapView, left = box.width / 2 - mapView.u * scale, top = box.height / 2 - mapView.v * scale, shrink = mapShrink();
  const missing = [];
  for (let v = Math.floor(-top / scale); v * scale + top < box.height; v++) for (let u = Math.floor(-left / scale); u * scale + left < box.width; u++) {
    if (!map.known.has(`${u}_${v}`)) continue;
    const key = `${map.id} ${u} ${v}`, tile = mapTiles.get(key);
    if (tile) { mapTiles.delete(key); mapTiles.set(key, tile); }
    // Edges on whole pixels, otherwise a line shows between tiles.
    const x = Math.round((u * scale + left) * ratio) / ratio, y = Math.round((v * scale + top) * ratio) / ratio;
    if (tile?.image) g.drawImage(tile.image, x, y, Math.round(((u + 1) * scale + left) * ratio) / ratio - x, Math.round(((v + 1) * scale + top) * ratio) / ratio - y);
    if (!tile || (!tile.busy && tile.shrink > shrink)) missing.push({ u, v, far: Math.hypot(u + .5 - mapView.u, v + .5 - mapView.v) });
  }
  missing.sort((a, b) => a.far - b.far).slice(0, Math.max(0, MAP_AT_ONCE - mapWaiting)).forEach(({ u, v }) => void loadTile(map, u, v, shrink));

  g.font = '600 12px Inter, sans-serif'; g.textBaseline = 'middle';
  const taken = [];
  for (const mark of [...map.marks].sort((a, b) => b.v - a.v)) {
    const x = mark.u * scale + left, y = mark.v * scale + top;
    if (x < -20 || y < -20 || x > box.width + 20 || y > box.height + 20) continue;
    g.beginPath(); g.arc(x, y, 6, 0, 7); g.fillStyle = mark.color; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
    const width = g.measureText(mark.name).width, spot = { x: x + 11, y: y - 10, w: width + 12, h: 20 };
    if (taken.some(one => spot.x < one.x + one.w && one.x < spot.x + spot.w && spot.y < one.y + one.h && one.y < spot.y + spot.h)) continue;
    taken.push(spot);
    g.fillStyle = '#0a0a0bcc'; g.beginPath(); g.roundRect(spot.x, spot.y, spot.w, spot.h, 5); g.fill();
    g.fillStyle = '#fff'; g.fillText(mark.name, spot.x + 6, y + .5);
  }
  if (map.player) {
    const x = map.player.u * scale + left, y = map.player.v * scale + top;
    g.beginPath(); g.arc(x, y, 13, 0, 7); g.fillStyle = '#ffffff40'; g.fill();
    g.beginPath(); g.arc(x, y, 7, 0, 7); g.fillStyle = accentColour(); g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.stroke();
  }
}
const accentColour = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#e52222';

function zoomMap(factor, x, y) {
  const box = el('map-canvas').getBoundingClientRect(), was = mapView.scale;
  const dx = (x ?? box.width / 2) - box.width / 2, dy = (y ?? box.height / 2) - box.height / 2;
  mapView.scale = Math.max(MAP_FARTHEST, Math.min(MAP_NEAREST, was * factor));
  mapView.u += dx / was - dx / mapView.scale; mapView.v += dy / was - dy / mapView.scale;
  drawMapSoon();
}
/** On the player, otherwise in the middle of what was explored. */
function centreMap() {
  const map = mapView.map;
  if (!map) return;
  if (map.player) Object.assign(mapView, { u: map.player.u, v: map.player.v });
  else {
    const middle = index => { const all = map.tiles.map(tile => Number(tile.split('_')[index])).sort((a, b) => a - b); return all[all.length >> 1] + .5; };
    Object.assign(mapView, { u: middle(0), v: middle(1) });
  }
  drawMapSoon();
}
function chooseMap(map) {
  mapView.map = map; mapView.scale = 256;
  centreMap(); renderMaps();
}
function renderMaps() {
  el('map-tab').hidden = !gameMaps.length;
  if (!gameMaps.length && document.body.dataset.tab === 'map') tab('home');
  el('map-worlds').hidden = gameMaps.length < 2;
  el('map-worlds').replaceChildren(...gameMaps.map(map => {
    const button = make('button', map === mapView.map ? 'selected' : '', map.name);
    button.type = 'button'; button.setAttribute('aria-pressed', String(map === mapView.map)); button.onclick = () => chooseMap(map);
    return button;
  }));
  el('map-centre').querySelector('span').textContent = t(mapView.map?.player ? 'mapWhere' : 'mapMiddle');
}
async function refreshMaps() {
  try { gameMaps = await api.getMaps(); } catch (error) { log(error.message); gameMaps = []; }
  for (const map of gameMaps) map.known = new Set(map.tiles);
  const same = gameMaps.find(map => map.id === mapView.map?.id);
  for (const tile of mapTiles.values()) tile.image?.close();
  mapTiles.clear();
  if (same) { mapView.map = same; renderMaps(); drawMapSoon(); }
  else if (gameMaps.length) chooseMap(gameMaps[0]);
  else { mapView.map = null; renderMaps(); }
}

const mapCanvas = el('map-canvas');
mapCanvas.onpointerdown = event => { mapCanvas.setPointerCapture(event.pointerId); mapCanvas.classList.add('held'); };
mapCanvas.onpointerup = mapCanvas.onpointercancel = () => mapCanvas.classList.remove('held');
mapCanvas.onpointermove = event => {
  if (!mapCanvas.hasPointerCapture(event.pointerId)) return;
  mapView.u -= event.movementX / mapView.scale; mapView.v -= event.movementY / mapView.scale; drawMapSoon();
};
mapCanvas.addEventListener('wheel', event => { event.preventDefault(); zoomMap(2 ** (-event.deltaY / 400), event.offsetX, event.offsetY); }, { passive: false });
mapCanvas.onkeydown = event => {
  const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
  if (move) { event.preventDefault(); mapView.u += move[0] * 80 / mapView.scale; mapView.v += move[1] * 80 / mapView.scale; drawMapSoon(); }
  else if (event.key === '+' || event.key === '-') zoomMap(event.key === '+' ? 1.4 : 1 / 1.4);
};
el('map-in').onclick = () => zoomMap(1.6); el('map-out').onclick = () => zoomMap(1 / 1.6); el('map-centre').onclick = centreMap;
new ResizeObserver(drawMapSoon).observe(mapCanvas);
