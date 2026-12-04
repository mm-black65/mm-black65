// Generates Code Pet SVGs from your GitHub data. Zero dependencies (Node 20+).
import fs from 'node:fs/promises';

const USER = process.env.GH_USER || process.env.GITHUB_REPOSITORY_OWNER;
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
const MOCK = process.env.MOCK === '1';
const OUT = 'assets';

const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clip = (s = '', n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const wrap = (s = '', n, lines) => {
  const words = s.split(/\s+/).filter(Boolean); const out = []; let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > n) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
  }
  if (cur) out.push(cur);
  if (out.length > lines) { out.length = lines; out[lines - 1] = clip(out[lines - 1] + '…', n); }
  return out;
};

const QUERY = `query($login:String!){ user(login:$login){
  name login bio location avatarUrl followers{totalCount}
  repositories(ownerAffiliations:OWNER,isFork:false,first:100,orderBy:{field:PUSHED_AT,direction:DESC}){
    totalCount nodes{ name description stargazerCount forkCount primaryLanguage{name color} } }
  pinnedItems(first:4,types:REPOSITORY){ nodes{ ... on Repository{ name description stargazerCount forkCount primaryLanguage{name color} } } }
  contributionsCollection{ contributionCalendar{ totalContributions weeks{ contributionDays{ date contributionCount } } } }
}}`;

async function load() {
  if (process.env.DATA_FILE) return JSON.parse(await fs.readFile(process.env.DATA_FILE, 'utf8'));
  if (MOCK) {
    const days = []; const start = new Date(Date.now() - 363 * 864e5);
    for (let i = 0; i < 364; i++) {
      const d = new Date(start.getTime() + i * 864e5);
      days.push({ date: d.toISOString().slice(0, 10), contributionCount: i < 250 && Math.random() < 0.3 ? Math.ceil(Math.random() * 8) : 0 });
    }
    const weeks = []; for (let i = 0; i < 52; i++) weeks.push({ contributionDays: days.slice(i * 7, i * 7 + 7) });
    const repo = (n, d, l, c) => ({ name: n, description: d, stargazerCount: 0, forkCount: 0, primaryLanguage: { name: l, color: c } });
    return { name: 'Demo User', login: 'demo', bio: 'Robotics + AI student', location: 'india', avatarUrl: null, followers: { totalCount: 1 },
      repositories: { totalCount: 21, nodes: [repo('a', '', 'Python', '#3572A5'), repo('b', '', 'Jupyter Notebook', '#DA5B0B'), repo('c', '', 'C++', '#f34b7d'), repo('d', '', 'HTML', '#e34c26')] },
      pinnedItems: { nodes: [repo('HomeGuardX', 'IoT smart home automation and security ecosystem built on ESP32', 'C++', '#f34b7d'), repo('Memoir', 'Pocket-sized AI voice pen that records, transcribes and chats', 'HTML', '#e34c26'), repo('OkayOkay', 'Adorable ESP32 desktop companion with animated eyes', 'C', '#555555'), repo('Vision-Bot', 'Computer vision rover', 'Python', '#3572A5')] },
      contributionsCollection: { contributionCalendar: { totalContributions: 203, weeks } } };
  }
  if (!USER || !TOKEN) throw new Error('Set GH_USER and GH_TOKEN (or run inside GitHub Actions).');
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST', headers: { Authorization: `bearer ${TOKEN}`, 'Content-Type': 'application/json', 'User-Agent': 'code-pet' },
    body: JSON.stringify({ query: QUERY, variables: { login: USER } }) });
  const json = await res.json();
  if (!json.data?.user) throw new Error('GitHub API error: ' + JSON.stringify(json.errors || json));
  return json.data.user;
}

async function avatarDataUri(url) {
  if (!url) return null;
  try { const r = await fetch(url + (url.includes('?') ? '&' : '?') + 's=200'); const b = Buffer.from(await r.arrayBuffer());
    return `data:${r.headers.get('content-type') || 'image/png'};base64,${b.toString('base64')}`; } catch { return null; }
}

