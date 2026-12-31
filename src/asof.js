// License As-Of core: pure, no dependencies.
// Given the license text found at a git tag, the tag publish date and a query date,
// return which license applied on that date and why.

const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

// Change License names as written in BUSL parameter blocks -> SPDX id.
const SPDX_NAMES = [
  [/mozilla public license[, ]*(version )?2\.0|\bmpl[- ]?(v(ersion)? ?)?2(\.0)?\b/i, 'MPL-2.0'],
  [/apache( license)?[, ]*(version |v)?2(\.0)?|\bapache-2\.0\b|\balv2\b/i, 'Apache-2.0'],
  [/\b(agpl|gnu affero general public license)[^\n]*(v(ersion)? ?)?3/i, 'AGPL-3.0-only'],
  [/\b(lgpl|gnu lesser general public license)[^\n]*(v(ersion)? ?)?3/i, 'LGPL-3.0-only'],
  [/\b(gpl|gnu general public license)[^\n]*(v(ersion)? ?)?3/i, 'GPL-3.0-only'],
  [/\b(gpl|gnu general public license)[^\n]*(v(ersion)? ?)?2/i, 'GPL-2.0-only'],
  [/\bmit\b/i, 'MIT'],
  [/\bbsd[- ]?3/i, 'BSD-3-Clause'],
];

export function nameToSpdx(name) {
  if (!name) return null;
  name = String(name).slice(0, 1000);
  for (const [re, id] of SPDX_NAMES) if (re.test(name)) return id;
  return null;
}

export function parseDate(d) {
  if (d instanceof Date) return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || ''));
  if (!m) throw new Error(`bad date: ${d}`);
  const r = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  // Date.UTC rolls over (2026-02-31 -> 2026-03-03); a calendar date that does not exist is an error, never a guess.
  if (r.getUTCFullYear() !== +m[1] || r.getUTCMonth() !== +m[2] - 1 || r.getUTCDate() !== +m[3]) throw new Error(`bad date: ${m[0]}`);
  return r;
}

/** True only for a YYYY-MM-DD string that is a real calendar date. */
export function isRealDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  try { parseDate(s); return true; } catch { return false; }
}

export function iso(d) {
  return d.toISOString().slice(0, 10);
}

// Anniversary; a Feb 29 start maps to Feb 28 (the last day that is still inside the term).
export function addYears(d, n) {
  const y = d.getUTCFullYear() + n, m = d.getUTCMonth(), day = d.getUTCDate();
  const r = new Date(Date.UTC(y, m, day));
  return r.getUTCMonth() === m ? r : new Date(Date.UTC(y, m + 1, 0));
}

function field(text, name) {
  // "Change Date:   2027-04-01" possibly continued on the next indented line(s).
  const re = new RegExp(`^[ \\t>*_-]*${name}[*_]*[ \\t]*:[*_]*[ \\t]*(.+(?:\\n[ \\t]{2,}\\S.*)*)`, 'im');
  const m = re.exec(text);
  // Capped: the value feeds [^\n]* regexes (nameToSpdx), quadratic on a hostile 256 KB 'gpl gpl ...' line (49 s CPU).
  return m ? m[1].slice(0, 1000).replace(/\s+/g, ' ').trim() : null;
}

function yearsIn(s) {
  const m = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b[ -]*(?:\(\d+\)\s*)?years?/i.exec(s || '');
  if (!m) return null;
  return /^\d+$/.test(m[1]) ? +m[1] : WORDS[m[1].toLowerCase()];
}

function ordinalAnniversary(s) {
  const m = /\b(first|second|third|fourth|fifth)\s+anniversary/i.exec(s || '');
  return m ? { first: 1, second: 2, third: 3, fourth: 4, fifth: 5 }[m[1].toLowerCase()] : null;
}

function quote(text, needle) {
  if (!needle) return null;
  const line = text.split('\n').find((l) => l.includes(needle));
  return line ? line.trim().slice(0, 300) : null; // a hostile 256 KB line would otherwise be echoed in every answer
}

