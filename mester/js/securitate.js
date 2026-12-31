// Paznicul codului, în browser: aceleași verificări ca tools/securitate_cod.py, pe fișierele din spațiul de lucru.
// Nu rulează nimic și nu trimite nimic pe internet. O cheie găsită apare doar ca fișier:rând și tip, niciodată valoarea.
const CHEI = [
  ['cheie Google/Gemini', /AIza[0-9A-Za-z_-]{35}/],
  ['token GitHub', /\b(ghp|gho|ghs|ghu)_[0-9A-Za-z]{36}\b|github_pat_[0-9A-Za-z_]{40,}/],
  ['cheie OpenAI/Anthropic', /\bsk-(ant-)?[A-Za-z0-9_-]{24,}/],
  ['cheie AWS', /\bAKIA[0-9A-Z]{16}\b/],
  ['cheie privată', /-----BEGIN (RSA |EC |OPENSSH |)PRIVATE KEY-----/],
  ['token Slack', /\bxox[baprs]-[0-9A-Za-z-]{10,}/],
];
const DIN_AFARA = /\$\{\{\s*([^}]*\b(inputs\.|github\.event\.|steps\.[\w-]+\.outputs\.|github\.head_ref)[^}]*)\}\}/g;
const SIGUR = /\.(number|id|run_id|run_number)\s*$|github\.event_name|github\.event\.(issue|pull_request|comment)\.user\.login/;
const SCRIPT_EXTERN = /<script[^>]+src=["'](https?:)?\/\/([^/"']+)/gi;
const BLANK = /<a\b[^>]*target=["']_blank["'][^>]*>/gi;
const EVAL = /(^|[^\w.])(eval\s*\(|new\s+Function\s*\()/;
// innerHTML cu text lipit (${…} sau + variabilă), fără o funcție de curățare pe același rând
const htmlPericulos = (l) => /\.(innerHTML|outerHTML)\s*\+?=|insertAdjacentHTML\(/.test(l) && /\$\{|['"`]\s*\+\s*[\w(]|\+=\s*[\w(]/.test(l) && !/scapa\(|esc\(|escape|sanitize|DOMPurify|textContent/i.test(l);
export const ORDINE = ['CRITIC', 'MARE', 'MEDIU', 'MIC'];

function dinAfara(t) { const r = []; for (const m of t.matchAll(DIN_AFARA)) if (!SIGUR.test(m[1].trim())) r.push(m[1].trim()); return r; }

function workflow(cale, linii) {
  const rez = []; let inRun = false, indRun = 0;
  linii.forEach((l, k) => {
    const i = k + 1; if (!l.trim() || l.trim().startsWith('#')) return;
    const ind = l.length - l.trimStart().length; const m = l.match(/^\s*(-\s+)?run:\s*(.*)$/);
    if (m) { indRun = ind + (m[1] ? m[1].length : 0); const rest = m[2]; if (rest && !['|', '>', '|-', '>-'].includes(rest)) { dinAfara(rest).forEach(x => rez.push(['MARE', cale, i, `\${{ ${x} }} lipit direct în run: textul poate rula comenzi. Pune-l în env: și folosește "$VARIABILA".`])); inRun = false; } else inRun = true; return; }
    if (inRun && ind <= indRun) inRun = false;
    if (inRun) dinAfara(l).forEach(x => rez.push(['MARE', cale, i, `\${{ ${x} }} lipit direct în run: textul poate rula comenzi. Pune-l în env: și folosește "$VARIABILA".`]));
  });
  if (!linii.some(l => /^\s*permissions\s*:/.test(l))) rez.push(['MEDIU', cale, 1, 'workflow fără permissions: primește drepturile implicite, poate prea multe.']);
  return rez;
}

export function verificaSecuritate(fis) {
  const rez = [];
  for (const [cale, t] of fis) {
    if (t.length > 2_000_000) continue;
    const linii = t.split('\n'); const exemplu = /\.(example|md)$/.test(cale) || /\/teste?\//.test(cale) || /\/test_/.test(cale);
    linii.forEach((l, k) => {
      const i = k + 1;
      if (!exemplu) for (const [tip, re] of CHEI) if (re.test(l)) rez.push(['CRITIC', cale, i, `${tip} scăpată în cod (valoarea nu o arăt). Scoate-o, schimb-o la furnizor și pune-o în Setări sau în Secrets.`]);
      if (/\.html?$/.test(cale)) {
        for (const m of l.matchAll(SCRIPT_EXTERN)) rez.push(['MEDIU', cale, i, m[1] === 'http:' ? `script încărcat prin http:// de la ${m[2]}: oricine de pe rețea îl poate schimba.` : `script de pe alt site (${m[2]}): pune-l local sau adaugă integrity="sha384-…".`]);
        for (const m of l.matchAll(BLANK)) if (!/noopener|noreferrer/.test(m[0])) rez.push(['MIC', cale, i, 'link target="_blank" fără rel="noopener".']);
      }
      if (/\.(m?js|html?)$/.test(cale) && !exemplu) {
        if (EVAL.test(l)) rez.push(['MIC', cale, i, 'eval / new Function: rulează text ca și cod; verifică de unde vine textul.']);
        if (htmlPericulos(l)) rez.push(['MIC', cale, i, 'de verificat: innerHTML cu text lipit; dacă textul vine de la utilizator, din fișiere sau de la AI, poate rula cod. Folosește textContent sau curăță textul.']);
      }
    });
    if (/^\/?\.github\/workflows\/.+\.ya?ml$/.test(cale)) rez.push(...workflow(cale, linii));
  }
  return rez.sort((a, b) => ORDINE.indexOf(a[0]) - ORDINE.indexOf(b[0]) || a[1].localeCompare(b[1]) || a[2] - b[2]);
}

export function raportSecuritate(rez, nrFisiere) {
  const n = Object.fromEntries(ORDINE.map(g => [g, rez.filter(x => x[0] === g).length]));
  const sus = !n.CRITIC && !n.MARE ? '✅ Nimic CRITIC sau MARE.' : '🛑 Sunt probleme CRITICE sau MARI: repară-le întâi.';
  let t = `## 🛡️ Paznicul codului\n${sus} Am verificat ${nrFisiere} fișiere. CRITIC ${n.CRITIC} · MARE ${n.MARE} · MEDIU ${n.MEDIU} · MIC ${n.MIC}\n`;
  for (const g of ORDINE) { const l = rez.filter(x => x[0] === g); if (l.length) t += `\n**${g}**\n` + l.slice(0, 40).map(([, f, r, m]) => `- \`${f}:${r}\` ${m}`).join('\n') + (l.length > 40 ? `\n- … încă ${l.length - 40}` : '') + '\n'; }
  return t;
}
