import '@fontsource/atkinson-hyperlegible-next/400.css';
import '@fontsource/atkinson-hyperlegible-next/600.css';
import '@fontsource/atkinson-hyperlegible-next/700.css';
import '@fontsource/atkinson-hyperlegible-mono/400.css';
import '@fontsource/atkinson-hyperlegible-mono/500.css';
// Japanese text only (see :lang(ja) in style.css); unicode-range subsets load on demand.
import '@fontsource/noto-sans-jp/400.css';
import '@fontsource/noto-sans-jp/600.css';
import '@fontsource/noto-sans-jp/700.css';
import { COUNTRIES, generatePersona, getCountry } from './countries';
import type { CountryModule, Field, GenerateOptions, Persona } from './core/types';
import { randomSeed } from './core/rng';
import { download, toCsv } from './export';
import { latinise, NON_LATIN } from './core/latin';
import { POSTAL_ADDRESS_FIELDS, postalAddressXml } from './core/iso20022';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const form = $<HTMLFormElement>('controls');
const countryBtn = $<HTMLButtonElement>('country');
const countryPop = $<HTMLDivElement>('countryPop');
const countrySearch = $<HTMLInputElement>('countrySearch');
const countryList = $<HTMLUListElement>('countryList');
const genderGroup = $<HTMLDivElement>('gender');
const bankSelect = $<HTMLSelectElement>('bank');
const minAgeInput = $<HTMLInputElement>('minAge');
const maxAgeInput = $<HTMLInputElement>('maxAge');
const seedInput = $<HTMLInputElement>('seed');
const filtersEl = $<HTMLDivElement>('filters');
const filtersToggle = $<HTMLButtonElement>('filtersToggle');
const personaEl = $<HTMLElement>('persona');
const railEl = $<HTMLElement>('rail');
const railToggle = $<HTMLButtonElement>('railToggle');
const railClose = $<HTMLButtonElement>('railClose');
const historyEl = $<HTMLOListElement>('history');
const historyCount = $<HTMLSpanElement>('historyCount');
const historyEmpty = $<HTMLParagraphElement>('historyEmpty');
const barCopyJson = $<HTMLButtonElement>('barCopyJson');
const exportOpen = $<HTMLButtonElement>('exportOpen');
const exportOpenSheet = $<HTMLButtonElement>('exportOpenSheet');
const drawer = $<HTMLDivElement>('drawer');
const scrim = $<HTMLDivElement>('scrim');
const batchCountInput = $<HTMLInputElement>('batchCount');
const previewEl = $<HTMLTableSectionElement>('preview');
const downloadBtn = $<HTMLButtonElement>('exportDownload');
const toastEl = $<HTMLDivElement>('toast');

const HISTORY_KEY = 'penny-profiles.history';
const ADDRESS_VIEW_KEY = 'penny-profiles.addressView';
const LATIN_KEY = 'penny-profiles.latinOnly';
const RAIL_KEY = 'penny-profiles.railOpen';

type AddressView = 'formatted' | 'iso';
let addressView: AddressView = localStorage.getItem(ADDRESS_VIEW_KEY) === 'iso' ? 'iso' : 'formatted';
let latinOnly = localStorage.getItem(LATIN_KEY) === 'true';
const storedRail = localStorage.getItem(RAIL_KEY);
let railOpen = storedRail === null ? matchMedia('(min-width: 1280px)').matches : storedRail === 'true';
const phone = matchMedia('(max-width: 760px)');
let recentSheetOpen = false;
let filtersOpen = false;

let countryCode = 'GB';
let gender: NonNullable<GenerateOptions['gender']> = 'any';
let current: Persona | undefined;
/** Detail cards opened on the phone layout, kept across re-renders. */
const openCards = new Set<string>();

type HistoryItem = { code: string; seed: number; bank?: string; name: string };
let history: HistoryItem[] = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]');

/** The persona as it should be shown and exported, honouring the Script control. */
const view = (p: Persona) => (latinOnly ? latinise(p) : p);
/** Whether switching to Latin changes anything, i.e. whether the Script control means anything. */
const hasNative = (p: Persona) => JSON.stringify(latinise(p)) !== JSON.stringify(p);

// ---------------------------------------------------------------- icons

