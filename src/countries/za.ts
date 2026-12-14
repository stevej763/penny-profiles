import type { CountryModule } from '../core/types';
import { birthDate, email, pickGender, pickBank, bankName } from '../core/person';
import { luhnCheckDigit, pad } from '../core/checks';
import { postalAddress } from '../core/iso20022';
import { NAMES } from './names';

const PLACES = [
  { city: 'Johannesburg', province: 'Gauteng', suburbs: [['Rosebank', '2196'], ['Randburg', '2194'], ['Melville', '2092'], ['Soweto', '1804']] },
  { city: 'Pretoria', province: 'Gauteng', suburbs: [['Hatfield', '0083'], ['Brooklyn', '0181'], ['Centurion', '0157']] },
  { city: 'Cape Town', province: 'Western Cape', suburbs: [['Sea Point', '8005'], ['Claremont', '7708'], ['Observatory', '7925'], ['Bellville', '7530']] },
  { city: 'Durban', province: 'KwaZulu-Natal', suburbs: [['Umhlanga', '4319'], ['Berea', '4001'], ['Westville', '3629']] },
  { city: 'Gqeberha', province: 'Eastern Cape', suburbs: [['Summerstrand', '6001'], ['Walmer', '6070']] },
  { city: 'Bloemfontein', province: 'Free State', suburbs: [['Westdene', '9301'], ['Universitas', '9301']] },
];
const STREETS = ['Jan Smuts Avenue', 'Main Road', 'Church Street', 'Oxford Road', 'Long Street', 'Nelson Mandela Drive', 'Voortrekker Road', 'Beach Road', 'Florida Road', 'Victoria Street'];
// Universal branch codes. Account numbers carry bank-specific check digits (CDV) that are not published.
const BANKS = [
  { name: 'Absa Bank', bic: 'ABSAZAJJ', branch: '632005', prefix: '4', length: 10 },
  { name: 'Capitec Bank', bic: 'CABLZAJJ', branch: '470010', prefix: '1', length: 10 },
  { name: 'First National Bank', bic: 'FIRNZAJJ', branch: '250655', prefix: '6', length: 11 },
  { name: 'Nedbank', bic: 'NEDSZAJJ', branch: '198765', prefix: '1', length: 10 },
  { name: 'Standard Bank', bic: 'SBZAZAJJ', branch: '051001', prefix: '0', length: 9 },
];

export const za: CountryModule = {
  code: 'ZA',
  name: 'South Africa',
  flag: '🇿🇦',
  currency: 'ZAR',
  group: 'Middle East & Africa',
  banks: BANKS.map(bankName),
  generate(rng, options) {
    const gender = pickGender(rng, options);
    const given = rng.pick(NAMES.ZA[gender]);
    const family = rng.pick(NAMES.ZA.family);
    const dob = birthDate(rng, options);

    const place = rng.pick(PLACES);
    const [suburb, postcode] = rng.pick(place.suburbs);
    const street = rng.pick(STREETS);
    const number = rng.int(1, 250);

    // YYMMDD, then a sequence number (0000–4999 female, 5000–9999 male), citizenship (0 = citizen), 8, Luhn.
    const sequence = gender === 'female' ? rng.int(0, 4999) : rng.int(5000, 9999);
    const idBody = `${pad(dob.year % 100, 2)}${pad(dob.month, 2)}${pad(dob.day, 2)}${pad(sequence, 4)}08`;
    const idNumber = idBody + luhnCheckDigit(idBody);

    const bank = pickBank(rng, BANKS, options);
    const account = bank.prefix + rng.digits(bank.length - 1);

    return {
      gender,
      name: { full: `${given} ${family}`, given, family, accountHolder: `${given[0]} ${family}`.toUpperCase() },
      dateOfBirth: dob.iso,
      age: dob.age,
      nationality: 'South African',
      address: {
        lines: [`${number} ${street}`, suburb, `${place.city} ${postcode}`],
        structured: postalAddress({
          StrtNm: street,
          BldgNb: number,
          PstCd: postcode,
          TwnNm: place.city,
          TwnLctnNm: suburb,
          CtrySubDvsn: place.province,
          Ctry: 'ZA',
        }),
      },
      phone: `+27 ${rng.pick(['6', '7', '8'])}${rng.digits(1)} ${rng.digits(3)} ${rng.digits(4)}`,
      email: email(rng, given, family.replace(/ /g, '')),
      identity: [{ label: 'South African ID number', value: idNumber, check: 'SA ID Luhn' }],
      bank: {
        bankName: bank.name,
        bic: bank.bic,
        currency: 'ZAR',
        domestic: [
          { label: 'Branch code (universal)', value: bank.branch },
          { label: 'Account number', value: account },
          { label: 'Account type', value: rng.pick(['Cheque / Current', 'Savings']) },
        ],
        international: [
          { label: 'SWIFT / BIC', value: bank.bic },
          { label: 'Account number', value: account },
          { label: 'IBAN', value: 'Not used in South Africa' },
        ],
      },
    };
  },
};
