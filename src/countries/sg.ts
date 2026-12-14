import type { CountryModule } from '../core/types';
import { birthDate, email, pickGender, pickBank, bankName } from '../core/person';
import { pad, weightedSum } from '../core/checks';
import { postalAddress } from '../core/iso20022';
import { pickEthnicity, seaName } from './sea-names';

/** NRIC check letter for S (born before 2000) and T (born 2000 on) numbers. */
export function nricCheck(prefix: 'S' | 'T', digits: string): string {
  const sum = weightedSum(digits, [2, 7, 6, 5, 4, 3, 2]) + (prefix === 'T' ? 4 : 0);
  return 'JZIHGFEDCBA'[sum % 11];
}

// HDB towns. A block's postcode is the two-digit sector followed by the block number.
const TOWNS = [
  { town: 'Ang Mo Kio', sector: '56', streets: ['Ang Mo Kio Avenue 3', 'Ang Mo Kio Avenue 10'] },
  { town: 'Tampines', sector: '52', streets: ['Tampines Street 21', 'Tampines Avenue 4'] },
  { town: 'Bedok', sector: '46', streets: ['Bedok North Road', 'Bedok Reservoir Road'] },
  { town: 'Jurong West', sector: '64', streets: ['Jurong West Street 41', 'Jurong West Street 91'] },
  { town: 'Woodlands', sector: '73', streets: ['Woodlands Drive 16', 'Woodlands Street 13'] },
  { town: 'Toa Payoh', sector: '31', streets: ['Lorong 1 Toa Payoh', 'Toa Payoh Lorong 8'] },
  { town: 'Punggol', sector: '82', streets: ['Punggol Field', 'Punggol Drive'] },
];
// Bank code (4) + branch code (3); account lengths follow each bank and have no public check digit.
const BANKS = [
  { name: 'DBS Bank', bic: 'DBSSSGSG', code: '7171', length: 10 },
  { name: 'OCBC Bank', bic: 'OCBCSGSG', code: '7339', length: 12 },
  { name: 'United Overseas Bank', bic: 'UOVBSGSG', code: '7375', length: 10 },
  { name: 'Standard Chartered Bank (Singapore)', bic: 'SCBLSGSG', code: '9496', length: 10 },
  { name: 'HSBC Bank (Singapore)', bic: 'HSBCSGSG', code: '9548', length: 9 },
];

export const sg: CountryModule = {
  code: 'SG',
  name: 'Singapore',
  flag: '🇸🇬',
  currency: 'SGD',
  group: 'Asia-Pacific',
  banks: BANKS.map(bankName),
  generate(rng, options) {
    const gender = pickGender(rng, options);
    const name = seaName(rng, gender, pickEthnicity(rng, { Chinese: 74, Malay: 14, Indian: 12 }), 'SG');
    const dob = birthDate(rng, options);

    const place = rng.pick(TOWNS);
    const street = rng.pick(place.streets);
    const block = rng.int(100, 699);
    const floor = pad(rng.int(2, 25), 2);
    const unit = `#${floor}-${rng.int(10, 999)}`;
    const postcode = place.sector + pad(block, 4);

    const prefix = dob.year >= 2000 ? 'T' : 'S';
    const digits = (prefix === 'T' ? pad(dob.year % 100, 2) : rng.digits(2)) + rng.digits(5);
    const nric = `${prefix}${digits}${nricCheck(prefix, digits)}`;

    const bank = pickBank(rng, BANKS, options);
    const branch = rng.digits(3);
    const account = rng.digits(bank.length, true);
    const mobile = `+65 ${rng.pick(['8', '9'])}${rng.digits(3)} ${rng.digits(4)}`;

    return {
      gender,
      name: { full: name.full, given: name.given, family: name.family, accountHolder: name.full.toUpperCase(), parts: name.parts },
      dateOfBirth: dob.iso,
      age: dob.age,
      nationality: 'Singaporean',
      address: {
        lines: [`Blk ${block} ${street}`, unit, `Singapore ${postcode}`],
        structured: postalAddress({
          StrtNm: street,
          BldgNb: block,
          Flr: floor,
          Room: unit,
          PstCd: postcode,
          TwnNm: 'Singapore',
          TwnLctnNm: place.town,
          Ctry: 'SG',
        }),
      },
      phone: mobile,
      email: email(rng, name.given, name.family),
      identity: [{ label: 'NRIC', value: nric, check: 'NRIC check letter (mod 11)' }],
      bank: {
        bankName: bank.name,
        bic: bank.bic,
        currency: 'SGD',
        domestic: [
          { label: 'Bank code', value: bank.code },
          { label: 'Branch code', value: branch },
          { label: 'Account number', value: account },
        ],
        international: [
          { label: 'SWIFT / BIC', value: bank.bic },
          { label: 'Account number', value: account },
          { label: 'IBAN', value: 'Not used in Singapore' },
        ],
        extras: [
          { label: 'PayNow (mobile)', value: mobile },
          { label: 'PayNow (NRIC)', value: nric },
        ],
      },
    };
  },
};
