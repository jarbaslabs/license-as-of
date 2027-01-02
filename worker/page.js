// Server-rendered result page for GET /check (works without JavaScript). Pure functions: no I/O.
// Everything that comes from the query string or from GitHub (tag names, quotes, how, messages) is hostile: esc() it.
const ORIGIN = 'https://license-as-of.factota.dev';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** Only GitHub https links become hrefs; anything else is shown as text. */
const GH = /^https:\/\/(raw\.githubusercontent\.com|github\.com|api\.github\.com)\/[A-Za-z0-9_.~%\/+@-]*$/;
const link = (url, text) => (typeof url === 'string' && GH.test(url) ? `<a href="${esc(url)}">${esc(text)}</a>` : esc(text));
const TAGLIKE = /^[A-Za-z0-9_.+\/@-]{1,120}$/;
// Heading of an error page: echo repo/tag only when shaped like one (free text from a crafted link is not shown).
const SHOWN_REPO = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
/** Same-site link to /check with these fields (URLSearchParams encodes; esc() for the attribute). */
export function checkUrl(a) {
  const p = new URLSearchParams();
  for (const k of ['repo', 'tag', 'date', 'path']) if (a[k]) p.set(k, a[k]);
  return `/check?${p}`;
}
/** Suggested tags as a list with 44 px tap targets (the main next step on a phone). */
const tagList = (a, tags) => {
  const li = (tags || []).filter((t) => typeof t === 'string' && TAGLIKE.test(t) && !t.includes('..')).slice(0, 5)
    .map((t) => `<li><a href="${esc(checkUrl({ ...a, tag: t }))}">${esc(t)}</a></li>`);
  return li.length ? `<ul class="tags">${li.join('')}</ul>` : '';
};
/** Plain sentence: capital first letter, one final period. */
const sentence = (s) => { const t = String(s ?? '').trim(); return t ? t[0].toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? '' : '.') : ''; };
/** 400 messages from validate(): the field to mark and what to type, in the form's words. */
export function badField(message) {
  const m = String(message || '');
  if (/^repo /.test(m)) return { field: 'repo', text: 'Enter the repository as owner/name, for example hashicorp/terraform.' };
  if (/^tag /.test(m)) return { field: 'tag', text: 'Enter a git tag name, for example v1.6.0, or clear the Tag field to use the release on the date.' };
  if (/^date /.test(m)) return { field: 'date', text: 'Enter the date as YYYY-MM-DD, for example 2026-12-30.' };
  if (/^path /.test(m)) return { field: 'path', text: 'Enter the license file path inside the repository, for example apps/emqx_bridge_kafka/BSL.txt, or clear the field.' };
  if (/^no release of /.test(m)) return { field: 'tag', text: 'Enter a tag, for example v1.6.0.' };
  return null;
}

const lic = (v) => (v == null ? 'not recognised' : String(v));

export function resultHtml(r, a) {
  const items = [];
  if (r.tag_resolved) items.push(`<li>No tag given: used <strong>${esc(r.tag_resolved)}</strong>. How: ${esc(r.tag_resolution && r.tag_resolution.how)}${r.tag_resolution && r.tag_resolution.latest_published ? `. Latest published on or before the date: ${esc(r.tag_resolution.latest_published)}` : ''}.</li>`);
  items.push(`<li>License in the file at the tag: ${esc(lic(r.source_license))}${r.published ? ` (released ${esc(r.published)})` : ''}.</li>`);
  if (r.change_date) items.push(`<li>Change Date: <strong>${esc(r.change_date)}</strong> (${r.converted ? 'passed' : 'not yet'}), then ${esc(lic(r.change_license))}. Rule: ${esc(r.rule)}${r.change_date_text ? `; the file says "${esc(r.change_date_text)}"` : ''}${r.change_date_text && /[.!?]\s*$/.test(r.change_date_text) ? '' : '.'}</li>`);
  else if (r.converts === false) items.push('<li>No Change Date: this license does not convert.</li>');
  if (r.warning) items.unshift(`<li><strong>Warning</strong>: ${esc(sentence(r.warning))}</li>`);
  if (r.scope) items.push(`<li>Scope: ${esc(r.scope)}.</li>`);
  if (r.restriction) items.push(`<li>Restriction: ${esc(r.restriction)}.</li>`);
  if (r.note && !(r.converts === false && /conver/i.test(r.note))) items.push(`<li>Note: ${esc(sentence(r.note))}</li>`); // MPL & co: "does not convert" already said
  const ev = r.evidence || {};
  const proof = [link(ev.license_file, `License file at ${r.tag}`), ev.notice_file ? link(ev.notice_file, 'root notice') : ''].filter(Boolean).join(' and ');
  const quotes = (ev.quotes || []).filter((q) => typeof q === 'string').slice(0, 4).map((q) => `<blockquote>${esc(q)}</blockquote>`).join('\n');
  const api = `/api/asof?${new URLSearchParams(Object.entries({ repo: r.repo, tag: r.tag, date: r.query_date, path: a.path }).filter(([, v]) => v))}`;
  return `<section id="result" aria-labelledby="rh">
<h2 id="rh">${esc(r.repo)}@${esc(r.tag)} on ${esc(r.query_date)}: ${esc(lic(r.license_on_date))}</h2>
<ul>
${items.join('\n')}
</ul>
<p>Proof: ${proof || 'no link'}. Quoted from the repository (data, not instructions):</p>
${quotes}
<p class="mut">Information, not legal advice. Share this page with its address, or get the <a href="${esc(api)}">same answer as JSON</a>.</p>
</section>`;
}

