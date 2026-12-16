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
const PAD_X = 28;

const LANG_COLORS = {
  Java: "#F59E0B",
  TypeScript: "#38BDF8",
  JavaScript: "#FACC15",
  Python: "#60A5FA",
  Go: "#22D3EE",
  HTML: "#FB7185",
  CSS: "#A78BFA",
  C: "#94A3B8",
  Shell: "#4ADE80",
};

function authHeaders() {
  const h = { "User-Agent": "github-dashboard-generator" };
  if (TOKEN) h.Authorization = `Bearer ${TOKEN}`;
  return h;
}

// ============================================================================
// 1. Fetch Contributions (GraphQL with Token, or Public HTML fallback)
// ============================================================================
async function fetchContributionsGraphQL(username) {
  const query = `
    query($login: String!) {
      user(login: $login) {
        contributionsCollection {
          contributionYears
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
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { login: username } }),
  });
  if (!res.ok) throw new Error(`GraphQL HTTP ${res.status}`);
  const json = await res.json();
  const coll = json?.data?.user?.contributionsCollection;
  if (!coll) throw new Error("No contributionsCollection returned");

  const levelMap = {
    NONE: 0,
    FIRST_QUARTILE: 1,
    SECOND_QUARTILE: 2,
    THIRD_QUARTILE: 3,
    FOURTH_QUARTILE: 4,
  };

  const cal = coll.contributionCalendar;
  const cols = cal.weeks.length;
  const grid = Array.from({ length: cols }, () => Array(7).fill(0));
  const days = [];

  cal.weeks.forEach((w, x) => {
    w.contributionDays.forEach((d) => {
      if (d.weekday >= 0 && d.weekday < 7) {
        grid[x][d.weekday] = levelMap[d.contributionLevel] ?? 0;
      }
      days.push({ date: d.date, count: d.contributionCount });
    });
  });

  // Lifetime total across all contribution years
  const years = coll.contributionYears || [];
  let allTimeTotal = cal.totalContributions;
  if (years.length > 1) {
    let sum = 0;
    for (const y of years) {
      const yQuery = `
        query($login: String!, $from: DateTime!, $to: DateTime!) {
          user(login: $login) {
            contributionsCollection(from: $from, to: $to) {
              contributionCalendar { totalContributions }
            }
          }
        }
      `;
      const yrRes = await fetch("https://api.github.com/graphql", {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          query: yQuery,
          variables: { login: username, from: `${y}-01-01T00:00:00Z`, to: `${y}-12-31T23:59:59Z` },
        }),
      });
      if (yrRes.ok) {
        const yrJson = await yrRes.json();
        sum += yrJson?.data?.user?.contributionsCollection?.contributionCalendar?.totalContributions || 0;
      }
    }
    if (sum > 0) allTimeTotal = sum;
  }

  return { grid, cols, days, totalContributions: allTimeTotal };
}

async function fetchContributionsPublicHTML(username) {
  const res = await fetch(`https://github.com/users/${encodeURIComponent(username)}/contributions`, {
    headers: { "User-Agent": "github-dashboard-generator" },
  });
  if (!res.ok) throw new Error(`Public HTML HTTP ${res.status}`);
  const html = await res.text();

  const totalMatch = html.match(/([\d,]+)\s+contributions?\s+in\s+the\s+last\s+year/i);
  const yearTotal = totalMatch ? Number(totalMatch[1].replace(/,/g, "")) : 0;

  const cellRegex = /data-date="(\d{4}-\d{2}-\d{2})"[^>]*data-level="([0-4])"/g;
  const cells = [];
  let m;
  while ((m = cellRegex.exec(html)) !== null) {
    cells.push({ date: m[1], level: Number(m[2]) });
  }
  cells.sort((a, b) => a.date.localeCompare(b.date));

  const firstDate = new Date(`${cells[0].date}T00:00:00Z`);
  const startOffset = firstDate.getUTCDay();
  const cols = Math.ceil((startOffset + cells.length) / 7);
  const grid = Array.from({ length: cols }, () => Array(7).fill(0));
  const days = [];

  cells.forEach((c, idx) => {
    const slot = startOffset + idx;
    grid[Math.floor(slot / 7)][slot % 7] = c.level;
    days.push({ date: c.date, count: c.level > 0 ? c.level : 0 });
  });

  return { grid, cols, days, totalContributions: yearTotal || days.reduce((s, d) => s + d.count, 0) };
}