const ICONS: Record<string, string> = {
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  code: '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
  bank: '<path d="m3 9 9-5 9 5M4 9h16M6 9v8M10 9v8M14 9v8M18 9v8M4 17h16M3 20h18"/>',
  sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  braces: '<path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h1M16 21h1a2 2 0 0 0 2-2v-5a2 2 0 0 1 2-2 2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1"/>',
};

/** An inline stroke icon; `stroke` is in pixels at the drawn size. */
const icon = (name: string, size = 18, stroke = 1.8) =>
  `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${((stroke * 24) / size).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;

document.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon!)));

// ---------------------------------------------------------------- helpers

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Identifiers get the mono face; words like "Checking" or a pinyin name stay in the text face. */
const looksLikeCode = (value: string) => /\d/.test(value) || /^[A-Z0-9]{6,}$/.test(value);
const notUsed = (value: string) => value.startsWith('Not used');
const isIban = (value: string) => /^[A-Z]{2}\d{2}[A-Z0-9 ]{11,}$/.test(value);

/** Language of each country's native script, for `lang` on values written in it. */
const LANG: Record<string, string> = {
  GR: 'el', UA: 'uk', BY: 'be', RU: 'ru', SA: 'ar', AE: 'ar', IL: 'he', IR: 'fa', CN: 'zh', JP: 'ja', KR: 'ko', PK: 'ur', IN: 'hi',
};
const langAttr = (value: string, code: string) => (NON_LATIN.test(value) && LANG[code] ? ` lang="${LANG[code]}"` : '');

/** "Branch (支店)" → main "Branch", native term "支店". Latin glosses stay part of the label. */
function splitLabel(label: string): { main: string; term?: string } {
  const m = /^(.*?)\s*\(([^)]*)\)\s*$/.exec(label);
  return m && NON_LATIN.test(m[2]) ? { main: m[1], term: m[2] } : { main: label };
}
function labelHtml(label: string, code: string): string {
  const { main, term } = splitLabel(label);
  return `${esc(main)}${term ? ` <span class="term"${langAttr(term, code)}>(${esc(term)})</span>` : ''}`;
}

/** Short form of a check for the phone layout: "ISO 13616 mod 97" → "mod 97". */
function shortCheck(check: string): string {
  const mod = /mod[ -]?\d+(?:[,-]\d+)?/i.exec(check);
  if (mod) return mod[0].toLowerCase();
  if (/modulus/i.test(check)) return 'Modulus';
  if (/luhn/i.test(check)) return 'Luhn';
  if (/check (digit|character|letter)/i.test(check)) return 'Check digit';
  if (/structure/i.test(check)) return 'Structure';
  return check;
}

const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const chip = (code: string) => `<span class="chip">${esc(code)}</span>`;
const copyButton = (label: string) =>
  `<button type="button" class="tile-btn" aria-label="Copy ${esc(label)}">${icon('copy')}<span class="copied-text">${icon('check', 14, 2.5)}Copied</span></button>`;

// ---------------------------------------------------------------- country combobox

const GROUPS = [...new Set(COUNTRIES.map((c) => c.group))];
let comboMatches: CountryModule[] = [];
let comboActive = 0;

function renderCountryButton(): void {
  const c = getCountry(countryCode);
  countryBtn.innerHTML = `${chip(c.code)}<span class="combo-name">${esc(c.name)}</span><span class="combo-cur">${esc(c.currency)}</span>${icon('chevron')}`;
}

function renderCountryList(): void {
  const q = countrySearch.value.trim().toLowerCase();
  const matches = COUNTRIES.filter((c) => !q || [c.name, c.code, c.currency].some((s) => s.toLowerCase().includes(q)));
  comboMatches = GROUPS.flatMap((g) => matches.filter((c) => c.group === g));
  comboActive = Math.min(Math.max(comboActive, 0), Math.max(comboMatches.length - 1, 0));
  countryList.innerHTML =
    GROUPS.map((g, gi) => {
      const items = comboMatches.filter((c) => c.group === g);
      if (!items.length) return '';
      return `<li role="presentation"><div class="group-label" id="cg-${gi}">${esc(g)}</div><ul role="group" aria-labelledby="cg-${gi}">${items
        .map(
          (c) =>
            `<li role="option" id="opt-${esc(c.code)}" data-code="${esc(c.code)}" aria-selected="${c.code === countryCode}"${c === comboMatches[comboActive] ? ' class="active"' : ''}>${chip(c.code)}<span class="combo-name">${esc(c.name)}</span>${c.basic ? '<span class="basic-tag">Basic</span>' : ''}<span class="combo-cur">${esc(c.currency)}</span></li>`,
        )
        .join('')}</ul></li>`;
    }).join('') || '<li role="presentation" class="combo-empty">No matching country</li>';
  const active = comboMatches[comboActive];
  if (active) {
    countrySearch.setAttribute('aria-activedescendant', `opt-${active.code}`);
    $(`opt-${active.code}`)?.scrollIntoView({ block: 'nearest' });
  } else countrySearch.removeAttribute('aria-activedescendant');
}

function openCombo(): void {
  countryPop.hidden = false;
  countryBtn.setAttribute('aria-expanded', 'true');
  countrySearch.value = '';
  comboActive = 0;
  renderCountryList();
  // Start on the current country.
  comboActive = Math.max(0, comboMatches.findIndex((c) => c.code === countryCode));
  renderCountryList();
  countrySearch.focus();
}

function closeCombo(returnFocus = true): void {
  if (countryPop.hidden) return;
  countryPop.hidden = true;
  countryBtn.setAttribute('aria-expanded', 'false');
  if (returnFocus) countryBtn.focus();
}

function selectCountry(code: string): void {
  closeCombo();
  countryCode = code;
  renderCountryButton();
  fillBanks(code);
  form.requestSubmit();
}

countryBtn.addEventListener('click', () => (countryPop.hidden ? openCombo() : closeCombo()));
countrySearch.addEventListener('input', () => {
  comboActive = 0;
  renderCountryList();
});
countrySearch.addEventListener('keydown', (e) => {
  const moves: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 };
  if (e.key in moves) {
    e.preventDefault();
    comboActive += moves[e.key];
    renderCountryList();
  } else if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault();
    comboActive = e.key === 'Home' ? 0 : comboMatches.length - 1;
    renderCountryList();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (comboMatches[comboActive]) selectCountry(comboMatches[comboActive].code);
  } else if (e.key === 'Tab') closeCombo(false);
});
// Keep focus in the search field while an option is clicked.
countryList.addEventListener('mousedown', (e) => e.preventDefault());
countryList.addEventListener('click', (e) => {
  const option = (e.target as HTMLElement).closest<HTMLElement>('[data-code]');
  if (option) selectCountry(option.dataset.code!);
});
document.addEventListener('mousedown', (e) => {
  if (!(e.target as HTMLElement).closest('.combo')) closeCombo(false);
});

// ---------------------------------------------------------------- generator settings

/** Lists the selected country's banks, keeping `selected` if that country offers it. */
function fillBanks(code: string, selected = 'any'): void {
  bankSelect.replaceChildren(new Option('Any bank', 'any'), ...getCountry(code).banks.map((name) => new Option(name, name)));
  bankSelect.value = getCountry(code).banks.includes(selected) ? selected : 'any';
}

function options(): GenerateOptions {
  return {
    gender,
    bank: bankSelect.value,
    minAge: Number(minAgeInput.value) || 18,
    maxAge: Number(maxAgeInput.value) || 80,
  };
}

function setPressed(group: Element, selector: string, pressed: Element): void {
  group.querySelectorAll(selector).forEach((b) => b.setAttribute('aria-pressed', String(b === pressed)));
}

function setFilters(open: boolean): void {
  filtersOpen = open;
  filtersEl.classList.toggle('open', open);
  filtersToggle.setAttribute('aria-expanded', String(open));
  syncSheets();
  if (open) $('filtersClose').focus();
}
filtersToggle.addEventListener('click', () => setFilters(!filtersOpen));
for (const id of ['filtersClose', 'filtersDone']) {
  $(id).addEventListener('click', () => {
    setFilters(false);
    filtersToggle.focus();
  });
}

// ---------------------------------------------------------------- rendering

function checkBadge(check: string): string {
  return `<span class="badge">${icon('check', 12, 3)}<span class="badge-full">${esc(check)}</span><span class="badge-short">${esc(shortCheck(check))}</span></span>`;
}

function copyTile(f: Field, code: string): string {
  if (notUsed(f.value)) {
    return `<div class="tile na"><div class="tile-text"><span class="tile-label">${labelHtml(f.label, code)}</span><span class="tile-na">${esc(f.value)}</span></div></div>`;
  }
  const kind = isIban(f.value) ? 'mono iban' : looksLikeCode(f.value) ? 'mono' : 'word';
  return `
    <div class="tile" data-copy="${esc(f.value)}" data-tile>
      <div class="tile-text">
        <span class="tile-head"><span class="tile-label">${labelHtml(f.label, code)}</span>${f.check ? checkBadge(f.check) : ''}</span>
        <span class="tile-value ${kind}" dir="auto"${langAttr(f.value, code)}>${esc(f.value)}</span>
      </div>
      ${copyButton(splitLabel(f.label).main)}
    </div>`;
}

function personaHeader(p: Persona, scriptControl: boolean): string {
  const familyFirst = p.name.full.startsWith(`${p.name.family} `);
  const code = p.country.code;
  return `
    <header class="persona-head">
      <div class="persona-id">
        <p class="meta">${chip(code)}<span>${esc(p.country.name)}</span><span class="slash" aria-hidden="true">/</span><span>Seed <span class="mono">${p.seed}</span></span></p>
        <h1><span class="name">${esc(p.name.full)}</span>${p.name.native ? `<span class="name-native" dir="auto"${langAttr(p.name.native, code)}>${esc(p.name.native)}</span>` : ''}</h1>
        <p class="facts">${p.gender === 'male' ? 'Male' : 'Female'} · Age ${p.age}<span class="fact-long"> · Born ${longDate(p.dateOfBirth)}</span> · ${esc(p.nationality)}${familyFirst ? '<span class="fact-long"> · Family name first</span>' : ''}</p>
      </div>
      <div class="persona-actions">
        <button type="button" class="btn secondary" data-copy-link>${icon('link')}Copy link</button>
        <button type="button" class="btn secondary" data-copy-json>${icon('braces')}Copy JSON</button>
        ${
          scriptControl
            ? `<div class="seg" role="group" aria-label="Script">
                <button type="button" data-script="native" aria-pressed="${!latinOnly}">Native</button>
                <button type="button" data-script="latin" aria-pressed="${latinOnly}">Latin</button>
              </div>`
            : ''
        }
      </div>
    </header>
    ${p.notes?.length ? `<div class="notes">${p.notes.map((n) => `<p>${esc(n)}</p>`).join('')}</div>` : ''}`;
}

function accountCard(p: Persona): string {
  const code = p.country.code;
  const b = p.bank;
  const holder = p.name.accountHolder;
  const groups: [string, Field[]][] = [
    ['Domestic payments', b.domestic],
    ['International payments', b.international],
    ['Cards and aliases', b.extras ?? []],
  ];
  return `
    <section class="account" aria-labelledby="bankName">
      <div class="account-head">
        <div class="bank">
          <span class="bank-icon">${icon('bank', 22)}</span>
          <div>
            <h2 id="bankName">${esc(b.bankName)}${b.bankNameNative ? ` <span class="bank-native" dir="auto"${langAttr(b.bankNameNative, code)}>${esc(b.bankNameNative)}</span>` : ''}</h2>
            <p class="subline">${esc(b.currency)} account · ${esc(p.country.name)}</p>
          </div>
        </div>
        <div class="holder" data-copy="${esc(holder)}">
          <div class="holder-text">
            <span class="holder-label">Account holder</span>
            <span class="holder-name${NON_LATIN.test(holder) ? ' native' : ''}" dir="auto"${langAttr(holder, code)}>${esc(holder)}</span>
            ${p.name.accountHolderLatin ? `<span class="holder-latin">${esc(p.name.accountHolderLatin)}</span>` : ''}
          </div>
          ${copyButton('account holder')}
        </div>
      </div>
      <div class="groups">
        ${groups
          .filter(([, fields]) => fields.length)
          .map(
            ([title, fields]) => `
              <section class="group">
                <h3 class="group-title">${title}</h3>
                <div class="tiles${fields.length > 2 ? ' two' : ''}">${fields.map((f) => copyTile(f, code)).join('')}</div>
              </section>`,
          )
          .join('')}
      </div>
    </section>`;
}

/** A detail card; on phones its title becomes a disclosure row showing `preview`. */
function detailCard(id: string, title: string, preview: string, body: string, headExtra = ''): string {
  const open = openCards.has(id);
  return `
    <section class="card detail${open ? ' open' : ''}" data-card="${id}" aria-labelledby="h-${id}">
      <button type="button" class="disclosure" aria-expanded="${open}" aria-controls="b-${id}">
        <span class="disclosure-title">${esc(title)}</span><span class="disclosure-preview">${esc(preview)}</span>${icon('chevron')}
      </button>
      <div class="card-head"><h2 id="h-${id}">${esc(title)}</h2>${headExtra}</div>
      <div class="card-body" id="b-${id}">${body}</div>
    </section>`;
}

function detailsCard(p: Persona): string {
  const code = p.country.code;
  const fields: Field[] = [
    { label: 'Full name', value: p.name.full },
    ...(p.name.native ? [{ label: 'Native script', value: p.name.native }] : []),
    ...(p.name.parts ?? []),
    { label: 'Date of birth', value: p.dateOfBirth },
    { label: 'Gender', value: p.gender === 'male' ? 'Male' : 'Female' },
    { label: 'Nationality', value: p.nationality },
    { label: 'Phone', value: p.phone },
    { label: 'Email', value: p.email },
  ];
  const rows = fields
    .map((f) => {
      const kind = f.label === 'Date of birth' || f.label === 'Phone' ? ' mono' : f.label === 'Email' ? ' email' : '';
      const value = notUsed(f.value)
        ? `<span class="value-na">${esc(f.value)}</span>`
        : `<button type="button" class="value-btn${kind}" data-copy="${esc(f.value)}" dir="auto"${langAttr(f.value, code)}>${esc(f.value)}</button>`;
      return `<div class="dl-row"><dt>${labelHtml(f.label, code)}</dt><dd>${value}</dd></div>`;
    })
    .join('');
  return detailCard('personal', 'Personal details', 'DOB, phone, email', `<dl class="rows">${rows}</dl>`);
}

function addressCard(p: Persona): string {
  const code = p.country.code;
  const formatted = [...p.address.lines, p.country.name].join('\n');
  const native = p.address.native?.join('\n');
  const s = p.address.structured;
  const iso = POSTAL_ADDRESS_FIELDS.filter(({ tag }) => s[tag]);
  const toggle = `
    <div class="seg seg-sm" role="group" aria-label="Address format">
      <button type="button" data-address-view="formatted" aria-pressed="${addressView === 'formatted'}">As written</button>
      <button type="button" data-address-view="iso" aria-pressed="${addressView === 'iso'}">ISO 20022</button>
    </div>`;
  const body = `
    <div class="addr" data-view="${addressView}">
      <div class="view-formatted">
        <button type="button" class="well addr-lines" data-copy="${esc(formatted)}" dir="auto">${esc(formatted)}</button>
        ${native ? `<button type="button" class="well addr-lines" data-copy="${esc(native)}" dir="auto"${langAttr(native, code)}>${esc(native)}</button>` : ''}
        <button type="button" class="btn secondary full" data-copy="${esc(formatted)}">${icon('copy')}Copy address</button>
      </div>
      <div class="view-iso">
        <p class="caption">PostalAddress24, CBPR+ character set</p>
        <dl class="well iso">${iso
          .map(({ tag, name }) => `<div class="iso-row"><dt title="${esc(name)}">${esc(tag)}</dt><dd><button type="button" class="value-btn" data-copy="${esc(s[tag]!)}">${esc(s[tag]!)}</button></dd></div>`)
          .join('')}</dl>
        <button type="button" class="btn secondary full" data-copy-xml>${icon('code')}Copy XML</button>
      </div>
    </div>`;
  const preview = [s.TwnNm, s.PstCd].filter(Boolean).join(', ');
  return detailCard('address', 'Address', preview, body, toggle);
}

function identityCard(p: Persona, nativeNotice: boolean): string {
  const code = p.country.code;
  const docs = p.identity
    .map((f) => {
      const value = notUsed(f.value)
        ? `<span class="value-na">${esc(f.value)}</span>`
        : `<button type="button" class="value-btn id-value${looksLikeCode(f.value) ? ' mono' : ''}" data-copy="${esc(f.value)}" dir="auto"${langAttr(f.value, code)}>${esc(f.value)}</button>`;
      return `<div class="well id-doc"><span class="id-label">${labelHtml(f.label, code)}</span>${value}${f.check ? checkBadge(f.check) : ''}</div>`;
    })
    .join('');
  const aside = !p.identity.length
    ? '<p class="hint">This country has a basic profile, so there are no identity documents yet.</p>'
    : nativeNotice
    ? '<p class="native-notice">Native script on. Switch to Latin to romanise names, the branch and the address for systems that only take ASCII.</p>'
    : '<p class="hint">Click any value on this page to copy it. Ticks name the rule the value is built to pass.</p>';
  const preview = p.identity[0] ? splitLabel(p.identity[0].label).main : 'None';
  return detailCard('identity', 'Identity documents', preview, `<div class="id-docs">${docs}</div>${aside}`);
}

function render(): void {
  if (!current) return;
  const native = hasNative(current);
  const p = view(current);
  personaEl.innerHTML = `
    ${personaHeader(p, native)}
    ${accountCard(p)}
    <div class="details">
      ${detailsCard(p)}
      ${addressCard(p)}
      ${identityCard(p, native && !latinOnly)}
    </div>`;
  const json = JSON.stringify(p, null, 2);
  personaEl.querySelector<HTMLElement>('[data-copy-json]')!.dataset.copy = json;
  barCopyJson.dataset.copy = json;
  personaEl.querySelector<HTMLElement>('[data-copy-xml]')!.dataset.copy = postalAddressXml(p.address.structured);
}

function renderHistory(): void {
  historyEl.innerHTML = history
    .map((h, i) => {
      const isCurrent = current && h.code === current.country.code && h.seed === current.seed;
      return `<li><button type="button" data-history="${i}"${isCurrent ? ' aria-current="true"' : ''}>${chip(h.code)}<span class="h-name">${esc(h.name)}</span><span class="h-seed">${esc(String(h.seed))}</span></button></li>`;
    })
    .join('');
  historyCount.textContent = String(history.length);
  historyEmpty.hidden = history.length > 0;
}

// ---------------------------------------------------------------- rail and sheets

function syncSheets(): void {
  const isPhone = phone.matches;
  const shown = isPhone ? recentSheetOpen : railOpen;
  railEl.hidden = !shown;
  railEl.classList.toggle('sheet', isPhone);
  document.body.classList.toggle('rail-open', !isPhone && railOpen);
  document.body.classList.toggle('sheet-open', isPhone && (recentSheetOpen || filtersOpen));
  railToggle.setAttribute('aria-expanded', String(shown));
}

railToggle.addEventListener('click', () => {
  if (phone.matches) recentSheetOpen = true;
  else {
    railOpen = true;
    localStorage.setItem(RAIL_KEY, 'true');
  }
  syncSheets();
  railClose.focus();
});
function hideRail(): void {
  if (phone.matches) recentSheetOpen = false;
  else {
    railOpen = false;
    localStorage.setItem(RAIL_KEY, 'false');
  }
  syncSheets();
  railToggle.focus();
}
railClose.addEventListener('click', hideRail);
phone.addEventListener('change', () => {
  recentSheetOpen = false;
  setFilters(false);
  syncSheets();
});
$('historyClear').addEventListener('click', () => {
  history = [];
  localStorage.setItem(HISTORY_KEY, '[]');
  renderHistory();
});

// ---------------------------------------------------------------- actions

function generate(code: string, seed: number): void {
  const persona = generatePersona(code, options(), seed);
  current = persona;
  const bank = bankSelect.value === 'any' ? undefined : bankSelect.value;
  history = [{ code, seed, bank, name: persona.name.full }, ...history.filter((h) => !(h.code === code && h.seed === seed && h.bank === bank))].slice(0, 25);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  render();
  renderHistory();
  window.history.replaceState(null, '', `#${code}-${seed}${bank ? `-${encodeURIComponent(bank)}` : ''}`);
}

