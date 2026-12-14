import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import * as ibantools from 'ibantools';
import { COUNTRIES, generatePersona } from '../src/countries';
import type { Persona } from '../src/core/types';
import { luhnValid, verhoeffValid } from '../src/core/checks';
import { irdValid, nzAccountValid, tfnValid, cnIdCheck } from '../src/countries/asia-pacific';
import { innPersonalValid, iranNationalCodeValid, ruAccountValid } from '../src/countries/russia-iran';
import { abaValid, cpfValid } from '../src/countries/americas';
import { nubanCheck } from '../src/countries/ng';
import { hkidCheck } from '../src/countries/hk';
import { nricCheck } from '../src/countries/sg';
import { twIdCheck } from '../src/countries/tw';
import { thaiIdCheck } from '../src/countries/th';

const require = createRequire(import.meta.url);
const oracle = require('uk-modulus-checking');
const UkModulusChecking = oracle.default ?? oracle;

const SAMPLES = 250;
const field = (p: Persona, label: string) => {
  const all = [...p.identity, ...p.bank.domestic, ...p.bank.international, ...(p.bank.extras ?? [])];
  const f = all.find((x) => x.label.startsWith(label));
  if (!f) throw new Error(`${p.country.code}: no field ${label}`);
  return f.value;
};
const digits = (s: string) => s.replace(/\D/g, '');

function personas(code: string): Persona[] {
  return Array.from({ length: SAMPLES }, (_, i) => generatePersona(code, {}, 1000 + i));
}

describe.each(COUNTRIES.map((c) => c.code))('%s', (code) => {
  const list = personas(code);

  it('has a valid BIC for the right country', () => {
    for (const p of list) {
      expect(ibantools.isValidBIC(p.bank.bic), p.bank.bic).toBe(true);
      expect(p.bank.bic.slice(4, 6)).toBe(code);
    }
  });

  it('has a valid IBAN wherever one is shown', () => {
    for (const p of list) {
      const iban = p.bank.international.find((f) => f.label.startsWith('IBAN'));
      if (!iban || iban.value.startsWith('Not used')) continue;
      const electronic = ibantools.electronicFormatIBAN(iban.value)!;
      expect(electronic.slice(0, 2)).toBe(code);
      expect(ibantools.isValidIBAN(electronic), electronic).toBe(true);
    }
  });

  it('respects gender and age options', () => {
    const p = generatePersona(code, { gender: 'female', minAge: 30, maxAge: 30 }, 42);
    expect(p.gender).toBe('female');
    expect(p.age).toBe(30);
  });

  it('is reproducible from its seed', () => {
    const { generatedAt: _a, ...a } = generatePersona(code, {}, 7);
    const { generatedAt: _b, ...b } = generatePersona(code, {}, 7);
    expect(a).toEqual(b);
  });

  it('uses reserved example email domains', () => {
    for (const p of list) expect(p.email).toMatch(/@example\.(com|net|org)$/);
  });
});