// ---------- stats ----------
function stats(u) {
  const cal = u.contributionsCollection.contributionCalendar;
  const weeks = cal.weeks.map(w => w.contributionDays.map(d => d.contributionCount));
  const days = cal.weeks.flatMap(w => w.contributionDays);
  const todayStr = new Date().toISOString().slice(0, 10);
  const past = days.filter(d => d.date <= todayStr);
  const activeWeeks = weeks.filter(w => w.some(c => c > 0)).length;
  // quiet days since last contribution
  let quiet = 0; for (let i = past.length - 1; i >= 0 && past[i].contributionCount === 0; i--) quiet++;
  if (!past.some(d => d.contributionCount > 0)) quiet = past.length;
  // week streak (current week gets a grace if empty)
  let wi = weeks.length - 1; if (!weeks[wi].some(c => c > 0)) wi--;
  let weekStreak = 0; for (; wi >= 0 && weeks[wi].some(c => c > 0); wi--) weekStreak++;
  // day streaks
  let fed = 0, i = past.length - 1; if (past[i]?.contributionCount === 0) i--;
  for (; i >= 0 && past[i].contributionCount > 0; i--) fed++;
  let best = 0, run = 0; for (const d of past) { run = d.contributionCount > 0 ? run + 1 : 0; best = Math.max(best, run); }
  return { total: cal.totalContributions, weeks, activeWeeks, quiet, weekStreak, fed, best };
}

const STAGES = [
  { name: 'hatchling', min: 0, a: '#f59a4a', b: '#c8561c', s: 1 },
  { name: 'juvenile', min: 300, a: '#5fe0b4', b: '#1f9a78', s: 1.12 },
  { name: 'adult', min: 800, a: '#8aa9ff', b: '#4a62d6', s: 1.24 },
  { name: 'legend', min: 1600, a: '#ffd36b', b: '#d98a1b', s: 1.36 },
];
const stageOf = t => [...STAGES].reverse().find(s => t >= s.min);

const FONT_MONO = `ui-monospace,SFMono-Regular,Menlo,Consolas,monospace`;
const FONT_SANS = `-apple-system,'Segoe UI',Helvetica,Arial,sans-serif`;
const defs = `<defs>
 <radialGradient id="card" cx="50%" cy="0%" r="90%"><stop offset="0" stop-color="#12465e"/><stop offset="1" stop-color="#07151f"/></radialGradient>
 <radialGradient id="sky" cx="50%" cy="35%" r="80%"><stop offset="0" stop-color="#0f3d55"/><stop offset="1" stop-color="#071a27"/></radialGradient>
</defs>`;