// Identify the license family and its conversion parameters from text.
export function parseLicense(text) {
  const t = String(text || '');
  const head = t.slice(0, 4000);

  if (/business source license/i.test(head) || /^[ \t]*Change Date[ \t]*:/im.test(t)) {
    const changeDateRaw = field(t, 'Change Date');
    const changeLicenseRaw = field(t, 'Change License');
    const fixed = changeDateRaw && /(\d{4}-\d{2}-\d{2})/.exec(changeDateRaw);
    return {
      family: 'BUSL',
      spdx: 'BUSL-1.1',
      changeDateRaw,
      changeLicenseRaw,
      changeLicense: nameToSpdx(changeLicenseRaw),
      fixedDate: fixed ? fixed[1] : null,
      relativeYears: fixed ? null : yearsIn(changeDateRaw) ?? ordinalAnniversary(changeDateRaw),
      licensedWork: field(t, 'Licensed Work'),
      evidence: [quote(t, changeDateRaw), quote(t, changeLicenseRaw)].filter(Boolean),
    };
  }

  const fsl = /functional source license,?\s*version\s*(1\.[01])/i.exec(head) || (/\bFSL-1\.[01]/.exec(head) && [null, /FSL-1\.(\d)/.exec(head)[0].slice(4)]);
  const fcl = /fair core license,?\s*version\s*(1\.0)/i.exec(head) || (/\bFCL-1\.0/.test(head) && [null, '1.0']);
  if (fsl || fcl) {
    const isFsl = !!fsl;
    const ver = (fsl || fcl)[1];
    // Future License: the text names Apache 2.0 or MIT; SPDX ids carry it too.
    const fut = /FSL-1\.[01]-(Apache-2\.0|ALv2|MIT)|FCL-1\.0-(ALv2|MIT)/i.exec(t);
    let future = fut ? ((fut[1] || fut[2]).toUpperCase() === 'MIT' ? 'MIT' : 'Apache-2.0') : null;
    if (!future) {
      const fl = /future license[\s\S]{0,600}/i.exec(t);
      future = fl ? (/\bMIT\b/.test(fl[0]) ? 'MIT' : /apache/i.test(fl[0]) ? 'Apache-2.0' : null) : null;
    }
    const base = isFsl ? `FSL-${ver}` : 'FCL-1.0';
    const suffix = future === 'MIT' ? 'MIT' : isFsl ? 'Apache-2.0' : 'ALv2';
    return {
      family: isFsl ? 'FSL' : 'FCL',
      spdx: future ? `${base}-${suffix}` : base,
      changeDateRaw: 'second anniversary of the date the software was made available',
      changeLicenseRaw: future,
      changeLicense: future,
      fixedDate: null,
      relativeYears: 2,
      evidence: [quote(t, (fsl || fcl)[0] || base), quote(t, 'anniversary')].filter(Boolean),
    };
  }

  const notice = detectNotice(head);
  if (notice) return notice;

  const plain = detectPlain(head);
  if (!plain) return { family: 'unknown', spdx: null, evidence: [] };
  // Commons Clause (n8n up to 0.168.x, SUL since 0.169.0; checked 31/12): a condition on top of Apache/MIT that forbids selling the
  // software. Answering plain "Apache-2.0" would be wrong; not on the SPDX list, hence LicenseRef.
  const cc = /[\u201c"]?commons clause[\u201d"]? license condition/i.exec(head);
  if (cc) {
    return { family: 'permanent', spdx: `${plain.id} AND LicenseRef-Commons-Clause`,
      restriction: 'Commons Clause: the license does not grant the right to Sell the software (not an open-source license)',
      evidence: [lineAt(head, cc.index), lineAt(head, plain.i)].filter(Boolean).map((l) => l.slice(0, 300)) };
  }
  // n8n 1.0+: SUL for the repository, files with ".ee." in their name under the n8n Enterprise License.
  if (plain.id === 'SUL-1.0' && /\.ee\./.test(head) && /n8n enterprise license/i.test(head)) {
    const x = /^.*\.ee\..*$/m.exec(head);
    return { family: 'permanent', spdx: 'SUL-1.0', scope: 'repository default (files with ".ee." in their name are under the n8n Enterprise License)',
      exceptions: [{ path: '*.ee.*', licenses: ['LicenseRef-n8n-Enterprise-License'] }],
      evidence: [...new Set([lineAt(head, sulTitle(head)), x && x[0].trim()].filter(Boolean).map((l) => l.slice(0, 300)))] };
  }
  // Proof: the line that NAMES the license (e.g. "Mozilla Public License, version 2.0"), then the first line if different.
  const first = head.split('\n').find((l) => l.trim()).trim();
  const named = lineAt(head, plain.i);
  const mitTitle = plain.id === 'MIT' ? (/^[ \t#*]*(?:the )?mit license\b.*$/im.exec(head) || [null])[0] : null;
  const evidence = [...new Set([mitTitle && mitTitle.trim(), named, first].filter(Boolean))].map((l) => l.slice(0, 300));
  return { family: 'permanent', spdx: plain.id, evidence };
}

// Names used inside multi-license notices -> SPDX id (LicenseRef- when the license is not on the SPDX list).
const NOTICE_NAMES = [
  [/redis source available license,? v(?:ersion)?\s*2|\bRSAL ?v?2\b/i, 'LicenseRef-RSALv2'],
  [/server side public license,? v(?:ersion)?\s*1|\bSSPL ?v?1\b/i, 'SSPL-1.0'],
  [/affero general public license,? v(?:ersion)?\s*3(?:\.0)?\s*only|AGPL-3\.0-only/i, 'AGPL-3.0-only'],
  [/affero general public license,? v(?:ersion)?\s*3|\bAGPL ?v?3\b/i, 'AGPL-3.0'],
  [/elastic license,? (?:v(?:ersion)?\s*)?2\.0/i, 'Elastic-2.0'],
  [/elastic license(?!,? (?:v(?:ersion)?\s*)?2)/i, 'LicenseRef-Elastic-License'],
  [/apache license,? (?:v(?:ersion)?\s*)?2\.0(?! compatible)/i, 'Apache-2.0'],
  [/\bBSD ?v?3\b|bsd[- ]3[- ]clause/i, 'BSD-3-Clause'],
];

function namesIn(span) {
  const found = [];
  for (const [re, id] of NOTICE_NAMES) {
    const m = re.exec(span);
    if (m && !found.some((f) => f.id === id || (f.id === 'AGPL-3.0-only' && id === 'AGPL-3.0'))) found.push({ i: m.index, id });
  }
  return found.sort((a, b) => a.i - b.i).map((f) => f.id);
}

// Repository-level notices that name several licenses instead of carrying one license text:
// "subject to the user's choice of A or B" (Redis 7.4+) and "The default throughout the repository is a dual license
// under A and B" (Elasticsearch). Returns the choice as an SPDX OR expression, plus what the notice says lies outside it.
function detectNotice(h) {
  const t = h.slice(0, 2500).replace(/\s+/g, ' ');
  const sentences = t.split(/(?<=\.)\s+(?=[A-Z(])/);
  const find = (re) => sentences.find((x) => re.test(x));
  let kind = 'choice', re = /\b(?:user's|your) choice of:? ([^]{0,400}?)(?:,? as follows|\.?$)/i, sentence = find(re);
  if (!sentence) { kind = 'default'; re = /\bthe default (?:license )?throughout the repository is ([^]{0,300}?)(?:,? unless|\.?$)/i; sentence = find(re); }
  if (!sentence) return null;
  const licenses = namesIn(re.exec(sentence)[1]);
  if (!licenses.length) return null;
  const out = { family: 'permanent', spdx: licenses.join(' OR '), licenses, choice: licenses.length > 1, notice: kind, evidence: [sentence.trim().replace(/(as follows):?\s*\d*\.?$/, '$1.')] };
  if (kind === 'default') {
    out.scope = 'repository default (files whose header names another license differ)';
    const x = find(/\bfound only in the [\w-]+ (?:directory|folder)/i);
    if (x) { out.exceptions = [{ path: /found only in the ([\w-]+)/i.exec(x)[1], licenses: namesIn(x) }]; out.evidence.push(x.trim()); }
  }
  const prior = find(/\b(?:prior|earlier) releases remain/i);
  if (prior) out.evidence.push(prior.trim());
  return out;
}

// The SUL title line, not the first mention (n8n 1.70.0: the first mention says .ee. files are NOT under SUL).
const sulTitle = (h) => { const m = /^#+[ \t]*sustainable use license/im.exec(h); return m ? m.index : /sustainable use license/i.exec(h).index; };

function lineAt(text, i) {
  const a = text.lastIndexOf('\n', i - 1) + 1, b = text.indexOf('\n', i);
  return text.slice(a, b < 0 ? undefined : b).trim() || null;
}

// The license whose title appears FIRST wins: MPL-2.0 and Apache texts mention the GNU licenses further down.
function detectPlain(h) {
  const rules = [
    [/server side public license/i, () => 'SSPL-1.0'],
    [/elastic license 2\.0/i, () => 'Elastic-2.0'],
    [/gnu affero general public license/i, () => 'AGPL-3.0-only'],
    [/gnu lesser general public license/i, () => (/version 2\.1/i.test(h) ? 'LGPL-2.1-only' : 'LGPL-3.0-only')],
    [/gnu general public license/i, () => (/version 2/i.test(h) && !/version 3/i.test(h) ? 'GPL-2.0-only' : 'GPL-3.0-only')],
    [/mozilla public license,?\s*(version|v\.?)\s*2\.0/i, () => 'MPL-2.0'],
    [/apache license,?\s*version 2\.0/i, () => 'Apache-2.0'],
    [/permission is hereby granted, free of charge/i, () => 'MIT'],
    [/redistribution and use in source and binary forms/i, () => (/neither the name/i.test(h) ? 'BSD-3-Clause' : 'BSD-2-Clause')],
    [/this is free and unencumbered software/i, () => 'Unlicense'],
    [/^\s*isc license/im, () => 'ISC'],
    [/sustainable use license/i, () => 'SUL-1.0'],
    // Proprietary, no conversion (CockroachDB v24.3+ root LICENSE, checked 31/12).
    [/^\s*cockroachdb software license\s*$/im, () => 'LicenseRef-CockroachDB-Software-License'],
  ];
  let best = null;
  for (const [re, id] of rules) {
    const m = re.exec(h);
    if (m && (!best || m.index < best.i)) best = { i: m.index, id };
  }
  return best ? { id: best.id(), i: best.i } : null;
}

/**
 * licenseAsOf({ text, published, date, source? })
 * text: license file content at the tag; published: tag/release date (YYYY-MM-DD);
 * date: the date being asked about; source: optional URL of the text (goes into evidence).
 */
export function licenseAsOf({ text, published, date, source = null }) {
  const p = parseLicense(text);
  const q = parseDate(date);
  const base = {
    query_date: iso(q),
    published: published ? iso(parseDate(published)) : null,
    source_license: p.spdx,
    family: p.family,
    evidence: { source, quotes: p.evidence },
  };
  if (p.family === 'permanent' || p.family === 'unknown') {
    const multi = { ...(p.licenses ? { licenses: p.licenses, choice: p.choice, notice: p.notice } : {}), ...(p.scope ? { scope: p.scope } : {}), ...(p.exceptions ? { exceptions: p.exceptions } : {}), ...(p.restriction ? { restriction: p.restriction } : {}) };
    return { ...base, license_on_date: p.spdx, spdx: p.spdx, change_date: null, change_license: null, rule: null,
      converted: false, converts: p.family === 'unknown' ? null : false, ...multi,
      note: p.family === 'unknown' ? 'license text not recognised; read it by hand'
        : p.choice ? `no time-based conversion; the notice offers a choice of ${p.licenses.length} licenses` : 'no time-based conversion' };
  }

  const pub = published ? parseDate(published) : null;
  let change = null, rule, note;
  if (p.family === 'BUSL') {
    // BUSL 1.1: the Change Date is the date in the parameters or the fourth anniversary
    // of first public distribution of the version, whichever comes first.
    const cap = pub ? addYears(pub, 4) : null;
    if (p.fixedDate) {
      const fixed = parseDate(p.fixedDate);
      if (cap && cap < fixed) { change = cap; rule = 'whichever-first'; note = `fixed Change Date ${p.fixedDate} is after the 4th anniversary of publication, which wins`; }
      else { change = fixed; rule = 'fixed'; }
    } else if (p.relativeYears) {
      if (!pub) throw new Error('relative Change Date needs the publish date');
      const n = Math.min(p.relativeYears, 4);
      change = addYears(pub, n); rule = 'relative';
    } else if (cap) {
      change = cap; rule = 'whichever-first'; note = 'Change Date not parsed; using the BUSL 4-year cap';
    }
  } else {
    if (!pub) throw new Error('FSL/FCL needs the publish date');
    change = addYears(pub, p.relativeYears); rule = 'relative';
  }

  const converted = change ? q >= change : false;
  const changeLicense = p.changeLicense || p.changeLicenseRaw || null;
  return {
    ...base,
    license_on_date: converted ? changeLicense : p.spdx,
    spdx: converted ? changeLicense : p.spdx,
    change_date: change ? iso(change) : null,
    change_license: changeLicense,
    change_date_text: p.changeDateRaw || null,
    rule,
    converted,
    converts: !!change,
    ...(note ? { note } : {}),
  };
}
