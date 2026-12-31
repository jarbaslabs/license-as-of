// Home and /check page, with JavaScript: the check runs in the browser, straight to GitHub (raw.githubusercontent.com,
// api.github.com, github.com feeds). The query is not sent to our server. Without JavaScript the form goes to /check.
import { fetchFacts, answer, resolveTag } from './fetch.js';

const f = document.getElementById('f');
if (f) {
  let out = document.getElementById('out');
  if (!out) { out = document.createElement('div'); out.id = 'out'; out.setAttribute('aria-live', 'polite'); f.after(out); }
  if (!f.date.value) f.date.value = new Date().toISOString().slice(0, 10);
  const el = (tag, text) => { const e = document.createElement(tag); if (text != null) e.textContent = text; return e; };
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    document.getElementById('result')?.remove(); // /check page: the server's answer must not stay next to a new one
    out.replaceChildren(el('p', 'Checking...'));
    const d = Object.fromEntries(new FormData(f));
    const repo = (d.repo || '').trim(), date = d.date || new Date().toISOString().slice(0, 10), path = (d.path || '').trim();
    let tag = (d.tag || '').trim(), how = null, release = null;
    try {
      if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Error('Enter the repository as owner/name, for example hashicorp/terraform.');
      if (!tag) { const res = await resolveTag(repo, date); tag = res.tag; how = res.how; release = res.release || null; }
      const r = answer(await fetchFacts({ repo, tag, paths: path ? [path] : [], release }), date);
      const h = el('h2', `${r.repo}@${r.tag} on ${r.query_date}: ${r.license_on_date ?? 'not recognised'}`);
      const ul = el('ul');
      if (how) ul.append(el('li', `No tag given: used ${tag}. How: ${how}.`));
      if (r.change_date) ul.append(el('li', `Change Date: ${r.change_date} (${r.converted ? 'passed' : 'not yet'}), then ${r.change_license}. Rule: ${r.rule}.`));
      if (r.scope) ul.append(el('li', `Scope: ${r.scope}.`));
      const share = el('p'), a = el('a', 'Link to this answer');
      const q = new URLSearchParams(Object.entries({ repo, tag, date, path }).filter(([, v]) => v));
      a.href = `/check?${q}`; share.append(a, ' (opening it runs the check on our server).');
      const pre = el('pre', JSON.stringify(r, null, 2));
      out.replaceChildren(h, ul, share, pre);
      if (location.pathname === '/check') history.replaceState(null, '', a.href); // on the home the URL stays: a reload must not go to our server
      h.tabIndex = -1; h.focus();
    } catch (err) { out.replaceChildren(el('p', 'Could not check: ' + err.message)); }
  });
}
