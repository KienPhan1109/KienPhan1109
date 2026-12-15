import fs from "node:fs";
import path from "node:path";

const USERNAME = process.env.GITHUB_USERNAME || "KienPhan1109";
const TOKEN = process.env.GITHUB_TOKEN || "";
const OUT_DIR = process.env.OUT_DIR || path.resolve(process.cwd(), "dist");

const START_LEN = 3;
const MAX_LEN = 26;
const CELL = 12;
const GAP = 3;
const STEP = CELL + GAP;
const PAD_X = 24;
const PAD_TOP = 38;
const PAD_BOTTOM = 36;

// ============================================================================
// 1. Fetch real GitHub contribution calendar (GraphQL with Token, or public HTML)
// ============================================================================
async function fetchContributionsGraphQL(username, token) {
  const query = `
    query($login: String!) {
      user(login: $login) {
        contributionsCollection {
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                contributionCount
                contributionLevel
                date
                weekday
              }
            }
          }
        }
      }
    }
  `;

  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "growing-snake-generator",
    },
    body: JSON.stringify({ query, variables: { login: username } }),
  });

  if (!res.ok) {
    throw new Error(`GraphQL HTTP ${res.status}`);
  }

  const json = await res.json();
  const cal = json?.data?.user?.contributionsCollection?.contributionCalendar;
  if (!cal) {
    throw new Error(`No contributionCalendar returned for ${username}`);
  }

  const levelMap = {
    NONE: 0,
    FIRST_QUARTILE: 1,
    SECOND_QUARTILE: 2,
    THIRD_QUARTILE: 3,
    FOURTH_QUARTILE: 4,
  };

  const cols = cal.weeks.length;
  const grid = Array.from({ length: cols }, () => Array(7).fill(0));
  cal.weeks.forEach((w, x) => {
    w.contributionDays.forEach((d) => {
      if (d.weekday >= 0 && d.weekday < 7) {
        grid[x][d.weekday] = levelMap[d.contributionLevel] ?? 0;
      }
    });
  });

  return { grid, cols, totalContributions: cal.totalContributions };
}

async function fetchContributionsPublicHTML(username) {
  const res = await fetch(`https://github.com/users/${encodeURIComponent(username)}/contributions`, {
    headers: { "User-Agent": "growing-snake-generator" },
  });
  if (!res.ok) {
    throw new Error(`Public contributions HTTP ${res.status}`);
  }
  const html = await res.text();
  const cellRegex = /data-date="(\d{4}-\d{2}-\d{2})"[^>]*data-level="([0-4])"/g;
  const cells = [];
  let match;
  while ((match = cellRegex.exec(html)) !== null) {
    cells.push({ date: match[1], level: Number(match[2]) });
  }
  if (cells.length === 0) {
    throw new Error("Could not parse contribution cells from public HTML");
  }
  cells.sort((a, b) => a.date.localeCompare(b.date));

  const firstDate = new Date(`${cells[0].date}T00:00:00Z`);
  const startOffset = firstDate.getUTCDay();
  const totalSlots = startOffset + cells.length;
  const cols = Math.ceil(totalSlots / 7);
  const grid = Array.from({ length: cols }, () => Array(7).fill(0));

  let activeDays = 0;
  cells.forEach((c, idx) => {
    const slot = startOffset + idx;
    const x = Math.floor(slot / 7);
    const y = slot % 7;
    grid[x][y] = c.level;
    if (c.level > 0) activeDays += 1;
  });

  return { grid, cols, totalContributions: activeDays };
}

async function getContributionData() {
  if (TOKEN) {
    try {
      return await fetchContributionsGraphQL(USERNAME, TOKEN);
    } catch (err) {
      console.warn(`[snake] GraphQL failed (${err.message}), falling back to public page.`);
    }
  }
  return await fetchContributionsPublicHTML(USERNAME);
}

// ============================================================================
// 2. Growing Snake Pathfinding (BFS + Safe Unwind + Dynamic Length Growth)
// ============================================================================
const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

