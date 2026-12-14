import type { CountryModule } from '../core/types';
import { birthDate, email, pickGender, pickBank, bankName } from '../core/person';
import { pad } from '../core/checks';
import { postalAddress } from '../core/iso20022';
import { pickEthnicity, seaName } from './sea-names';

// `pb` is the MyKad place-of-birth (state) code.
const PLACES = [
  { city: 'Kuala Lumpur', state: 'Wilayah Persekutuan Kuala Lumpur', pb: '14', pc: [50000, 60000], streets: ['Jalan Ampang', 'Jalan Tun Razak', 'Jalan Bukit Bintang', 'Jalan Ipoh'] },
  { city: 'Petaling Jaya', state: 'Selangor', pb: '10', pc: [46000, 47999], streets: ['Jalan SS 2/24', 'Jalan 17/1', 'Jalan PJU 1/3'] },
  { city: 'Shah Alam', state: 'Selangor', pb: '10', pc: [40000, 40999], streets: ['Jalan Plumbum 7/102', 'Persiaran Kayangan'] },
  { city: 'Johor Bahru', state: 'Johor', pb: '01', pc: [80000, 81999], streets: ['Jalan Wong Ah Fook', 'Jalan Skudai', 'Jalan Tebrau'] },
  { city: 'George Town', state: 'Pulau Pinang', pb: '07', pc: [10000, 11999], streets: ['Lebuh Chulia', 'Jalan Burma', 'Jalan Macalister'] },
  { city: 'Ipoh', state: 'Perak', pb: '08', pc: [30000, 31999], streets: ['Jalan Sultan Idris Shah', 'Jalan Raja Musa Aziz'] },
  { city: 'Kota Kinabalu', state: 'Sabah', pb: '12', pc: [88000, 88999], streets: ['Jalan Gaya', 'Jalan Lintas'] },
  { city: 'Kuching', state: 'Sarawak', pb: '13', pc: [93000, 93999], streets: ['Jalan Padungan', 'Jalan Tun Jugah'] },
];
// Account lengths follow each bank and have no public check digit.
const BANKS = [
  { name: 'Maybank', bic: 'MBBEMYKL', length: 12 },
  { name: 'CIMB Bank', bic: 'CIBBMYKL', length: 10 },
  { name: 'Public Bank', bic: 'PBBEMYKL', length: 10 },
  { name: 'RHB Bank', bic: 'RHBBMYKL', length: 14 },
  { name: 'Hong Leong Bank', bic: 'HLBBMYKL', length: 11 },
];

export const my: CountryModule = {
  code: 'MY',
  name: 'Malaysia',
  flag: '🇲🇾',
  currency: 'MYR',
  group: 'Asia-Pacific',
  banks: BANKS.map(bankName),
  generate(rng, options) {
    const gender = pickGender(rng, options);
    const name = seaName(rng, gender, pickEthnicity(rng, { Chinese: 23, Malay: 70, Indian: 7 }), 'MY');
    const dob = birthDate(rng, options);

    const place = rng.pick(PLACES);
    const street = rng.pick(place.streets);
    const number = rng.int(1, 150);
    const postcode = pad(rng.int(place.pc[0], place.pc[1]), 5);

    // YYMMDD-PB-###G: no check digit; the last digit is odd for men and even for women.
    const last = rng.int(0, 4) * 2 + (gender === 'male' ? 1 : 0);
    const mykad = `${pad(dob.year % 100, 2)}${pad(dob.month, 2)}${pad(dob.day, 2)}-${place.pb}-${rng.digits(3)}${last}`;

    const bank = pickBank(rng, BANKS, options);
    const account = rng.digits(bank.length, true);
    const mobile = `+60 1${rng.pick(['2', '3', '6', '7', '9'])}-${rng.digits(3)} ${rng.digits(4)}`;

    return {
      gender,
      name: { full: name.full, given: name.given, family: name.family, accountHolder: name.full.toUpperCase(), parts: name.parts },
      dateOfBirth: dob.iso,
      age: dob.age,
      nationality: 'Malaysian',
      address: {
        lines: [`No. ${number}, ${street}`, `${postcode} ${place.city}`, place.state],
        structured: postalAddress({
          StrtNm: street,
          BldgNb: number,
          PstCd: postcode,
          TwnNm: place.city,
          CtrySubDvsn: place.state,
          Ctry: 'MY',
        }),
      },
      phone: mobile,
      email: email(rng, name.given, name.family),
      identity: [{ label: 'MyKad number', value: mykad }],
      bank: {
        bankName: bank.name,
        bic: bank.bic,
        currency: 'MYR',
        domestic: [{ label: 'Account number', value: account }],
        international: [
          { label: 'SWIFT / BIC', value: bank.bic },
          { label: 'Account number', value: account },
          { label: 'IBAN', value: 'Not used in Malaysia' },
        ],
        extras: [
          { label: 'DuitNow (mobile)', value: mobile },
          { label: 'DuitNow (MyKad)', value: mykad.replace(/-/g, '') },
        ],
      },
    };
  },
};
