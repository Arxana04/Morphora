// Renders the README's contributor photos as one SVG to stdout.
// Lives in docs/media/contributors.svg (outside assets/ so StyleGuard's assets/ guard stays clean).
// Runs in .github/workflows/contributors.yml on every push to main so merged PRs appear within minutes.
//   GITHUB_TOKEN=… GITHUB_REPOSITORY=owner/repo node .github/scripts/contributors.mjs > docs/media/contributors.svg

const repo = process.env.GITHUB_REPOSITORY ?? "Arxana04/Morphora";
if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
  throw new Error(`Invalid repository name: ${repo}`);
}

const SIZE = 64;
const GAP = 10;
const COLUMNS = 12;
const MAX = 120;
const MAX_AVATAR_BYTES = 256 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const headers = { Accept: "application/vnd.github+json", "User-Agent": "morphora-contributors" };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

const isBot = (c) => c.type !== "User" || typeof c.login !== "string" || c.login.endsWith("[bot]");
const isValidUser = (c) =>
  !isBot(c) && Number.isSafeInteger(c.id) && c.id > 0 && /^[A-Za-z0-9-]+$/.test(c.login);
const esc = (s) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

async function contributors() {
  const all = [];
  for (let page = 1; page <= 5; page++) {
    const res = await fetch(`https://api.github.com/repos/${repo}/contributors?per_page=100&page=${page}`, {
      headers,
      redirect: "error",
    });
    if (!res.ok) throw new Error(`contributors: HTTP ${res.status}`);
    const batch = await res.json();
    if (!Array.isArray(batch)) throw new Error("contributors: unexpected response");
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all.filter(isValidUser).slice(0, MAX);
}

async function avatar(c) {
  const res = await fetch(`https://avatars.githubusercontent.com/u/${c.id}?s=${SIZE * 2}&v=4`, {
    headers: { "User-Agent": headers["User-Agent"] },
    redirect: "error",
  });
  if (!res.ok) throw new Error(`avatar ${c.login}: HTTP ${res.status}`);
  const type = res.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!ALLOWED_IMAGE_TYPES.has(type)) {
    throw new Error(`avatar ${c.login}: unsupported content-type ${type}`);
  }
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_AVATAR_BYTES) {
    throw new Error(`avatar ${c.login}: unexpected size ${bytes.length}`);
  }
  return `data:${type};base64,${bytes.toString("base64")}`;
}

const people = await contributors();
if (people.length === 0) throw new Error("no contributors found");
const images = await Promise.all(people.map(avatar));
const cols = Math.min(COLUMNS, people.length);
const rows = Math.ceil(people.length / cols);
const width = cols * SIZE + (cols - 1) * GAP + 4;
const height = rows * SIZE + (rows - 1) * GAP + 4;
const r = SIZE / 2;

const cells = people.map((c, i) => {
  const x = 2 + (i % cols) * (SIZE + GAP);
  const y = 2 + Math.floor(i / cols) * (SIZE + GAP);
  return (
    `  <g transform="translate(${x} ${y})"><title>${esc(c.login)}</title>` +
    `<clipPath id="c${i}"><circle cx="${r}" cy="${r}" r="${r}"/></clipPath>` +
    `<image width="${SIZE}" height="${SIZE}" href="${images[i]}" clip-path="url(#c${i})"/>` +
    `<circle cx="${r}" cy="${r}" r="${r - 0.75}" fill="none" stroke="#c0c0c0" stroke-opacity="0.6" stroke-width="1.5"/></g>`
  );
});

const svg =
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" ` +
  `role="img" aria-label="${esc(`${people.length} contributors: ${people.map((c) => c.login).join(", ")}`)}">\n` +
  `${cells.join("\n")}\n</svg>\n`;

process.stdout.write(svg);
