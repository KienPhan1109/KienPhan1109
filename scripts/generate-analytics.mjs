import fs from "node:fs";
import path from "node:path";

const USERNAME = process.env.GITHUB_USERNAME || "KienPhan1109";
const TOKEN = process.env.GITHUB_TOKEN || "";
const OUT_DIR = process.env.OUT_DIR || path.resolve(process.cwd(), "dist");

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
  const h = { "User-Agent": "github-analytics-generator" };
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
        createdAt
        contributionsCollection {
          contributionYears
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                contributionCount
                date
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
  const user = json?.data?.user;
  if (!user) throw new Error("No user data returned");

  const years = user.contributionsCollection.contributionYears || [];
  let allTimeTotal = user.contributionsCollection.contributionCalendar.totalContributions;

  // Sum all contribution years for accurate lifetime total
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
          variables: {
            login: username,
            from: `${y}-01-01T00:00:00Z`,
            to: `${y}-12-31T23:59:59Z`,
          },
        }),
      });
      if (yrRes.ok) {
        const yrJson = await yrRes.json();
        sum += yrJson?.data?.user?.contributionsCollection?.contributionCalendar?.totalContributions || 0;
      }
    }
    if (sum > 0) allTimeTotal = sum;
  }

  const days = [];
  for (const w of user.contributionsCollection.contributionCalendar.weeks) {
    for (const d of w.contributionDays) {
      days.push({ date: d.date, count: d.contributionCount });
    }
  }
  return { days, totalContributions: allTimeTotal };
}

async function fetchContributionsPublicHTML(username) {
  const res = await fetch(`https://github.com/users/${encodeURIComponent(username)}/contributions`, {
    headers: { "User-Agent": "github-analytics-generator" },
  });
  if (!res.ok) throw new Error(`Public HTML HTTP ${res.status}`);
  const html = await res.text();

  // Extract total contributions heading if present
  const totalMatch = html.match(/([\d,]+)\s+contributions?\s+in\s+the\s+last\s+year/i);
  const yearTotal = totalMatch ? Number(totalMatch[1].replace(/,/g, "")) : 0;

  // Parse tooltips & cells
  const cellRegex = /data-date="(\d{4}-\d{2}-\d{2})"[^>]*data-level="([0-4])"/g;
  const days = [];
  let m;
  while ((m = cellRegex.exec(html)) !== null) {
    days.push({ date: m[1], count: Number(m[2]) > 0 ? Number(m[2]) : 0 });
  }
  days.sort((a, b) => a.date.localeCompare(b.date));
  return { days, totalContributions: yearTotal || days.reduce((s, d) => s + d.count, 0) };
}