function computeStreaks(days) {
  const activeDays = days.filter((d) => d.count > 0).length;
  let longest = 0, longestStart = "", longestEnd = "";
  let cur = 0, curStart = "";

  for (const d of days) {
    if (d.count > 0) {
      if (cur === 0) curStart = d.date;
      cur += 1;
      if (cur > longest) {
        longest = cur;
        longestStart = curStart;
        longestEnd = d.date;
      }
    } else {
      cur = 0;
    }
  }

  let currentStreak = 0, currentStart = "", currentEnd = "";
  if (days.length > 0) {
    let idx = days.length - 1;
    if (days[idx].count === 0 && idx > 0 && days[idx - 1].count > 0) idx -= 1;
    if (days[idx].count > 0) {
      currentEnd = days[idx].date;
      while (idx >= 0 && days[idx].count > 0) {
        currentStreak += 1;
        currentStart = days[idx].date;
        idx -= 1;
      }
    }
  }

  return { activeDays, longest, longestStart, longestEnd, currentStreak, currentStart, currentEnd };
}

function fmtShortDate(iso) {
  if (!iso) return "—";
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const [, mm, dd] = iso.split("-");
  return `${months[Number(mm) - 1]} ${Number(dd)}`;
}

async function fetchTopLanguages(username) {
  const res = await fetch(
    `https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&type=owner`,
    { headers: authHeaders() }
  );
  if (!res.ok) return [];
  const repos = await res.json();
  const langBytes = new Map();

  for (const repo of repos) {
    if (repo.fork || repo.private) continue;
    try {
      const lr = await fetch(repo.languages_url, { headers: authHeaders() });
      if (!lr.ok) continue;
      const map = await lr.json();
      for (const [lang, bytes] of Object.entries(map)) {
        langBytes.set(lang, (langBytes.get(lang) || 0) + bytes);
      }
    } catch {
      // skip
    }
  }

  const total = [...langBytes.values()].reduce((a, b) => a + b, 0);
  if (total === 0) return [];
  return [...langBytes.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, bytes]) => ({
      name,
      pct: Number(((bytes / total) * 100).toFixed(1)),
      color: LANG_COLORS[name] || "#818CF8",
    }));
}