describe('country-specific identifiers', () => {
  it('GB sort code + account pass the Vocalink modulus check (independent implementation)', () => {
    for (const p of personas('GB')) {
      const sortCode = digits(field(p, 'Sort code'));
      const accountNumber = field(p, 'Account number');
      expect(new UkModulusChecking({ sortCode, accountNumber }).isValid(), `${sortCode} ${accountNumber}`).toBe(true);
    }
  });

  it('AU TFN', () => personas('AU').forEach((p) => expect(tfnValid(digits(field(p, 'Tax File Number')))).toBe(true)));

  it('NZ account and IRD', () => {
    for (const p of personas('NZ')) {
      const [bank, branch, base, suffix] = field(p, 'Account number').split('-');
      expect(nzAccountValid(bank, branch, base, suffix)).toBe(true);
      expect(irdValid(digits(field(p, 'IRD')))).toBe(true);
    }
  });

  it('CN card Luhn and resident ID', () => {
    for (const p of personas('CN')) {
      expect(luhnValid(digits(field(p, 'Account / card')))).toBe(true);
      const id = field(p, 'Resident');
      expect(cnIdCheck(id.slice(0, 17))).toBe(id[17]);
      expect(id.slice(6, 14)).toBe(p.dateOfBirth.replace(/-/g, ''));
    }
  });

  it('IN Aadhaar and IFSC', () => {
    for (const p of personas('IN')) {
      expect(verhoeffValid(digits(field(p, 'Aadhaar')))).toBe(true);
      expect(field(p, 'IFSC')).toMatch(/^[A-Z]{4}0[A-Z0-9]{6}$/);
      expect(field(p, 'PAN')).toMatch(/^[A-Z]{3}P[A-Z]\d{4}[A-Z]$/);
    }
  });

  it('RU account key and INN', () => {
    for (const p of personas('RU')) {
      expect(ruAccountValid(field(p, 'BIK'), field(p, 'Account (расчётный'))).toBe(true);
      expect(innPersonalValid(field(p, 'INN'))).toBe(true);
    }
  });

  it('IR national code and card', () => {
    for (const p of personas('IR')) {
      expect(iranNationalCodeValid(digits(field(p, 'National code')))).toBe(true);
      expect(luhnValid(digits(field(p, 'Card number')))).toBe(true);
    }
  });

  it('US routing number', () => personas('US').forEach((p) => expect(abaValid(field(p, 'Routing number'))).toBe(true)));

  it('MX CLABE and CURP shape', () => {
    for (const p of personas('MX')) {
      expect(field(p, 'CLABE')).toMatch(/^\d{18}$/);
      expect(field(p, 'CURP')).toMatch(/^[A-Z]{4}\d{6}[HM][A-Z]{5}[0-9A-Z]\d$/);
    }
  });

  it('BR CPF', () => personas('BR').forEach((p) => expect(cpfValid(field(p, 'CPF'))).toBe(true)));
});

it('KR resident registration numbers use place-of-birth codes 00–96', () => {
  for (let i = 0; i < 300; i++) {
    const p = generatePersona('KR', {}, i);
    const rrn = field(p, 'Resident registration').replace('-', '');
    expect(Number(rrn.slice(7, 9))).toBeLessThanOrEqual(96);
  }
});

describe('batch 4 identifiers', () => {
  it('AE Emirates ID: 784, birth year, Luhn', () => {
    for (let i = 0; i < 300; i++) {
      const p = generatePersona('AE', {}, i);
      const id = digits(field(p, 'Emirates ID'));
      expect(id.slice(0, 3)).toBe('784');
      expect(id.slice(3, 7)).toBe(p.dateOfBirth.slice(0, 4));
      expect(luhnValid(id)).toBe(true);
    }
  });
  it('NG NUBAN check digit matches the bank code', () => {
    for (let i = 0; i < 300; i++) {
      const p = generatePersona('NG', {}, i);
      const nuban = field(p, 'Account number (NUBAN)');
      expect(nubanCheck(field(p, 'Bank code'), nuban.slice(0, 9))).toBe(Number(nuban[9]));
    }
  });
  it('AE mixes Emirati and expatriate residents', () => {
    const nationalities = new Set(Array.from({ length: 200 }, (_, i) => generatePersona('AE', {}, i).nationality));
    expect(nationalities.size).toBeGreaterThanOrEqual(4);
  });
});

describe('basic tier', () => {
  // Territories that use another country's IBAN format (French overseas, Åland) are left out.
  const TERRITORIES = new Set(['AX', 'BL', 'GF', 'GP', 'MF', 'MQ', 'NC', 'PF', 'PM', 'RE', 'TF', 'WF', 'YT']);

  it('covers every country in the SWIFT IBAN registry', () => {
    const specs = ibantools.getCountrySpecifications();
    const registry = Object.entries(specs)
      .filter(([cc, s]) => s.chars && s.IBANRegistry && !TERRITORIES.has(cc))
      .map(([cc]) => cc);
    const have = new Set(COUNTRIES.map((c) => c.code));
    expect(registry.filter((cc) => !have.has(cc))).toEqual([]);
  });

  it('marks basic personas with a note and leaves out identity documents', () => {
    for (const c of COUNTRIES.filter((x) => x.basic)) {
      const p = generatePersona(c.code, {}, 1);
      expect(p.notes?.[0], c.code).toMatch(/^Basic profile/);
      expect(p.identity).toEqual([]);
      expect(p.bank.international.map((f) => f.label)).toEqual(['IBAN', 'BIC / SWIFT']);
    }
  });

  it('IS IBANs embed a valid kennitala for the persona', () => {
    for (const p of personas('IS')) {
      const kt = ibantools.electronicFormatIBAN(field(p, 'IBAN'))!.slice(16, 26);
      const sum = [3, 2, 7, 6, 5, 4, 3, 2].reduce((s, w, i) => s + w * Number(kt[i]), 0);
      expect((11 - (sum % 11)) % 11, kt).toBe(Number(kt[8]));
      const [y, m, d] = p.dateOfBirth.split('-');
      expect(kt.slice(0, 6)).toBe(d + m + y.slice(2));
      expect(kt[9]).toBe(y.startsWith('19') ? '9' : '0');
    }
  });
});

