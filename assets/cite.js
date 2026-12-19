// The box that says how to cite a tool: the same reference in three styles, a file for Zotero or EndNote, and a line of thanks.
// Each page gives the title, the address and the kind (tool or data) in the box itself.
const es = typeof document !== 'undefined' && document.documentElement.lang.startsWith('es');
const two = n => String(n).padStart(2, '0');

export function reference({ title, path, kind = 'tool', year, key }, day = new Date(), spanish = es) {
  const url = `https://omar-rosales.github.io/${path}`, iso = [day.getFullYear(), two(day.getMonth() + 1), two(day.getDate())];
  const seen = day.toLocaleDateString(spanish ? 'es-MX' : 'en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const what = spanish ? { tool: 'Aplicación web', data: 'Conjunto de datos' } : { tool: 'Web application', data: 'Data set' };
  return {
    // Journals in Spanish mostly use Vancouver, and medical journals in English use AMA
    first: spanish ? `Rosales O. ${title} [Internet]. ${year} [citado el ${seen}]. Disponible en: ${url}` : `Rosales O. ${title}. ${year}. Accessed ${seen}. ${url}`,
    apa: `Rosales, O. (${year}). ${title} [${what[kind]}]. ${url}`,
    bibtex: `@misc{${key},\n  author = {Rosales, Omar},\n  title = {{${title}}},\n  year = {${year}},\n  howpublished = {\\url{${url}}},\n  note = {${spanish ? 'Consultado' : 'Accessed'} ${iso.join('-')}}\n}`,
    ris: ['TY  - ' + (kind === 'data' ? 'DATA' : 'COMP'), 'AU  - Rosales, Omar', `TI  - ${title}`, `PY  - ${year}`, `UR  - ${url}`, `Y2  - ${iso.join('/')}`, `LA  - ${spanish ? 'es' : 'en'}`, 'ER  - ', ''].join('\r\n'),
  };
}

function start(box) {
  const texts = reference(box.dataset), out = box.querySelector('.ref'), styles = [...box.querySelectorAll('.chips button')];
  const show = style => { out.textContent = texts[style]; out.classList.toggle('code', style === 'bibtex'); for (const b of styles) b.setAttribute('aria-pressed', b.value === style); };
  for (const b of styles) b.onclick = () => show(b.value);
  show('first');
  for (const b of box.querySelectorAll('[data-copy]')) b.onclick = async () => {
    const was = b.textContent, from = box.querySelector(b.dataset.copy);
    try { await navigator.clipboard.writeText(from.textContent); b.textContent = es ? 'Copiado' : 'Copied'; }
    catch { getSelection().selectAllChildren(from); b.textContent = es ? 'Seleccionado, ahora cópialo' : 'Selected, now copy it'; }
    setTimeout(() => { b.textContent = was; }, 2500);
  };
  box.querySelector('[data-ris]').onclick = () => {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([texts.ris], { type: 'application/x-research-info-systems' })), download: `${box.dataset.key}.ris` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
  };
}
if (typeof document !== 'undefined') for (const box of document.querySelectorAll('.citing')) start(box);