// ---------- pet card ----------
function petSvg(u, st, langs) {
  const stage = stageOf(st.total); const asleep = st.quiet >= 14; const vivid = st.activeWeeks >= 52;
  const W = 880, H = 440;
  const badge = asleep ? `REST · ${st.quiet} QUIET DAYS` : st.quiet === 0 ? 'AWAKE · FED TODAY' : `AWAKE · ${st.quiet}D SINCE LAST FEED`;
  const eyes = asleep
    ? `<path d="M-30 -6 q10 8 20 0 M10 -6 q10 8 20 0" stroke="#2a1608" stroke-width="3.5" fill="none" stroke-linecap="round"/>`
    : `<g class="blink"><ellipse cx="-20" cy="-4" rx="5.5" ry="8" fill="#2a1608"/><ellipse cx="20" cy="-4" rx="5.5" ry="8" fill="#2a1608"/>
       <circle cx="-18" cy="-8" r="2" fill="#fff"/><circle cx="22" cy="-8" r="2" fill="#fff"/></g>`;
  const mouth = asleep ? `<path d="M-6 16 q6 4 12 0" stroke="#2a1608" stroke-width="3" fill="none" stroke-linecap="round"/>`
    : `<path d="M-9 14 q9 10 18 0" stroke="#2a1608" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  const zz = asleep ? `<g font-family="${FONT_SANS}" font-weight="700" fill="#9db4c5"><text class="z1" x="545" y="140" font-size="26">z</text><text class="z2" x="570" y="112" font-size="20">z</text></g>` : '';
  const glow = vivid ? `<circle cx="440" cy="245" r="120" fill="${stage.a}" opacity=".18" class="pulse"/>` : '';
  const stars = [[150,120],[260,95],[700,140],[790,120],[160,240],[620,205]].map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="${i%2?1.5:2.5}" fill="${['#86f0c4','#ffe6a0','#7fa6c8'][i%3]}" class="tw" style="animation-delay:${i*.6}s"/>`).join('');
  // language chips
  const chipW = langs.map(l => 34 + l.name.length * 7.4);
  const total = chipW.reduce((a, b) => a + b, 0) + 10 * (langs.length - 1); let x = 440 - total / 2;
  const chips = langs.map((l, i) => { const g = `<g transform="translate(${x},316)"><rect width="${chipW[i]}" height="28" rx="14" fill="#0b1a24" stroke="${l.color}" stroke-opacity=".8"/>
    <circle cx="15" cy="14" r="5" fill="${l.color}"/><text x="26" y="19" font-size="12.5" font-weight="700" fill="#e8f1f6" font-family="${FONT_SANS}">${esc(l.name)}</text></g>`; x += chipW[i] + 10; return g; }).join('');
  const meter = Array.from({ length: 13 }, (_, i) => `<rect x="${590 + i * 25.5}" y="378" width="21" height="14" rx="4" fill="${i < st.weekStreak ? stage.a : '#1b2a3a'}"/>`).join('');
  const shell = stage.name === 'hatchling' ? `<path d="M-26 -52 l8 -16 l9 12 l9 -16 l9 16 l9 -12 l8 16 q-26 8 -52 0z" fill="#f4efe2"/>` : `<path d="M0 -56 q-14 -22 -2 -34 q16 12 2 34z" fill="${stage.a}"/><path d="M0 -56 q16 -18 30 -10 q-10 18 -30 10z" fill="${stage.b}"/>`;
  const dots = `<circle cx="-42" cy="12" r="6" fill="#3b6fc4"/><circle cx="38" cy="-30" r="5" fill="#e8563c"/><circle cx="46" cy="22" r="5" fill="#f26b8a"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs}
<style>
 .float{animation:fl 3.6s ease-in-out infinite}@keyframes fl{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
 .blink{animation:bl 4.5s infinite;transform-origin:0 0}@keyframes bl{0%,94%,100%{transform:scaleY(1)}97%{transform:scaleY(.1)}}
 .tw{animation:tw 3s ease-in-out infinite}@keyframes tw{0%,100%{opacity:.25}50%{opacity:1}}
 .pulse{animation:pu 3s ease-in-out infinite}@keyframes pu{0%,100%{opacity:.1}50%{opacity:.3}}
 .z1,.z2{animation:zz 3s ease-in-out infinite}.z2{animation-delay:1.2s}@keyframes zz{0%{opacity:0;transform:translateY(8px)}50%{opacity:1}100%{opacity:0;transform:translateY(-10px)}}
 .shadow{animation:sh 3.6s ease-in-out infinite;transform-origin:440px 330px}@keyframes sh{0%,100%{transform:scale(1)}50%{transform:scale(.85)}}
</style>
<rect width="${W}" height="${H}" rx="28" fill="#0a0e12"/>
<rect x="22" y="22" width="${W - 44}" height="${H - 44}" rx="22" fill="url(#sky)"/>
<text x="46" y="62" font-family="${FONT_MONO}" font-size="14" font-weight="700" letter-spacing="2" fill="#86f0c4">CODE PET · @${esc(u.login.toUpperCase())}</text>
<rect x="${W - 46 - 190}" y="40" width="190" height="32" rx="16" fill="#1f4068"/>
<text x="${W - 46 - 95}" y="61" text-anchor="middle" font-family="${FONT_MONO}" font-size="11.5" font-weight="700" letter-spacing="1" fill="#9cc8ff">${esc(badge)}</text>
${stars}${glow}${zz}
<ellipse class="shadow" cx="440" cy="318" rx="62" ry="9" fill="#02080d" opacity=".6"/>
<g transform="translate(440,245) scale(${stage.s})"><g class="float">
 <ellipse cx="-26" cy="62" rx="16" ry="9" fill="${stage.b}"/><ellipse cx="26" cy="62" rx="16" ry="9" fill="${stage.b}"/>
 <ellipse cx="0" cy="0" rx="62" ry="58" fill="${stage.b}"/><ellipse cx="-2" cy="-4" rx="60" ry="55" fill="${stage.a}"/>
 <ellipse cx="-20" cy="-34" rx="22" ry="10" fill="#fff" opacity=".28" transform="rotate(-20 -20 -34)"/>
 <ellipse cx="0" cy="18" rx="34" ry="24" fill="#fff" opacity=".18"/>
 <ellipse cx="-34" cy="8" rx="9" ry="6" fill="#ff7a8a" opacity=".6"/><ellipse cx="34" cy="8" rx="9" ry="6" fill="#ff7a8a" opacity=".6"/>
 ${dots}${shell}${eyes}${mouth}</g></g>
${chips}
<text x="46" y="388" font-family="Georgia,'Times New Roman',serif" font-style="italic" font-size="36" fill="#f2f6f9">${st.total}</text>
<text x="${46 + String(st.total).length * 18 + 12}" y="388" font-family="${FONT_SANS}" font-size="15" fill="#9db4c5">contributions this year · ${stage.name}</text>
<text x="46" y="414" font-family="${FONT_MONO}" font-size="11.5" fill="#6d8497">${vivid ? 'vivid and glowing · full year of active weeks' : `${st.activeWeeks}/52 active weeks to go vivid`} · ${asleep ? 'one commit wakes it up' : 'keep it fed'}</text>
<text x="590" y="368" font-family="${FONT_MONO}" font-size="11.5" letter-spacing="1.5" fill="#9db4c5">STREAK ${st.weekStreak}/13 WEEKS</text>${meter}
</svg>`;
}