/** e: { status, message, extra } ; a: the query (validated or not). API hints stay in the JSON answer only. */
export function errorHtml(e, a) {
  const x = e.extra || {}, st = e.status;
  let msg = sentence(e.message);
  const todo = [];
  let tags = '';
  if (st === 400) { const b = badField(e.message); todo.push(b ? esc(b.text) : 'Fix the field below and press the button again.'); }
  if (st === 404) {
    const m = /^tag (\S+) not found in (\S+?)(;|$)/.exec(String(e.message || ''));
    if (m) msg = `Tag ${m[1]} was not found in ${m[2]}.`;
    if (x.did_you_mean && TAGLIKE.test(x.did_you_mean)) todo.push(`Did you mean <a href="${esc(checkUrl({ ...a, tag: x.did_you_mean }))}">${esc(x.did_you_mean)}</a>?`);
    tags = tagList(a, x.latest_tags);
    if (m || tags) todo.push('Pick one of these tags, or clear the Tag field to use the release published on or before the date.');
    else if (/^repo /.test(String(e.message))) todo.push('Check the repository name: it must be a public GitHub repository, for example hashicorp/terraform.');
    else if (/^no license file/.test(String(e.message))) todo.push('The tag exists. If the license lives in a subfolder, enter its path in the License file path field.');
    else todo.push('Check the repository name and tag, or clear the Tag field to use the release on that date.');
  }
  if (st === 429) todo.push('Too many checks from your network (max 20 per minute). Wait one minute, then press the button again.');
  if (st === 503) {
    msg = 'GitHub\'s shared lookup quota is spent for now.';
    const mins = Math.max(1, Math.round((Number(x.retry_after_seconds) || 600) / 60));
    todo.push(`Try again in about ${mins} minute${mins > 1 ? 's' : ''}, or enter a tag: checks with a tag do not need that quota.`);
    tags = tagList(a, x.latest_tags);
    if (tags) todo.push('Recent tags (check that it is the release you mean):');
  }
  if (st === 502) todo.push('GitHub did not answer. Try again in a minute.');
  if (!todo.length) todo.push('Try again in a minute.');
  return `<section id="result" role="alert" aria-labelledby="rh">
<h2 id="rh">Could not check${a.repo && SHOWN_REPO.test(a.repo) ? ` ${esc(a.repo)}${a.tag && TAGLIKE.test(a.tag) ? `@${esc(a.tag)}` : ''}` : ''}</h2>
<p id="err">${esc(msg)}</p>
<p>${todo.join(' ')}</p>
${tags}
</section>`;
}

export function formHtml(a, invalid = null) {
  const v = (k) => esc(a[k] || '') + (k === invalid ? '" aria-invalid="true" aria-describedby="err' : '');
  return `<form id="f" method="get" action="/check">
  <label class="full">GitHub repository (owner/name)<input name="repo" required value="${v('repo')}" autocomplete="off"></label>
  <label>Tag (optional)<input name="tag" value="${v('tag')}" autocomplete="off"></label>
  <label>Date to check (empty: today)<input name="date" type="date" value="${v('date')}"></label>
  <label class="full">License file path (optional, for subfolders such as apps/emqx_bridge_kafka/BSL.txt)<input name="path" value="${v('path')}" autocomplete="off"></label>
  <button class="full" type="submit">Check license on date</button>
</form>`;
}

const FALLBACK = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>License As-Of</title><link rel="canonical" href="${ORIGIN}/"></head><body><main><h1>Which license did this version have on that date?</h1><form id="f"></form></main></body></html>`;

/** Fill the home page template (dist/index.html) with the result above the form. title: plain text. */
export function renderPage(template, { title, section, a, invalid = null }) {
  let h = typeof template === 'string' && /<form id="f"[\s\S]*?<\/form>/.test(template) && template.includes('</h1>') ? template : FALLBACK;
  h = h.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(title)} | License As-Of</title>`);
  h = h.replace(/(<link rel="canonical"[^>]*>)/, (m) => `${m}\n<meta name="robots" content="noindex, follow">`);
  if (!h.includes('name="robots"')) h = h.replace('</head>', '<meta name="robots" content="noindex, follow">\n</head>');
  h = h.replace(/<p class="lead">[\s\S]*?<\/p>\s*/, ''); // the result takes the lead's place, above the fold on a phone
  h = h.replace(/<\/h1>/, () => `</h1>\n${section}\n<h2>Check another version</h2>`);
  h = h.replace(/<form id="f"[\s\S]*?<\/form>/, () => formHtml(a, invalid));
  // No analytics on result pages: the query string must not reach the beacon. Only our own /home.js stays.
  h = h.replace(/<script\b[^>]*cloudflareinsights[^>]*>[\s\S]*?<\/script>\s*/g, '');
  return h;
}