function keyOf(x, y) {
  return `${x},${y}`;
}

function bfsShortestPath(cols, rows, start, isGoal, blockedSet) {
  const queue = [start];
  const parent = new Map();
  const visited = new Set([keyOf(start.x, start.y)]);

  while (queue.length > 0) {
    const cur = queue.shift();
    if (isGoal(cur.x, cur.y)) {
      const path = [];
      let node = cur;
      while (node && !(node.x === start.x && node.y === start.y)) {
        path.push(node);
        node = parent.get(keyOf(node.x, node.y));
      }
      path.reverse();
      return path;
    }

    for (const [dx, dy] of DIRS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const k = keyOf(nx, ny);
      if (visited.has(k) || blockedSet.has(k)) continue;
      visited.add(k);
      parent.set(k, cur);
      queue.push({ x: nx, y: ny });
    }
  }
  return null;
}

function simulateGrowingSnake(grid, cols) {
  const rows = 7;
  const remaining = new Set();
  for (let x = 0; x < cols; x++) {
    for (let y = 0; y < rows; y++) {
      if (grid[x][y] > 0) remaining.add(keyOf(x, y));
    }
  }

  // Fallback demo trail if a brand new account has 0 public commits
  if (remaining.size === 0) {
    for (let x = 4; x < cols - 4; x += 3) {
      const y = (x * 2) % rows;
      grid[x][y] = ((x + y) % 4) + 1;
      remaining.add(keyOf(x, y));
    }
  }

  // Initial snake at top-left, length = START_LEN
  const snake = [];
  for (let i = 0; i < START_LEN; i++) {
    snake.push({ x: Math.max(0, START_LEN - 1 - i), y: 0 });
  }

  const eatenAt = new Map(); // "x,y" -> tick index
  const frames = []; // frames[t] = array of { x, y } snapshot of current snake
  const bornAt = Array(MAX_LEN).fill(Infinity);
  for (let i = 0; i < START_LEN; i++) bornAt[i] = 0;

  let curLen = START_LEN;
  let eatenCount = 0;
  const maxSteps = Math.min(950, cols * rows * 3);

  function recordFrame() {
    frames.push(snake.map((s) => ({ x: s.x, y: s.y })));
  }

  // Check if initial head is already on a colored cell
  const headKey0 = keyOf(snake[0].x, snake[0].y);
  if (remaining.has(headKey0)) {
    remaining.delete(headKey0);
    eatenAt.set(headKey0, 0);
    eatenCount += 1;
  }
  recordFrame();

  for (let step = 1; step <= maxSteps && remaining.size > 0; step++) {
    const head = snake[0];
    // Body except tail is blocked (tail vacates unless we grow, so keep small safety margin)
    const blocked = new Set();
    for (let i = 0; i < snake.length - 1; i++) {
      blocked.add(keyOf(snake[i].x, snake[i].y));
    }

    // 1. Try shortest safe path to nearest uneaten commit cell
    let pathToTarget = bfsShortestPath(
      cols,
      rows,
      head,
      (x, y) => remaining.has(keyOf(x, y)),
      blocked
    );

    let nextCell = null;
    if (pathToTarget && pathToTarget.length > 0) {
      nextCell = pathToTarget[0];
    } else {
      // 2. Safe unwind step: move to valid adjacent cell with most free neighbors
      let bestScore = -1;
      for (const [dx, dy] of DIRS) {
        const nx = head.x + dx;
        const ny = head.y + dy;
        if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
        const k = keyOf(nx, ny);
        if (blocked.has(k)) continue;
        let freeNeighbors = 0;
        for (const [ddx, ddy] of DIRS) {
          const ax = nx + ddx;
          const ay = ny + ddy;
          if (ax >= 0 && ax < cols && ay >= 0 && ay < rows && !blocked.has(keyOf(ax, ay))) {
            freeNeighbors++;
          }
        }
        if (freeNeighbors > bestScore) {
          bestScore = freeNeighbors;
          nextCell = { x: nx, y: ny };
        }
      }
    }

    // 3. Final graceful fallback if completely boxed in: allow gliding directly to nearest target
    if (!nextCell) {
      const relaxedPath = bfsShortestPath(
        cols,
        rows,
        head,
        (x, y) => remaining.has(keyOf(x, y)),
        new Set()
      );
      if (!relaxedPath || relaxedPath.length === 0) break;
      nextCell = relaxedPath[0];
    }

    const nk = keyOf(nextCell.x, nextCell.y);
    const ate = remaining.has(nk);

    snake.unshift({ x: nextCell.x, y: nextCell.y });
    if (ate) {
      remaining.delete(nk);
      eatenAt.set(nk, step);
      eatenCount += 1;
      if (curLen < MAX_LEN) {
        bornAt[curLen] = step;
        curLen += 1;
      } else {
        snake.pop();
      }
    } else {
      snake.pop();
    }

    recordFrame();
  }

  // Add a brief 6-frame glide-out pause at the end so the final length is admired
  const lastFrame = frames[frames.length - 1];
  for (let i = 0; i < 6; i++) {
    frames.push(lastFrame.map((s) => ({ x: s.x, y: s.y })));
  }

  return { frames, eatenAt, bornAt, finalLen: curLen, eatenCount };
}