// ---------- owner card ----------
function ownerSvg(u, avatar, stars) {
  const W = 880, H = 190; const bio = wrap(u.bio || 'Building things, one commit at a time.', 46, 2);
  const meta = [u.location, `${u.followers.totalCount} followers`, `${u.repositories.totalCount} repositories`, `★ ${stars} stars`].filter(Boolean).join(' · ');
  const av = avatar ? `<clipPath id="c"><circle cx="772" cy="95" r="52"/></clipPath><image href="${avatar}" x="720" y="43" width="104" height="104" clip-path="url(#c)"/>` : `<circle cx="772" cy="95" r="52" fill="#f2f2f2"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs}
<rect width="${W}" height="${H}" rx="28" fill="url(#card)"/>
<text x="36" y="46" font-family="${FONT_MONO}" font-size="13" font-weight="700" letter-spacing="2" fill="#86f0c4">PET OWNER</text>
<text x="36" y="92" font-family="${FONT_SANS}" font-size="38" font-weight="900" fill="#fff">${esc(u.name || u.login)}</text>
${bio.map((l, i) => `<text x="36" y="${122 + i * 24}" font-family="${FONT_SANS}" font-size="18" fill="#cfe3ee">${esc(l)}</text>`).join('')}
<text x="36" y="${bio.length > 1 ? 174 : 152}" font-family="${FONT_MONO}" font-size="12.5" fill="#8aa6b8">${esc(meta)}</text>
<circle cx="772" cy="95" r="58" fill="none" stroke="#86f0c4" stroke-width="4"/>${av}
</svg>`;
}