let toastTimer: number | undefined;
function toast(message: string): void {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 1400);
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const seed = seedInput.value.trim() ? Number(seedInput.value) >>> 0 : randomSeed();
  seedInput.value = '';
  generate(countryCode, seed);
});

async function copy(el: HTMLElement): Promise<void> {
  if (el.hasAttribute('data-copy-link')) el.dataset.copy = location.href;
  if (el.dataset.copy === undefined) return;
  try {
    await navigator.clipboard.writeText(el.dataset.copy);
  } catch {
    toast('Could not copy');
    return;
  }
  el.classList.add('copied');
  setTimeout(() => el.classList.remove('copied'), 700);
  toast('Copied');
}

document.addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  const copyEl = target.closest<HTMLElement>('[data-copy], [data-copy-link]');
  // Leave drag-selections alone so part of a value can still be selected and copied normally.
  const selection = window.getSelection();
  if (copyEl && !(selection && !selection.isCollapsed && copyEl.contains(selection.anchorNode))) {
    void copy(copyEl);
    return;
  }
  const genderBtn = target.closest<HTMLElement>('[data-gender]');
  if (genderBtn) {
    gender = genderBtn.dataset.gender as typeof gender;
    setPressed(genderGroup, '[data-gender]', genderBtn);
    return;
  }
  const scriptBtn = target.closest<HTMLElement>('[data-script]');
  if (scriptBtn) {
    latinOnly = scriptBtn.dataset.script === 'latin';
    localStorage.setItem(LATIN_KEY, String(latinOnly));
    render();
    personaEl.querySelector<HTMLElement>(`[data-script="${scriptBtn.dataset.script}"]`)?.focus();
    return;
  }
  const viewBtn = target.closest<HTMLElement>('[data-address-view]');
  if (viewBtn) {
    addressView = viewBtn.dataset.addressView as AddressView;
    localStorage.setItem(ADDRESS_VIEW_KEY, addressView);
    viewBtn.closest('.detail')!.querySelector<HTMLElement>('.addr')!.dataset.view = addressView;
    setPressed(viewBtn.parentElement!, '[data-address-view]', viewBtn);
    return;
  }
  const disclosure = target.closest<HTMLElement>('.disclosure');
  if (disclosure) {
    const card = disclosure.closest<HTMLElement>('.detail')!;
    const open = !card.classList.contains('open');
    card.classList.toggle('open', open);
    disclosure.setAttribute('aria-expanded', String(open));
    if (open) openCards.add(card.dataset.card!);
    else openCards.delete(card.dataset.card!);
    return;
  }
  const historyBtn = target.closest<HTMLElement>('[data-history]');
  if (historyBtn) {
    const h = history[Number(historyBtn.dataset.history)];
    countryCode = h.code;
    renderCountryButton();
    fillBanks(h.code, h.bank);
    generate(h.code, h.seed);
    if (recentSheetOpen) hideRail();
  }
});