// ============================================================================
// 3. Optimize CSS Keyframes (Corner Compression for 60fps & Compact SVG)
// ============================================================================
function buildSegmentKeyframes(segIndex, frames, bornAt) {
  const totalTicks = frames.length - 1;
  const birth = bornAt[segIndex];
  if (birth >= totalTicks) return null;

  // Build full position timeline for this segment
  const pts = [];
  for (let t = 0; t <= totalTicks; t++) {
    const f = frames[t];
    const p = segIndex < f.length ? f[segIndex] : f[f.length - 1];
    const visible = t >= birth ? 1 : 0;
    pts.push({ t, x: p.x, y: p.y, visible });
  }

  // Keep only points where velocity/direction or visibility changes (corner compression)
  const keyPts = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const cur = pts[i];
    const next = pts[i + 1];

    const visChanged = cur.visible !== prev.visible || cur.visible !== next.visible;
    const dx1 = cur.x - prev.x;
    const dy1 = cur.y - prev.y;
    const dx2 = next.x - cur.x;
    const dy2 = next.y - cur.y;
    const dirChanged = dx1 !== dx2 || dy1 !== dy2;

    if (visChanged || dirChanged) {
      keyPts.push(cur);
    }
  }
  keyPts.push(pts[pts.length - 1]);

  const rules = keyPts
    .map((p) => {
      const pct = ((p.t / totalTicks) * 100).toFixed(3);
      const px = PAD_X + p.x * STEP;
      const py = PAD_TOP + p.y * STEP;
      return `${pct}%{transform:translate(${px}px,${py}px);opacity:${p.visible}}`;
    })
    .join("");

  return `@keyframes s${segIndex}{${rules}}`;
}

function interpolateHex(hexA, hexB, t) {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
}

// ============================================================================
// 4. Render Vercel Monochrome SVG (Dark & Light Themes)
// ============================================================================
const THEMES = {
  dark: {
    bg: "#09090B",
    border: "#27272A",
    topRim: "#FAFAFA",
    textPrimary: "#E4E4E7",
    textMuted: "#71717A",
    levels: ["#16161B", "#3F3F46", "#71717A", "#A1A1AA", "#FAFAFA"],
    snakeHead: "#FFFFFF",
    snakeTail: "#52525B",
    headEye: "#09090B",
    progressTrack: "#18181B",
    progressFill: "#FAFAFA",
    headGlow: "rgba(255,255,255,0.45)",
  },
  light: {
    bg: "#FFFFFF",
    border: "#E4E4E7",
    topRim: "#18181B",
    textPrimary: "#18181B",
    textMuted: "#71717A",
    levels: ["#F4F4F5", "#D4D4D8", "#A1A1AA", "#52525B", "#09090B"],
    snakeHead: "#09090B",
    snakeTail: "#A1A1AA",
    headEye: "#FFFFFF",
    progressTrack: "#F4F4F5",
    progressFill: "#09090B",
    headGlow: "rgba(9,9,11,0.22)",
  },
};