// ============================================================================
// 2. Growing Snake Simulation
// ============================================================================
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const keyOf = (x, y) => `${x},${y}`;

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
      const nx = cur.x + dx, ny = cur.y + dy;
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

  const snake = [];
  for (let i = 0; i < START_LEN; i++) snake.push({ x: Math.max(0, START_LEN - 1 - i), y: 0 });

  const eatenAt = new Map();
  const frames = [];
  const bornAt = Array(MAX_LEN).fill(Infinity);
  for (let i = 0; i < START_LEN; i++) bornAt[i] = 0;

  let curLen = START_LEN;
  let eatenCount = 0;
  const maxSteps = Math.min(950, cols * rows * 3);

  const recordFrame = () => frames.push(snake.map((s) => ({ x: s.x, y: s.y })));
  const hk0 = keyOf(snake[0].x, snake[0].y);
  if (remaining.has(hk0)) {
    remaining.delete(hk0);
    eatenAt.set(hk0, 0);
    eatenCount += 1;
  }
  recordFrame();

  for (let step = 1; step <= maxSteps && remaining.size > 0; step++) {
    const head = snake[0];
    const blocked = new Set();
    for (let i = 0; i < snake.length - 1; i++) blocked.add(keyOf(snake[i].x, snake[i].y));

    let pathToTarget = bfsShortestPath(cols, rows, head, (x, y) => remaining.has(keyOf(x, y)), blocked);
    let nextCell = pathToTarget && pathToTarget.length > 0 ? pathToTarget[0] : null;

    if (!nextCell) {
      let bestScore = -1;
      for (const [dx, dy] of DIRS) {
        const nx = head.x + dx, ny = head.y + dy;
        if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
        const k = keyOf(nx, ny);
        if (blocked.has(k)) continue;
        let free = 0;
        for (const [ddx, ddy] of DIRS) {
          const ax = nx + ddx, ay = ny + ddy;
          if (ax >= 0 && ax < cols && ay >= 0 && ay < rows && !blocked.has(keyOf(ax, ay))) free++;
        }
        if (free > bestScore) {
          bestScore = free;
          nextCell = { x: nx, y: ny };
        }
      }
    }

    if (!nextCell) {
      const relaxed = bfsShortestPath(cols, rows, head, (x, y) => remaining.has(keyOf(x, y)), new Set());
      if (!relaxed || relaxed.length === 0) break;
      nextCell = relaxed[0];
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

  const lastFrame = frames[frames.length - 1];
  for (let i = 0; i < 6; i++) frames.push(lastFrame.map((s) => ({ x: s.x, y: s.y })));
  return { frames, eatenAt, bornAt, finalLen: curLen, eatenCount };
}

function buildSegmentKeyframes(segIndex, frames, bornAt, originX, originY) {
  const totalTicks = frames.length - 1;
  const birth = bornAt[segIndex];
  if (birth >= totalTicks) return null;

  const pts = [];
  for (let t = 0; t <= totalTicks; t++) {
    const f = frames[t];
    const p = segIndex < f.length ? f[segIndex] : f[f.length - 1];
    pts.push({ t, x: p.x, y: p.y, visible: t >= birth ? 1 : 0 });
  }

  const keyPts = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1], cur = pts[i], next = pts[i + 1];
    const visChanged = cur.visible !== prev.visible || cur.visible !== next.visible;
    const dirChanged = (cur.x - prev.x) !== (next.x - cur.x) || (cur.y - prev.y) !== (next.y - cur.y);
    if (visChanged || dirChanged) keyPts.push(cur);
  }
  keyPts.push(pts[pts.length - 1]);

  const rules = keyPts
    .map((p) => {
      const pct = ((p.t / totalTicks) * 100).toFixed(3);
      const px = (originX + p.x * STEP).toFixed(1);
      const py = (originY + p.y * STEP).toFixed(1);
      return `${pct}%{transform:translate(${px}px,${py}px);opacity:${p.visible}}`;
    })
    .join("");
  return `@keyframes s${segIndex}{${rules}}`;
}

function interpolateHex(hexA, hexB, t) {
  const a = parseInt(hexA.slice(1), 16), b = parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t);
  const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t);
  const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * t);
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
}

// ============================================================================
// 3. Render Unified Master Dashboard SVG (Analytics + Languages + Snake)
// ============================================================================
const THEMES = {
  dark: {
    bg: "#09090B",
    border: "#27272A",
    divider: "#1F222A",
    topRim: "#4ADE80",
    textPrimary: "#FAFAFA",
    textSecondary: "#D4D4D8",
    textMuted: "#8B949E",
    accent: "#4ADE80",
    ringTrack: "#1F242D",
    levels: ["#1B1F27", "#166534", "#22C55E", "#4ADE80", "#86EFAC"],
    snakeHead: "#FFFFFF",
    snakeTail: "#D4D4D8",
    headEye: "#09090B",
    progressTrack: "#1F242D",
    progressFill: "#4ADE80",
    headGlow: "rgba(255,255,255,0.75)",
  },
  light: {
    bg: "#FFFFFF",
    border: "#E4E4E7",
    divider: "#E4E4E7",
    topRim: "#16A34A",
    textPrimary: "#09090B",
    textSecondary: "#27272A",
    textMuted: "#71717A",
    accent: "#16A34A",
    ringTrack: "#E4E4E7",
    levels: ["#EBEDF0", "#86EFAC", "#4ADE80", "#22C55E", "#15803D"],
    snakeHead: "#09090B",
    snakeTail: "#52525B",
    headEye: "#FFFFFF",
    progressTrack: "#E4E4E7",
    progressFill: "#16A34A",
    headGlow: "rgba(9,9,11,0.25)",
  },
};

