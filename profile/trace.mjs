import sharp from 'sharp';

function whiteBackground(rgb, width, height) {
  const background = new Uint8Array(width * height);
  const queue = [];
  function visit(index) {
    if (background[index]) return;
    const offset = index * 4;
    const [r, g, b] = rgb.subarray(offset, offset + 3);
    if (Math.min(r, g, b) < 218 || Math.max(r, g, b) - Math.min(r, g, b) > 29) return;
    background[index] = 1;
    queue.push(index);
  }
  for (let x = 0; x < width; x++) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  for (let i = 0; i < queue.length; i++) {
    const index = queue[i];
    if (index % width > 0) visit(index - 1);
    if (index % width < width - 1) visit(index + 1);
    if (index >= width) visit(index - width);
    if (index < width * (height - 1)) visit(index + width);
  }
  return background;
}

function contours(field, width, height, level) {
  const points = new Map();
  const neighbors = new Map();

  function crossing(a, b) {
    const key = Math.min(a, b) * 2 + Number(Math.abs(a - b) === width);
    if (!points.has(key)) {
      const ratio = (level - field[a]) / (field[b] - field[a]);
      const x = a % width;
      const y = Math.floor(a / width);
      points.set(key, [x + (b % width - x) * ratio, y + (Math.floor(b / width) - y) * ratio]);
      neighbors.set(key, []);
    }
    return key;
  }

  function connect(a, b) {
    neighbors.get(a).push(b);
    neighbors.get(b).push(a);
  }

  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const i = y * width + x;
      const corners = [i, i + 1, i + width + 1, i + width];
      const above = corners.map(index => field[index] >= level);
      const edges = [];
      for (let edge = 0; edge < 4; edge++) {
        const next = (edge + 1) % 4;
        if (above[edge] !== above[next]) edges.push(crossing(corners[edge], corners[next]));
      }
      if (edges.length === 2) connect(edges[0], edges[1]);
      if (edges.length === 4) {
        const centerAbove = corners.reduce((sum, index) => sum + field[index], 0) / 4 >= level;
        const offset = Number(centerAbove !== above[0]);
        connect(edges[offset], edges[(offset + 1) % 4]);
        connect(edges[(offset + 2) % 4], edges[(offset + 3) % 4]);
      }
    }
  }

  const visited = new Set();
  const lines = [];
  const starts = [...neighbors.keys()].sort((a, b) => neighbors.get(a).length - neighbors.get(b).length);
  for (const start of starts) {
    if (visited.has(start)) continue;
    const line = [];
    let previous;
    let current = start;
    do {
      visited.add(current);
      line.push(points.get(current));
      const next = neighbors.get(current).find(key => key !== previous);
      previous = current;
      current = next;
    } while (current !== undefined && !visited.has(current));
    if (current === start) line.push(line[0]);
    lines.push(line);
  }
  return lines;
}

function distance([x, y], [a, b]) {
  return Math.hypot(x - a, y - b);
}

function simplify(points, tolerance) {
  const [x, y] = points[0];
  const [endX, endY] = points.at(-1);
  const dx = endX - x;
  const dy = endY - y;
  const lengthSquared = dx * dx + dy * dy;
  let split = 0;
  let farthest = tolerance;
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i];
    const projection = lengthSquared ? ((px - x) * dx + (py - y) * dy) / lengthSquared : 0;
    const t = Math.min(1, Math.max(0, projection));
    const error = distance(points[i], [x + dx * t, y + dy * t]);
    if (error > farthest) {
      farthest = error;
      split = i;
    }
  }
  if (!split) return [points[0], points.at(-1)];
  return [...simplify(points.slice(0, split + 1), tolerance).slice(0, -1),
    ...simplify(points.slice(split), tolerance)];
}

function asPath(points) {
  const pair = point => point.map(number => number.toFixed(1)).join(' ');
  const closed = points[0] === points.at(-1);
  if (!closed && points[0][1] > points.at(-1)[1]) points = points.toReversed();
  if (closed) points = points.slice(0, -1);
  const midpoint = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let path = `M${pair(closed ? midpoint(points.at(-1), points[0]) : points[0])}`;
  for (let i = closed ? 0 : 1; i < points.length - Number(!closed); i++) {
    path += `Q${pair(points[i])} ${pair(midpoint(points[i], points[(i + 1) % points.length]))}`;
  }
  return path + (closed ? 'Z' : `L${pair(points.at(-1))}`);
}

export async function tracePortrait(filename) {
  const { data, info: { width, height } } = await sharp(filename).autoOrient()
    .resize({ width: 360 }).toColourspace('srgb').ensureAlpha()
    .raw().toBuffer({ resolveWithObject: true });
  const transparent = data.some((value, offset) => offset % 4 === 3 && value < 128);
  const background = transparent ? null : whiteBackground(data, width, height);
  const mask = Uint8Array.from({ length: width * height }, (_, index) =>
    transparent ? Number(data[index * 4 + 3] >= 128) : 1 - background[index]);

  const smoothed = await sharp(data, { raw: { width, height, channels: 4 } })
    .removeAlpha().blur(1.15).raw().toBuffer();
  const brightness = new Float32Array(mask.length);
  const redness = new Float32Array(mask.length);
  for (let i = 0; i < mask.length; i++) {
    const offset = i * 3;
    const [r, g, b] = smoothed.subarray(offset, offset + 3);
    const interior = i >= width * 2 && i < mask.length - width * 2
      && i % width > 1 && i % width < width - 2
      && mask[i] && mask[i - 2] && mask[i + 2] && mask[i - width * 2] && mask[i + width * 2];
    brightness[i] = interior ? (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255 : 1;
    redness[i] = interior ? (r - g) / 255 : 0;
  }

  function collect(field, threshold, minimum, kind, limit) {
    return contours(field, width, height, threshold)
      .map(points => ({
        points, kind,
        length: points.slice(1).reduce((sum, point, index) => sum + distance(point, points[index]), 0),
      }))
      .filter(({ length }) => length >= minimum)
      .sort((a, b) => b.length - a.length).slice(0, limit);
  }

  const lines = [
    ...collect(mask, 0.5, 45, 'outline', 3),
    ...collect(brightness, 0.36, 16, 'feature', 16),
    ...collect(redness, 0.30, 12, 'lip', 3),
  ];
  return {
    width, height,
    paths: lines.map(({ points, kind }) => ({
      kind, y: Math.min(...points.map(([, y]) => y)),
      path: asPath(simplify(points, kind === 'outline' ? 1.7 : 1.35)),
    })).sort((a, b) => a.y - b.y),
  };
}