function computeStreaks(days) {
  const activeDays = days.filter((d) => d.count > 0).length;

  let longest = 0;
  let longestStart = "";
  let longestEnd = "";
  let cur = 0;
  let curStart = "";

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

  // Current streak (count backwards from today or yesterday if today has 0 yet)
  let currentStreak = 0;
  let currentStart = "";
  let currentEnd = "";
  if (days.length > 0) {
    let idx = days.length - 1;
    if (days[idx].count === 0 && idx > 0 && days[idx - 1].count > 0) {
      idx -= 1;
    }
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

// ============================================================================
// 2. Fetch Public Language Breakdown (Non-fork Public Repos)
// ============================================================================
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
      // ignore individual repo error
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
// 3. Render Matching Vercel/Emerald Analytics SVG (Dark & Light)
// ============================================================================
const THEMES = {
  dark: {
    bg: "#09090B",
    cardInner: "#0E0F14",
    border: "#27272A",
    divider: "#1F222A",
    topRim: "#4ADE80",
    textPrimary: "#FAFAFA",
    textSecondary: "#D4D4D8",
    textMuted: "#8B949E",
    accent: "#4ADE80",
    ringTrack: "#1F242D",
    fire: "#F59E0B",
  },
  light: {
    bg: "#FFFFFF",
    cardInner: "#FAFAFA",
    border: "#E4E4E7",
    divider: "#E4E4E7",
    topRim: "#16A34A",
    textPrimary: "#09090B",
    textSecondary: "#27272A",
    textMuted: "#71717A",
    accent: "#16A34A",
    ringTrack: "#E4E4E7",
    fire: "#EA580C",
  },
};

function renderAnalyticsSVG(themeName, data) {
  const th = THEMES[themeName];
  const width = 850;
  const height = 216;

  const { totalContributions, streaks, languages } = data;
  const totalFormatted = totalContributions.toLocaleString("en-US");
  const curRange =
    streaks.currentStreak > 0
      ? `${fmtShortDate(streaks.currentStart)} – ${fmtShortDate(streaks.currentEnd)}`
      : "No active streak";
  const longRange =
    streaks.longest > 0
      ? `${fmtShortDate(streaks.longestStart)} – ${fmtShortDate(streaks.longestEnd)}`
      : "—";

  // Build stacked language bar (width = 794px, x = 28..822)
  const barX = 28;
  const barY = 154;
  const barW = 794;
  const barH = 8;
  let accX = barX;
  const barSegments = languages.map((l, idx) => {
    const segW = idx === languages.length - 1 ? Math.max(0, barX + barW - accX) : (l.pct / 100) * barW;
    const el = `<rect x="${accX.toFixed(1)}" y="${barY}" width="${Math.max(2, segW).toFixed(1)}" height="${barH}" fill="${l.color}"/>`;
    accX += segW;
    return el;
  });

  // Language legend items evenly spaced across 794px
  const colStep = languages.length > 0 ? barW / languages.length : barW;
  const langLegend = languages
    .map((l, i) => {
      const lx = barX + i * colStep;
      return `
        <circle cx="${(lx + 4).toFixed(1)}" cy="184" r="4" fill="${l.color}"/>
        <text x="${(lx + 14).toFixed(1)}" y="188" class="sans" font-size="11.5" font-weight="600" fill="${th.textSecondary}">${l.name}</text>
        <text x="${(lx + 14 + l.name.length * 7.2 + 6).toFixed(1)}" y="188" class="mono" font-size="11" fill="${th.textMuted}">${l.pct}%</text>
      `;
    })
    .join("");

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
    <style>
      .sans { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
      .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    </style>
  </defs>

  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="${th.bg}" stroke="${th.border}" stroke-width="1"/>
  <line x1="12" y1="0.75" x2="${width - 12}" y2="0.75" stroke="url(#rim)" stroke-width="1"/>

  <!-- Top Row: 4 Clean KPI Columns -->
  <!-- Col 1: Total Contributions -->
  <text x="110" y="54" text-anchor="middle" class="sans" font-size="30" font-weight="800" fill="${th.textPrimary}">${totalFormatted}</text>
  <text x="110" y="77" text-anchor="middle" class="sans" font-size="12" font-weight="600" fill="${th.textSecondary}">Total Contributions</text>
  <text x="110" y="95" text-anchor="middle" class="mono" font-size="10.5" fill="${th.textMuted}">@${USERNAME}</text>

  <line x1="216" y1="24" x2="216" y2="104" stroke="${th.divider}" stroke-width="1"/>

  <!-- Col 2: Current Streak (highlighted emerald ring) -->
  <circle cx="322" cy="49" r="24" stroke="${th.ringTrack}" stroke-width="3.5"/>
  <circle cx="322" cy="49" r="24" stroke="${th.accent}" stroke-width="3.5" stroke-dasharray="126 151" stroke-linecap="round" transform="rotate(-90 322 49)"/>
  <text x="322" y="56" text-anchor="middle" class="sans" font-size="22" font-weight="800" fill="${th.textPrimary}">${streaks.currentStreak}</text>
  <text x="322" y="88" text-anchor="middle" class="sans" font-size="12" font-weight="700" fill="${th.accent}">Current Streak</text>
  <text x="322" y="104" text-anchor="middle" class="mono" font-size="10" fill="${th.textMuted}">${curRange}</text>

  <line x1="428" y1="24" x2="428" y2="104" stroke="${th.divider}" stroke-width="1"/>

  <!-- Col 3: Longest Streak -->
  <text x="534" y="54" text-anchor="middle" class="sans" font-size="30" font-weight="800" fill="${th.textPrimary}">${streaks.longest}</text>
  <text x="534" y="77" text-anchor="middle" class="sans" font-size="12" font-weight="600" fill="${th.textSecondary}">Longest Streak</text>
  <text x="534" y="95" text-anchor="middle" class="mono" font-size="10.5" fill="${th.textMuted}">${longRange}</text>

  <line x1="640" y1="24" x2="640" y2="104" stroke="${th.divider}" stroke-width="1"/>

  <!-- Col 4: Active Days -->
  <text x="742" y="54" text-anchor="middle" class="sans" font-size="30" font-weight="800" fill="${th.accent}">${streaks.activeDays}</text>
  <text x="742" y="77" text-anchor="middle" class="sans" font-size="12" font-weight="600" fill="${th.textSecondary}">Active Days</text>
  <text x="742" y="95" text-anchor="middle" class="mono" font-size="10.5" fill="${th.textMuted}">Last 12 months</text>

  <!-- Horizontal Divider -->
  <line x1="28" y1="122" x2="${width - 28}" y2="122" stroke="${th.divider}" stroke-width="1"/>

  <!-- Bottom Row: Most Used Languages -->
  <text x="${barX}" y="143" class="mono" font-size="10.5" font-weight="600" letter-spacing="0.06em" fill="${th.textMuted}">MOST USED LANGUAGES (PUBLIC REPOS)</text>
  <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="4" fill="${th.ringTrack}"/>
  <g clip-path="url(#langBarClip)">${barSegments.join("")}</g>
  <g>${langLegend}</g>
</svg>
`;
}

// ============================================================================
// 4. Main
// ============================================================================
async function main() {
  console.log(`[analytics] Fetching stats for @${USERNAME}...`);
  let contrib;
  if (TOKEN) {
    try {
      contrib = await fetchContributionsGraphQL(USERNAME);
    } catch (err) {
      console.warn(`[analytics] GraphQL failed (${err.message}), using public HTML.`);
      contrib = await fetchContributionsPublicHTML(USERNAME);
    }
  } else {
    contrib = await fetchContributionsPublicHTML(USERNAME);
  }

  const streaks = computeStreaks(contrib.days);
  const languages = await fetchTopLanguages(USERNAME);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const darkSvg = renderAnalyticsSVG("dark", { totalContributions: contrib.totalContributions, streaks, languages });
  const lightSvg = renderAnalyticsSVG("light", { totalContributions: contrib.totalContributions, streaks, languages });

  fs.writeFileSync(path.join(OUT_DIR, "github-analytics-dark.svg"), darkSvg, "utf-8");
  fs.writeFileSync(path.join(OUT_DIR, "github-analytics-light.svg"), lightSvg, "utf-8");

  console.log(
    `[analytics] Generated (Total: ${contrib.totalContributions}, Current: ${streaks.currentStreak}, Longest: ${streaks.longest}, Active: ${streaks.activeDays}, Langs: ${languages.map((l) => `${l.name} ${l.pct}%`).join(", ")})`
  );
}

main().catch((err) => {
  console.error("[analytics] Fatal error:", err);
  process.exit(1);
});