function renderSVG(themeName, grid, cols, sim) {
  const th = THEMES[themeName];
  const rows = 7;
  const gridW = cols * STEP - GAP;
  const gridH = rows * STEP - GAP;
  const width = gridW + PAD_X * 2;
  const height = PAD_TOP + gridH + PAD_BOTTOM;

  const totalTicks = sim.frames.length - 1;
  const durationSec = Math.max(12, Math.min(34, (totalTicks * 0.095))).toFixed(1);

  const cssParts = [
    `.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace}`,
    `@keyframes prog{0%{transform:scaleX(0)}96%{transform:scaleX(1)}100%{transform:scaleX(1)}}`,
    `.prog-bar{transform-origin:${PAD_X}px 0;animation:prog ${durationSec}s linear infinite}`,
  ];

  // Cell rects & eat animations
  const cellEls = [];
  let cellId = 0;
  for (let x = 0; x < cols; x++) {
    for (let y = 0; y < rows; y++) {
      const lv = grid[x][y];
      const cx = PAD_X + x * STEP;
      const cy = PAD_TOP + y * STEP;
      const k = keyOf(x, y);
      const eatTick = sim.eatenAt.get(k);

      if (lv > 0 && eatTick !== undefined) {
        const id = `c${cellId++}`;
        const pBefore = Math.max(0, ((eatTick - 0.3) / totalTicks) * 100).toFixed(3);
        const pAt = Math.min(99.5, ((eatTick + 0.2) / totalTicks) * 100).toFixed(3);
        cssParts.push(
          `@keyframes ${id}{0%,${pBefore}%{fill:${th.levels[lv]}}` +
            `${pAt}%,97.5%{fill:${th.levels[0]}}100%{fill:${th.levels[lv]}}}`
        );
        cellEls.push(
          `<rect x="${cx}" y="${cy}" width="${CELL}" height="${CELL}" rx="2.5" fill="${th.levels[lv]}" style="animation:${id} ${durationSec}s linear infinite"/>`
        );
      } else {
        cellEls.push(
          `<rect x="${cx}" y="${cy}" width="${CELL}" height="${CELL}" rx="2.5" fill="${th.levels[lv]}"/>`
        );
      }
    }
  }

  // Snake segments (draw tail-to-head so head always sits crisply on top)
  const segEls = [];
  for (let i = sim.finalLen - 1; i >= 0; i--) {
    const kf = buildSegmentKeyframes(i, sim.frames, sim.bornAt);
    if (!kf) continue;
    cssParts.push(kf);

    const ratio = sim.finalLen > 1 ? i / (sim.finalLen - 1) : 0;
    const color = interpolateHex(th.snakeHead, th.snakeTail, ratio);
    const size = i === 0 ? CELL : Math.max(6.4, CELL - ratio * 4.8);
    const offset = ((CELL - size) / 2).toFixed(2);
    const radius = (size * 0.32).toFixed(2);

    if (i === 0) {
      segEls.push(
        `<g style="animation:s0 ${durationSec}s linear infinite">` +
          `<rect x="-1" y="-1" width="${CELL + 2}" height="${CELL + 2}" rx="4" fill="${th.headGlow}"/>` +
          `<rect x="0" y="0" width="${CELL}" height="${CELL}" rx="3.5" fill="${color}"/>` +
          `<circle cx="4.2" cy="4.4" r="1.15" fill="${th.headEye}"/>` +
          `<circle cx="7.8" cy="4.4" r="1.15" fill="${th.headEye}"/>` +
        `</g>`
      );
    } else {
      segEls.push(
        `<rect x="${offset}" y="${offset}" width="${size.toFixed(2)}" height="${size.toFixed(2)}" rx="${radius}" fill="${color}" style="animation:s${i} ${durationSec}s linear infinite"/>`
      );
    }
  }

  const footerY = PAD_TOP + gridH + 22;
  const legendStartX = width - PAD_X - 118;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">
  <defs>
    <linearGradient id="rim" x1="0" y1="0" x2="${width}" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${th.border}" stop-opacity="0.2"/>
      <stop offset="50%" stop-color="${th.topRim}" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="${th.border}" stop-opacity="0.2"/>
    </linearGradient>
    <style>${cssParts.join("")}</style>
  </defs>

  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="${th.bg}" stroke="${th.border}" stroke-width="1"/>
  <line x1="12" y1="0.75" x2="${width - 12}" y2="0.75" stroke="url(#rim)" stroke-width="1"/>

  <!-- Header metadata -->
  <text x="${PAD_X}" y="23" class="mono" font-size="10" font-weight="600" letter-spacing="0.06em" fill="${th.textPrimary}">GROWING SNAKE · VERCEL MONOCHROME</text>
  <text x="${width - PAD_X}" y="23" text-anchor="end" class="mono" font-size="10" fill="${th.textMuted}">len ${START_LEN} → ${sim.finalLen} · ${sim.eatenCount} active days</text>

  <!-- Contribution grid -->
  <g>${cellEls.join("")}</g>

  <!-- Growing animated snake -->
  <g>${segEls.join("")}</g>

  <!-- Footer progress bar & monochrome legend -->
  <rect x="${PAD_X}" y="${footerY - 6}" width="180" height="3" rx="1.5" fill="${th.progressTrack}"/>
  <rect class="prog-bar" x="${PAD_X}" y="${footerY - 6}" width="180" height="3" rx="1.5" fill="${th.progressFill}"/>
  <text x="${PAD_X + 190}" y="${footerY - 1.5}" class="mono" font-size="9.5" fill="${th.textMuted}">@${USERNAME}</text>

  <text x="${legendStartX - 8}" y="${footerY - 1.5}" text-anchor="end" class="mono" font-size="9.5" fill="${th.textMuted}">Less</text>
  ${th.levels
    .map(
      (c, idx) =>
        `<rect x="${legendStartX + idx * 14}" y="${footerY - 10}" width="10" height="10" rx="2" fill="${c}" stroke="${th.border}" stroke-width="0.5"/>`
    )
    .join("")}
  <text x="${legendStartX + 76}" y="${footerY - 1.5}" class="mono" font-size="9.5" fill="${th.textMuted}">More</text>
</svg>
`;
}

// ============================================================================
// 5. Main Execution
// ============================================================================
async function main() {
  console.log(`[snake] Fetching contributions for @${USERNAME}...`);
  const { grid, cols } = await getContributionData();
  const sim = simulateGrowingSnake(grid, cols);

  fs.mkdirSync(OUT_DIR, { recursive: true });

  const darkSvg = renderSVG("dark", grid, cols, sim);
  const lightSvg = renderSVG("light", grid, cols, sim);

  const darkPath = path.join(OUT_DIR, "github-snake-dark.svg");
  const lightPath = path.join(OUT_DIR, "github-snake-light.svg");

  fs.writeFileSync(darkPath, darkSvg, "utf-8");
  fs.writeFileSync(lightPath, lightSvg, "utf-8");

  console.log(
    `[snake] Generated growing snake (${START_LEN} -> ${sim.finalLen} segments, ${sim.eatenCount} active days, ${sim.frames.length} ticks):`
  );
  console.log(`  - ${darkPath} (${(darkSvg.length / 1024).toFixed(1)} kB)`);
  console.log(`  - ${lightPath} (${(lightSvg.length / 1024).toFixed(1)} kB)`);
}

main().catch((err) => {
  console.error("[snake] Fatal error:", err);
  process.exit(1);
});
