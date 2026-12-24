/* Coarse outline of Nepal. Must match ai-worker/core/geo.py. The server re-checks every pin. */
const OUTLINE: [number, number][] = [
  [30.2, 80.95],
  [30.45, 81.3],
  [30.1, 81.95],
  [29.95, 82.2],
  [29.6, 82.75],
  [29.33, 83.0],
  [29.2, 83.6],
  [29.3, 83.95],
  [28.95, 84.25],
  [28.6, 84.5],
  [28.7, 84.9],
  [28.3, 85.35],
  [28.35, 85.75],
  [27.95, 85.95],
  [28.15, 86.2],
  [28.0, 86.6],
  [27.99, 86.93],
  [27.83, 87.6],
  [27.9, 88.13],
  [27.45, 88.02],
  [27.0, 88.0],
  [26.62, 88.18],
  [26.37, 88.0],
  [26.45, 87.3],
  [26.35, 87.05],
  [26.55, 86.75],
  [26.6, 86.0],
  [26.65, 85.7],
  [26.85, 85.2],
  [27.0, 84.85],
  [27.35, 84.65],
  [27.45, 83.9],
  [27.47, 83.4],
  [27.35, 83.0],
  [27.5, 82.75],
  [27.7, 82.35],
  [27.95, 81.95],
  [28.0, 81.6],
  [28.3, 81.25],
  [28.45, 80.55],
  [28.67, 80.3],
  [28.95, 80.06],
  [29.2, 80.25],
  [29.45, 80.25],
  [29.8, 80.4],
  [29.95, 80.6],
];
const TOLERANCE_M = 8000;
const RAD = Math.PI / 180;

export const NEPAL_BOUNDS: [[number, number], [number, number]] = [[26.3, 80.0], [30.5, 88.25]];

export function inNepal(lat: number, lng: number): boolean {
  let inside = false;
  let nearest = Infinity;
  const k = Math.cos(lat * RAD);
  OUTLINE.forEach(([y1, x1], i) => {
    const [y2, x2] = OUTLINE[(i + 1) % OUTLINE.length];
    if (y1 > lat !== y2 > lat && lng < x1 + ((lat - y1) / (y2 - y1)) * (x2 - x1)) inside = !inside;
    const ax = (x1 - lng) * k, ay = y1 - lat;
    const dx = (x2 - x1) * k, dy = y2 - y1;
    const s = dx || dy ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy))) : 0;
    nearest = Math.min(nearest, Math.hypot(ax + s * dx, ay + s * dy) * RAD * 6371000);
  });
  return inside || nearest <= TOLERANCE_M;
}