// ---------------------------------------------------------------- export drawer

/** Seeds for the batch, drawn when the drawer opens so the preview and download match. */
let batchSeeds: number[] = [];
let drawerTrigger: HTMLElement = exportOpen;

const batchCount = () => Math.min(5000, Math.max(1, Math.floor(Number(batchCountInput.value)) || 1));
const batchAll = () => drawer.querySelector<HTMLInputElement>('input[name="scope"]:checked')?.value === 'all';
const batchFormat = () => (drawer.querySelector<HTMLInputElement>('input[name="format"]:checked')?.value === 'json' ? 'json' : 'csv');

function batchPersona(i: number): Persona {
  const all = batchAll();
  const code = all ? COUNTRIES[i % COUNTRIES.length].code : countryCode;
  // A bank only means something within one country, so an all-country batch picks banks at random.
  return view(generatePersona(code, { ...options(), ...(all && { bank: 'any' }) }, batchSeeds[i]));
}

/** The IBAN where one applies, otherwise the main domestic account identifier. */
function mainAccount(p: Persona): string {
  const iban = p.bank.international.find((f) => isIban(f.value));
  if (iban) return iban.value;
  // Prefer a number labelled as the account; "Account type" values like "普通 (Ordinary)" have too few digits.
  const numbers = p.bank.domestic.filter((f) => !notUsed(f.value) && (f.value.match(/\d/g)?.length ?? 0) >= 6);
  return (numbers.find((f) => /account/i.test(f.label)) ?? numbers[0] ?? p.bank.domestic[0])?.value ?? '';
}

