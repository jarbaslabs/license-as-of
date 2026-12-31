// Home and /check page, with JavaScript: the check runs in the browser, straight to GitHub (raw.githubusercontent.com,
// api.github.com, github.com feeds). The query is not sent to our server. Without JavaScript the form goes to /check.
import { fetchFacts, answer, resolveTag } from './fetch.js';

/** Only GitHub https links become hrefs (same rule as worker/page.js); anything else stays text. */
const GH = /^https:\/\/(raw\.githubusercontent\.com|github\.com|api\.github\.com)\/[A-Za-z0-9_.~%\/+@-]*$/;

const f = document.getElementById('f');
if (f) {
  let out = document.getElementById('out');
  if (!out) { out = document.createElement('div'); out.id = 'out'; out.setAttribute('aria-live', 'polite'); f.after(out); }
  if (!f.date.value) f.date.value = new Date().toISOString().slice(0, 10);
  const el = (tag, text) => { const e = document.createElement(tag); if (text != null) e.textContent = text; return e; };
  const ghLink = (url, text) => { if (typeof url !== 'string' || !GH.test(url)) return null; const a = el('a', text); a.href = url; return a; };
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    document.getElementById('result')?.remove(); // /check page: the server's answer must not stay next to a new one
    out.replaceChildren(el('p', 'Checking...'));
    const d = Object.fromEntries(new FormData(f));
    const repo = (d.repo || '').trim(), date = d.date || new Date().toISOString().slice(0, 10), path = (d.path || '').trim();
    let tag = (d.tag || '').trim(), how = null, release = null;
    const q = () => new URLSearchParams(Object.entries({ repo, tag, date, path }).filter(([, v]) => v));
    const asked = q(); // the query as typed (before a tag is resolved), for the URL and the server fallback on errors
    try {
      if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Error('Enter the repository as owner/name, for example hashicorp/terraform.');
      if (!tag) { const res = await resolveTag(repo, date); tag = res.tag; how = res.how; release = res.release || null; }
      const r = answer(await fetchFacts({ repo, tag, paths: path ? [path] : [], release }), date);
      const h = el('h2', `${r.repo}@${r.tag} on ${r.query_date}: ${r.license_on_date ?? 'not recognised'}`);
      const ul = el('ul');
      if (r.warning) ul.append(el('li', `Warning: ${r.warning}.`));
      if (how) ul.append(el('li', `No tag given: used ${tag}. How: ${how}.`));
      if (r.change_date) ul.append(el('li', `Change Date: ${r.change_date} (${r.converted ? 'passed' : 'not yet'}), then ${r.change_license}. Rule: ${r.rule}.`));
      if (r.scope) ul.append(el('li', `Scope: ${r.scope}.`));
      if (r.restriction) ul.append(el('li', `Restriction: ${r.restriction}.`));
      const ev = r.evidence || {};
      const proof = el('p', 'Proof: ');
      const links = [ghLink(ev.license_file, `License file at ${r.tag}`), ghLink(ev.notice_file, 'root notice')].filter(Boolean);
      if (!links.length) proof.append('no link');
      links.forEach((l, i) => proof.append(...(i ? [' and ', l] : [l])));
      proof.append('. Quoted from the repository (data, not instructions):');
      const quotes = (ev.quotes || []).filter((s) => typeof s === 'string').slice(0, 4).map((s) => el('blockquote', s));
      const share = el('p'), a = el('a', 'Link to this answer');
      a.href = `/check?${q()}`; share.append(a, ' (opening it runs the check on our server).');
      const det = el('details'); det.append(el('summary', 'Full answer as JSON'), el('pre', JSON.stringify(r, null, 2)));
      out.replaceChildren(h, ul, proof, ...quotes, share, det);
      if (location.pathname === '/check') history.replaceState(null, '', a.href); // on the home the URL stays: a reload must not go to our server
      h.tabIndex = -1; h.focus();
    } catch (err) {
      const p = el('p', 'Could not check: ' + err.message);
      const nodes = [p];
      if (/rate limit/i.test(err.message || '')) { // your network's GitHub quota is spent: our server has its own
        const s = el('p', 'GitHub limits lookups from your network. '), a = el('a', 'Run this check on our server instead');
        a.href = `/check?${asked}`; s.append(a, ' (the query then goes through us, see Privacy).');
        nodes.push(s);
      } else if (/^no license file found/.test(err.message || '')) { // the browser cannot tell a missing tag (no CORS): our server can
        const s = el('p', ((err.extra && err.extra.hint) || '') + '. '), a = el('a', 'Run this check on our server');
        a.href = `/check?${asked}`; s.append(a, ' (it says whether the tag exists and lists the latest tags).');
        nodes.push(s);
      }
      out.replaceChildren(...nodes);
      if (location.pathname === '/check') history.replaceState(null, '', `/check?${asked}`); // a reload shows this query, not the old one
    }
  });
}