describe('batch 5 identifiers', () => {
  const sample = (code: string) => Array.from({ length: 300 }, (_, i) => generatePersona(code, {}, i));
  const yymmdd = (p: Persona) => p.dateOfBirth.slice(2).replace(/-/g, '');

  it('HK HKID check digit', () => {
    for (const p of sample('HK')) {
      const m = field(p, 'HKID').match(/^([A-Z]{1,2})(\d{6})\(([0-9A])\)$/)!;
      expect(m, field(p, 'HKID')).toBeTruthy();
      expect(hkidCheck(m[1], m[2])).toBe(m[3]);
    }
  });

  it('HK addresses have neither a postcode nor a PO box', () => {
    for (const p of sample('HK')) expect(p.address.structured.PstCd ?? p.address.structured.PstBx).toBeUndefined();
  });

  it('SG NRIC: S before 2000, T from 2000 (with the birth year), valid check letter', () => {
    for (const p of sample('SG')) {
      const nric = field(p, 'NRIC');
      const prefix = Number(p.dateOfBirth.slice(0, 4)) >= 2000 ? 'T' : 'S';
      expect(nric[0]).toBe(prefix);
      if (prefix === 'T') expect(nric.slice(1, 3)).toBe(p.dateOfBirth.slice(2, 4));
      expect(nricCheck(prefix, nric.slice(1, 8))).toBe(nric[8]);
    }
  });

  it('ZA ID encodes birth date and gender, and passes Luhn', () => {
    for (const p of sample('ZA')) {
      const id = field(p, 'South African ID');
      expect(id).toMatch(/^\d{13}$/);
      expect(id.slice(0, 6)).toBe(yymmdd(p));
      expect(Number(id.slice(6, 10)) >= 5000).toBe(p.gender === 'male');
      expect(id.slice(10, 12)).toBe('08');
      expect(luhnValid(id)).toBe(true);
    }
  });

  it('TW national ID encodes gender and passes the checksum', () => {
    for (const p of sample('TW')) {
      const id = field(p, 'National ID');
      expect(id).toMatch(/^[A-Z][12]\d{8}$/);
      expect(id[1]).toBe(p.gender === 'male' ? '1' : '2');
      expect(twIdCheck(id[0], id.slice(1, 9))).toBe(Number(id[9]));
    }
  });

  it('TH citizen ID check digit', () => {
    for (const p of sample('TH')) {
      const id = digits(field(p, 'Thai national ID'));
      expect(id).toHaveLength(13);
      expect(thaiIdCheck(id.slice(0, 12))).toBe(Number(id[12]));
    }
  });

  it('MY MyKad encodes birth date and gender', () => {
    for (const p of sample('MY')) {
      const mykad = field(p, 'MyKad');
      expect(mykad).toMatch(/^\d{6}-\d{2}-\d{4}$/);
      expect(mykad.slice(0, 6)).toBe(yymmdd(p));
      expect(Number(mykad[13]) % 2 === 1).toBe(p.gender === 'male');
    }
  });

  it('ID NIK encodes birth date, with 40 added to the day for women', () => {
    for (const p of sample('ID')) {
      const nik = field(p, 'NIK');
      expect(nik).toMatch(/^\d{16}$/);
      const [y, m, d] = p.dateOfBirth.split('-');
      const day = Number(d) + (p.gender === 'female' ? 40 : 0);
      expect(nik.slice(6, 12)).toBe(String(day).padStart(2, '0') + m + y.slice(2));
    }
  });
});