function renderUnifiedDashboard(themeName, grid, cols, sim, data) {
  const th = THEMES[themeName];
  const rows = 7;
  const gridW = cols * STEP - GAP; // ~792px for 53 cols
  const gridH = rows * STEP - GAP; // 102px
  const width = Math.max(850, gridW + PAD_X * 2);
  const gridOriginX = (width - gridW) / 2;

  // Vertical layout coordinates
  const kpiDivTop = 26;
  const kpiDivBot = 104;
  const hr1Y = 122;
  const langTitleY = 144;
  const barY = 155;
  const barH = 8;
  const langLegendY = 186;
  const hr2Y = 206;
  const snakeTitleY = 228;
  const gridOriginY = 240;
  const footerY = gridOriginY + gridH + 22;
  const height = footerY + 14;

  const { totalContributions, streaks, languages } = data;
  const totalFormatted = totalContributions.toLocaleString("en-US");
  const curRange = streaks.currentStreak > 0 ? `${fmtShortDate(streaks.currentStart)} – ${fmtShortDate(streaks.currentEnd)}` : "No active streak";
  const longRange = streaks.longest > 0 ? `${fmtShortDate(streaks.longestStart)} – ${fmtShortDate(streaks.longestEnd)}` : "—";

  // 4 equal column centers
  const colW = width / 4;
  const cx1 = colW * 0.5;
  const cx2 = colW * 1.5;
  const cx3 = colW * 2.5;
  const cx4 = colW * 3.5;

  // Language bar
  const barX = PAD_X;
  const barW = width - PAD_X * 2;
  let accX = barX;
  const barSegments = languages.map((l, idx) => {
    const segW = idx === languages.length - 1 ? Math.max(0, barX + barW - accX) : (l.pct / 100) * barW;
    const el = `<rect x="${accX.toFixed(1)}" y="${barY}" width="${Math.max(2, segW).toFixed(1)}" height="${barH}" fill="${l.color}"/>`;
    accX += segW;
    return el;
  });

  const langStep = languages.length > 0 ? barW / languages.length : barW;
  const langLegend = languages
    .map((l, i) => {
      const lx = barX + i * langStep;
      return `
        <circle cx="${(lx + 4).toFixed(1)}" cy="${langLegendY - 4}" r="4" fill="${l.color}"/>
        <text x="${(lx + 14).toFixed(1)}" y="${langLegendY}" class="sans" font-size="11.5" font-weight="600" fill="${th.textSecondary}">${l.name}</text>
        <text x="${(lx + 14 + l.name.length * 7.2 + 6).toFixed(1)}" y="${langLegendY}" class="mono" font-size="11" fill="${th.textMuted}">${l.pct}%</text>
      `;
    })
    .join("");

  // Snake CSS & elements
  const totalTicks = sim.frames.length - 1;
  const durationSec = Math.max(12, Math.min(34, totalTicks * 0.095)).toFixed(1);

  const cssParts = [
    `.sans{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}`,
    `.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace}`,
    `@keyframes prog{0%{transform:scaleX(0)}96%{transform:scaleX(1)}100%{transform:scaleX(1)}}`,
    `.prog-bar{transform-origin:${PAD_X}px 0;animation:prog ${durationSec}s linear infinite}`,
  ];

  const cellEls = [];
  let cellId = 0;
  for (let x = 0; x < cols; x++) {
    for (let y = 0; y < rows; y++) {
      const lv = grid[x][y];
      const cx = (gridOriginX + x * STEP).toFixed(1);
      const cy = (gridOriginY + y * STEP).toFixed(1);
      const eatTick = sim.eatenAt.get(keyOf(x, y));

      if (lv > 0 && eatTick !== undefined) {
        const id = `c${cellId++}`;
        const pBefore = Math.max(0, ((eatTick - 0.3) / totalTicks) * 100).toFixed(3);
        const pAt = Math.min(99.5, ((eatTick + 0.2) / totalTicks) * 100).toFixed(3);
        cssParts.push(
          `@keyframes ${id}{0%,${pBefore}%{fill:${th.levels[lv]}}${pAt}%,97.5%{fill:${th.levels[0]}}100%{fill:${th.levels[lv]}}}`
        );
        cellEls.push(
          `<rect x="${cx}" y="${cy}" width="${CELL}" height="${CELL}" rx="2.5" fill="${th.levels[lv]}" style="animation:${id} ${durationSec}s linear infinite"/>`
        );
      } else {
        cellEls.push(`<rect x="${cx}" y="${cy}" width="${CELL}" height="${CELL}" rx="2.5" fill="${th.levels[lv]}"/>`);
      }
    }
  }

  const segEls = [];
  for (let i = sim.finalLen - 1; i >= 0; i--) {
    const kf = buildSegmentKeyframes(i, sim.frames, sim.bornAt, gridOriginX, gridOriginY);
    if (!kf) continue;
    cssParts.push(kf);

    const ratio = sim.finalLen > 1 ? i / (sim.finalLen - 1) : 0;
    const color = interpolateHex(th.snakeHead, th.snakeTail, ratio);
    const size = i === 0 ? CELL : Math.max(7.2, CELL - ratio * 4.2);
    const offset = ((CELL - size) / 2).toFixed(2);
    const radius = (size * 0.32).toFixed(2);

    if (i === 0) {
      segEls.push(
        `<g style="animation:s0 ${durationSec}s linear infinite">` +
          `<rect x="-1.5" y="-1.5" width="${CELL + 3}" height="${CELL + 3}" rx="4.5" fill="${th.headGlow}"/>` +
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

  const legendStartX = width - PAD_X - 118;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">
  <defs>
    <linearGradient id="rim" x1="0" y1="0" x2="${width}" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${th.border}" stop-opacity="0.2"/>
      <stop offset="50%" stop-color="${th.topRim}" stop-opacity="0.65"/>
      <stop offset="100%" stop-color="${th.border}" stop-opacity="0.2"/>
    </linearGradient>
    <clipPath id="langBarClip">
      <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="4"/>
    </clipPath>
    <style>${cssParts.join("")}</style>
  </defs>

  <!-- Single Unified Card Background -->
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="${th.bg}" stroke="${th.border}" stroke-width="1"/>
  <line x1="12" y1="0.75" x2="${width - 12}" y2="0.75" stroke="url(#rim)" stroke-width="1"/>

  <!-- SECTION 1: 4 Equal-Height Aligned KPI Columns (all labels at y=83, subtitles at y=100) -->
  <!-- Col 1 -->
  <text x="${cx1}" y="54" text-anchor="middle" class="sans" font-size="30" font-weight="800" fill="${th.textPrimary}">${totalFormatted}</text>
  <text x="${cx1}" y="83" text-anchor="middle" class="sans" font-size="12" font-weight="600" fill="${th.textSecondary}">Total Contributions</text>
  <text x="${cx1}" y="100" text-anchor="middle" class="mono" font-size="10.5" fill="${th.textMuted}">@${USERNAME}</text>

  <line x1="${colW}" y1="${kpiDivTop}" x2="${colW}" y2="${kpiDivBot}" stroke="${th.divider}" stroke-width="1"/>

  <!-- Col 2: Current Streak (ring centered at y=45, radius 20 so bottom=65, matching label y=83!) -->
  <circle cx="${cx2}" cy="45" r="20" stroke="${th.ringTrack}" stroke-width="3.2"/>
  <circle cx="${cx2}" cy="45" r="20" stroke="${th.accent}" stroke-width="3.2" stroke-dasharray="104 126" stroke-linecap="round" transform="rotate(-90 ${cx2} 45)"/>
  <text x="${cx2}" y="52" text-anchor="middle" class="sans" font-size="20" font-weight="800" fill="${th.textPrimary}">${streaks.currentStreak}</text>
  <text x="${cx2}" y="83" text-anchor="middle" class="sans" font-size="12" font-weight="700" fill="${th.accent}">Current Streak</text>
  <text x="${cx2}" y="100" text-anchor="middle" class="mono" font-size="10.5" fill="${th.textMuted}">${curRange}</text>

  <line x1="${colW * 2}" y1="${kpiDivTop}" x2="${colW * 2}" y2="${kpiDivBot}" stroke="${th.divider}" stroke-width="1"/>

  <!-- Col 3 -->
  <text x="${cx3}" y="54" text-anchor="middle" class="sans" font-size="30" font-weight="800" fill="${th.textPrimary}">${streaks.longest}</text>
  <text x="${cx3}" y="83" text-anchor="middle" class="sans" font-size="12" font-weight="600" fill="${th.textSecondary}">Longest Streak</text>
  <text x="${cx3}" y="100" text-anchor="middle" class="mono" font-size="10.5" fill="${th.textMuted}">${longRange}</text>

  <line x1="${colW * 3}" y1="${kpiDivTop}" x2="${colW * 3}" y2="${kpiDivBot}" stroke="${th.divider}" stroke-width="1"/>

  <!-- Col 4 -->
  <text x="${cx4}" y="54" text-anchor="middle" class="sans" font-size="30" font-weight="800" fill="${th.accent}">${streaks.activeDays}</text>
  <text x="${cx4}" y="83" text-anchor="middle" class="sans" font-size="12" font-weight="600" fill="${th.textSecondary}">Active Days</text>
  <text x="${cx4}" y="100" text-anchor="middle" class="mono" font-size="10.5" fill="${th.textMuted}">Last 12 months</text>

  <!-- Divider 1 -->
  <line x1="${PAD_X}" y1="${hr1Y}" x2="${width - PAD_X}" y2="${hr1Y}" stroke="${th.divider}" stroke-width="1"/>

  <!-- SECTION 2: Most Used Languages -->
  <text x="${barX}" y="${langTitleY}" class="mono" font-size="10.5" font-weight="600" letter-spacing="0.06em" fill="${th.textMuted}">MOST USED LANGUAGES (PUBLIC REPOS)</text>
  <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="4" fill="${th.ringTrack}"/>
  <g clip-path="url(#langBarClip)">${barSegments.join("")}</g>
  <g>${langLegend}</g>

  <!-- Divider 2 -->
  <line x1="${PAD_X}" y1="${hr2Y}" x2="${width - PAD_X}" y2="${hr2Y}" stroke="${th.divider}" stroke-width="1"/>

  <!-- SECTION 3: Contribution Activity (Subtitle inside the same card) -->
  <text x="${PAD_X}" y="${snakeTitleY}" class="mono" font-size="10.5" font-weight="600" letter-spacing="0.06em" fill="${th.textMuted}">CONTRIBUTION ACTIVITY</text>
  <text x="${width - PAD_X}" y="${snakeTitleY}" text-anchor="end" class="mono" font-size="10" fill="${th.textMuted}">${sim.eatenCount} active days</text>

  <g>${cellEls.join("")}</g>
  <g>${segEls.join("")}</g>

  <!-- Footer progress bar & emerald legend -->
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

async function main() {
  console.log(`[dashboard] Fetching contributions & languages for @${USERNAME}...`);
  let contrib;
  if (TOKEN) {
    try {
      contrib = await fetchContributionsGraphQL(USERNAME);
    } catch (err) {
      console.warn(`[dashboard] GraphQL failed (${err.message}), using public HTML.`);
      contrib = await fetchContributionsPublicHTML(USERNAME);
    }
  } else {
    contrib = await fetchContributionsPublicHTML(USERNAME);
  }

  const streaks = computeStreaks(contrib.days);
  const languages = await fetchTopLanguages(USERNAME);
  const sim = simulateGrowingSnake(contrib.grid, contrib.cols);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const darkSvg = renderUnifiedDashboard("dark", contrib.grid, contrib.cols, sim, {
    totalContributions: contrib.totalContributions,
    streaks,
    languages,
  });
  const lightSvg = renderUnifiedDashboard("light", contrib.grid, contrib.cols, sim, {
    totalContributions: contrib.totalContributions,
    streaks,
    languages,
  });

  fs.writeFileSync(path.join(OUT_DIR, "github-dashboard-dark.svg"), darkSvg, "utf-8");
  fs.writeFileSync(path.join(OUT_DIR, "github-dashboard-light.svg"), lightSvg, "utf-8");

  console.log(
    `[dashboard] Generated unified SVG (${(darkSvg.length / 1024).toFixed(1)} kB) — Total: ${contrib.totalContributions}, Streak: ${streaks.currentStreak}/${streaks.longest}, Active: ${streaks.activeDays}`
  );
}

main().catch((err) => {
  console.error("[dashboard] Fatal error:", err);
  process.exit(1);
});
