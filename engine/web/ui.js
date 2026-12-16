// Small shared widgets: number fields with − / + buttons, and the hover card (item, rune, summoner, ability details).

import { esc } from './tooltip.js';
import { sourceIcon, sourceName } from './model.js';

export function effectIcon(key) {
  const [kind, alias, slot] = key.split(':');
  if (kind === 'champion' && ['Q', 'W', 'E', 'R', 'P'].includes(slot)) {
    return `<img class="effect-icon" src="/images/cdragon/pbe/abilities/${esc(alias)}_${slot}.png" alt="" title="${esc(alias)} ${slot}">`;
  }
  const src = sourceIcon(key);
  return src ? `<img class="effect-icon" src="${esc(src)}" alt="" data-tip="${esc(key)}" aria-label="${esc(sourceName(key))}">` : '';
}

/**
 * A number field with − and + buttons. `attrs` are the input's data attributes (the page's handlers read them);
 * the buttons change the value within min..max and fire the same "input" event as typing.
 */
export function stepper(attrs, value, { min = 0, max = null, step = 1, placeholder = '', wide = false } = {}) {
  const lim = `${min !== null ? `min="${min}"` : ''} ${max !== null && Number.isFinite(max) ? `max="${max}"` : ''}`;
  return `<span class="stepper${wide ? ' wide' : ''}"><button type="button" class="st" data-st="-1" tabindex="-1" aria-label="less">−</button>`
    + `<input type="number" ${attrs} ${lim} step="${step}" value="${value ?? ''}" placeholder="${esc(placeholder)}">`
    + `<button type="button" class="st" data-st="1" tabindex="-1" aria-label="more">+</button></span>`;
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('.stepper .st');
  if (!b) return;
  const input = b.parentElement.querySelector('input');
  const step = Number(input.step) || 1;
  const min = input.min === '' ? -Infinity : Number(input.min);
  const max = input.max === '' ? Infinity : Number(input.max);
  // an empty optional field starts from its hint (placeholder), e.g. "15" knives
  const cur = input.value === '' ? Number(input.placeholder) || Math.max(0, min) : Number(input.value);
  const next = Math.min(max, Math.max(min, Number((cur + Number(b.dataset.st) * step).toFixed(3))));
  if (input.value !== '' && next === cur) return;
  input.value = String(next);
  input.dispatchEvent(new Event('input', { bubbles: true }));
});

// ------------------------------------------------------------------ hover card
let provider = () => null;
/** fn(tip, element) -> HTML of the hover card, or null. `tip` is the element's data-tip ("item:3089", "spell:0:Q"...). */
export const setTipProvider = (fn) => (provider = fn);

const card = document.createElement('div');
card.className = 'hovercard';
card.hidden = true;
document.body.append(card);
let current = null;

function place(e) {
  const pad = 14;
  const r = card.getBoundingClientRect();
  let x = e.clientX + pad;
  let y = e.clientY + pad;
  if (x + r.width > innerWidth - 8) x = Math.max(8, e.clientX - r.width - pad);
  if (y + r.height > innerHeight - 8) y = Math.max(8, innerHeight - r.height - 8);
  card.style.left = `${x}px`;
  card.style.top = `${y}px`;
}
document.addEventListener('mouseover', (e) => {
  const el = e.target.closest?.('[data-tip]');
  if (el === current) return;
  current = el;
  const html = el ? provider(el.dataset.tip, el) : null;
  if (!html) { card.hidden = true; return; }
  card.innerHTML = html;
  card.hidden = false;
  place(e);
});
document.addEventListener('mousemove', (e) => { if (!card.hidden) place(e); });
const hide = () => { card.hidden = true; current = null; };
document.addEventListener('scroll', hide, true);
document.addEventListener('mousedown', hide);