// ---------- toys (repos) ----------
function toysSvg(repos) {
  const W = 880, cw = 424, ch = 150, gap = 16; const rows = Math.ceil(repos.length / 2); const H = rows * ch + (rows - 1) * gap;
  const cards = repos.map((r, i) => {
    const x = (i % 2) * (cw + gap), y = Math.floor(i / 2) * (ch + gap); const d = wrap(r.description || 'No description yet.', 44, 2);
    const lang = r.primaryLanguage;
    return `<g transform="translate(${x},${y})"><rect width="${cw}" height="${ch}" rx="24" fill="url(#card)"/>
<text x="28" y="38" font-family="${FONT_MONO}" font-size="12" font-weight="700" letter-spacing="2" fill="#86f0c4">TOY ${String(i + 1).padStart(2, '0')}</text>
<text x="28" y="66" font-family="${FONT_MONO}" font-size="17" font-weight="800" fill="#fff">${esc(clip(r.name, 30))}</text>
${d.map((l, j) => `<text x="28" y="${90 + j * 19}" font-family="${FONT_SANS}" font-size="13.5" fill="#b8ccd8">${esc(l)}</text>`).join('')}
<g font-family="${FONT_MONO}" font-size="12" fill="#8aa6b8"><text x="28" y="132">★ ${r.stargazerCount}</text><text x="80" y="132">⑂ ${r.forkCount}</text>
${lang ? `<circle cx="140" cy="127" r="6" fill="${lang.color || '#888'}"/><text x="154" y="132">${esc(lang.name)}</text>` : ''}</g></g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs}${cards}</svg>`;
}

// ---------- care log ----------
function careSvg(st) {
  const W = 880, H = 250; const weeks = st.weeks.slice(-26); const max = Math.max(1, ...weeks.flat());
  const col = c => c === 0 ? '#16303f' : ['#145a4c', '#12806d', '#19b79d', '#5af0d0'][Math.min(3, Math.floor((c / max) * 4 - 0.001))];
  const cells = weeks.map((w, wi) => w.map((c, di) => `<rect x="${36 + wi * 19}" y="${70 + di * 19}" width="15" height="15" rx="3.5" fill="${col(c)}"/>`).join('')).join('');
  const stat = (label, val, y) => `<text x="590" y="${y}" font-family="${FONT_MONO}" font-size="11.5" letter-spacing="1.5" fill="#9db4c5">${label}</text><text x="590" y="${y + 30}" font-family="${FONT_SANS}" font-size="26" font-weight="800" fill="#fff">${val}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs}
<rect width="${W}" height="${H}" rx="28" fill="url(#card)"/>
<text x="36" y="44" font-family="${FONT_MONO}" font-size="13" font-weight="700" letter-spacing="2" fill="#86f0c4">CARE LOG · 26 WEEKS</text>${cells}
${stat('FED IN A ROW', `${st.fed} days`, 78)}${stat('BEST STREAK', `${st.best} days`, 138)}${stat('MEALS THIS YEAR', st.total, 198)}
</svg>`;
}

const u = await load();
const st = stats(u);
const repos = u.repositories.nodes;
const stars = repos.reduce((a, r) => a + r.stargazerCount, 0);
const counts = {}; for (const r of repos) if (r.primaryLanguage) { const k = r.primaryLanguage.name; counts[k] ??= { name: k, color: r.primaryLanguage.color || '#888', n: 0 }; counts[k].n++; }
const langs = Object.values(counts).sort((a, b) => b.n - a.n).slice(0, 4);
const toys = (u.pinnedItems.nodes.length ? u.pinnedItems.nodes : repos).slice(0, 4);
const avatar = await avatarDataUri(u.avatarUrl);

await fs.mkdir(OUT, { recursive: true });
await fs.writeFile(`${OUT}/pet.svg`, petSvg(u, st, langs));
await fs.writeFile(`${OUT}/owner.svg`, ownerSvg(u, avatar, stars));
await fs.writeFile(`${OUT}/toys.svg`, toysSvg(toys));
await fs.writeFile(`${OUT}/care-log.svg`, careSvg(st));
console.log('Done:', { total: st.total, quiet: st.quiet, weekStreak: st.weekStreak, stage: stageOf(st.total).name });
