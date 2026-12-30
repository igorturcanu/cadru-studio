// Markdown sigur: totul se scapă întâi, apoi adăugăm doar etichetele noastre.
export const scapa = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function inline(t) {
  return t.replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (m, a, u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${a}</a>`);
}
export function md(text) {
  const parti = String(text || '').split(/```/);
  return parti.map((p, i) => {
    if (i % 2) { const nl = p.indexOf('\n'); const limba = nl > 0 ? p.slice(0, nl).trim() : ''; const cod = nl >= 0 && /^[\w+-]*$/.test(limba) ? p.slice(nl + 1) : p; return `<div class="bloc-cod"><button class="copiaza" type="button">Copiază</button><pre><code>${scapa(cod.replace(/\n$/, ''))}</code></pre></div>`; }
    const linii = scapa(p).split('\n'); let h = '', lista = null;
    const inchide = () => { if (lista) { h += `</${lista}>`; lista = null; } };
    for (const l of linii) {
      let m;
      if ((m = l.match(/^(#{1,4})\s+(.*)/))) { inchide(); h += `<h${m[1].length + 2}>${inline(m[2])}</h${m[1].length + 2}>`; }
      else if ((m = l.match(/^\s*[-*]\s+(.*)/))) { if (lista !== 'ul') { inchide(); h += '<ul>'; lista = 'ul'; } h += `<li>${inline(m[1])}</li>`; }
      else if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) { if (lista !== 'ol') { inchide(); h += '<ol>'; lista = 'ol'; } h += `<li>${inline(m[1])}</li>`; }
      else if (!l.trim()) { inchide(); }
      else { inchide(); h += `<p>${inline(l)}</p>`; }
    }
    inchide(); return h;
  }).join('');
}