function updateDrawer(): void {
  const n = batchCount();
  drawer.querySelectorAll<HTMLElement>('[data-count]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.count) === n)));
  $('scopeCountry').textContent = `${getCountry(countryCode).name} only`;
  $('scopeAll').textContent = `All ${COUNTRIES.length} countries`;
  const o = options();
  const genderText = gender === 'any' ? 'any gender' : gender === 'female' ? 'female only' : 'male only';
  $('filtersNote').textContent = `Also applies: ${genderText}, ages ${o.minAge}–${Math.max(o.minAge!, o.maxAge!)}, ${latinOnly ? 'Latin' : 'native'} script.`;
  previewEl.innerHTML = Array.from({ length: Math.min(5, n) }, (_, i) => batchPersona(i))
    .map((p) => `<tr><td><span class="p-name">${esc(p.name.full)}</span><span class="p-bank">${esc(p.bank.bankName)}</span></td><td>${chip(p.country.code)}</td><td class="mono">${esc(mainAccount(p))}</td></tr>`)
    .join('');
  downloadBtn.innerHTML = `${icon('download')}Download ${n.toLocaleString('en-GB')} as ${batchFormat().toUpperCase()}`;
}

function openDrawer(trigger: HTMLElement): void {
  drawerTrigger = phone.matches ? railToggle : trigger;
  recentSheetOpen = false;
  syncSheets();
  batchSeeds = Array.from({ length: 5000 }, () => randomSeed());
  updateDrawer();
  drawer.hidden = false;
  scrim.hidden = false;
  document.body.classList.add('modal-open');
  [exportOpen, exportOpenSheet].forEach((b) => b.setAttribute('aria-expanded', 'true'));
  batchCountInput.focus();
}

function closeDrawer(): void {
  if (drawer.hidden) return;
  drawer.hidden = true;
  scrim.hidden = true;
  document.body.classList.remove('modal-open');
  [exportOpen, exportOpenSheet].forEach((b) => b.setAttribute('aria-expanded', 'false'));
  drawerTrigger.focus();
}

exportOpen.addEventListener('click', () => openDrawer(exportOpen));
exportOpenSheet.addEventListener('click', () => openDrawer(exportOpenSheet));
for (const el of [scrim, $('drawerClose'), $('drawerCancel')]) el.addEventListener('click', closeDrawer);
drawer.addEventListener('input', updateDrawer);
drawer.addEventListener('click', (e) => {
  const pill = (e.target as HTMLElement).closest<HTMLElement>('[data-count]');
  if (pill) {
    batchCountInput.value = pill.dataset.count!;
    updateDrawer();
  }
});
downloadBtn.addEventListener('click', () => {
  const personas = Array.from({ length: batchCount() }, (_, i) => batchPersona(i));
  if (batchFormat() === 'csv') download(`personas-${Date.now()}.csv`, toCsv(personas), 'text/csv');
  else download(`personas-${Date.now()}.json`, JSON.stringify(personas, null, 2), 'application/json');
});

function trapFocus(e: KeyboardEvent): void {
  const focusable = [...drawer.querySelectorAll<HTMLElement>('button, input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
    (el) => !(el as HTMLButtonElement).disabled && el.offsetParent !== null,
  );
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  } else if (!drawer.contains(document.activeElement)) {
    e.preventDefault();
    first.focus();
  }
}

// ---------------------------------------------------------------- keyboard

const isTyping = (el: Element | null) => !!el?.closest('input, select, textarea, [contenteditable]:not([contenteditable="false"])');

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!drawer.hidden) closeDrawer();
    else if (!countryPop.hidden) closeCombo();
    else if (filtersOpen) {
      setFilters(false);
      filtersToggle.focus();
    } else if (recentSheetOpen) hideRail();
    return;
  }
  if (!drawer.hidden) {
    if (e.key === 'Tab') trapFocus(e);
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || isTyping(e.target as Element)) return;
  const key = e.key.toLowerCase();
  if (key === 'g') {
    e.preventDefault();
    form.requestSubmit();
  } else if (key === 'j') {
    e.preventDefault();
    const btn = personaEl.querySelector<HTMLElement>('[data-copy-json]');
    if (btn) void copy(btn);
  } else if (key === '/') {
    e.preventDefault();
    openCombo();
  } else if (/^[1-4]$/.test(key)) {
    const tile = personaEl.querySelectorAll<HTMLElement>('.account [data-tile]')[Number(key) - 1];
    if (tile) {
      e.preventDefault();
      void copy(tile);
    }
  }
});

// ---------------------------------------------------------------- start-up

// Bank names may contain hyphens, so everything after the seed is the bank.
const [hashCode, hashSeed, ...hashBank] = location.hash.slice(1).split('-');
const fromHash = hashCode && COUNTRIES.some((c) => c.code === hashCode) && hashSeed;
countryCode = fromHash ? hashCode : 'GB';
renderCountryButton();
fillBanks(countryCode, fromHash ? decodeURIComponent(hashBank.join('-')) : 'any');
syncSheets();
generate(countryCode, fromHash ? Number(hashSeed) >>> 0 : randomSeed());
