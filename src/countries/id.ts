import type { CountryModule } from '../core/types';
import { birthDate, email, pickGender, pickBank, bankName } from '../core/person';
import { pad } from '../core/checks';
import { postalAddress } from '../core/iso20022';
import { NAMES } from './names';

// `region` is the 4-digit province + regency code that starts the NIK.
const PLACES = [
  { city: 'Jakarta Selatan', province: 'DKI Jakarta', region: '3171', areas: [['Karet Semanggi', 'Setiabudi', '12930'], ['Kebayoran Baru', 'Kebayoran Baru', '12110'], ['Pela Mampang', 'Mampang Prapatan', '12720']], streets: ['Jl. Jenderal Sudirman', 'Jl. H.R. Rasuna Said', 'Jl. Kemang Raya'] },
  { city: 'Jakarta Pusat', province: 'DKI Jakarta', region: '3173', areas: [['Gambir', 'Gambir', '10110'], ['Menteng', 'Menteng', '10310']], streets: ['Jl. M.H. Thamrin', 'Jl. Cikini Raya'] },
  { city: 'Bandung', province: 'Jawa Barat', region: '3273', areas: [['Dago', 'Coblong', '40135'], ['Citarum', 'Bandung Wetan', '40115']], streets: ['Jl. Ir. H. Juanda', 'Jl. Riau', 'Jl. Braga'] },
  { city: 'Surabaya', province: 'Jawa Timur', region: '3578', areas: [['Gubeng', 'Gubeng', '60281'], ['Darmo', 'Wonokromo', '60241']], streets: ['Jl. Raya Darmo', 'Jl. Pemuda', 'Jl. Basuki Rahmat'] },
  { city: 'Medan', province: 'Sumatera Utara', region: '1275', areas: [['Petisah Tengah', 'Medan Petisah', '20112']], streets: ['Jl. Gatot Subroto', 'Jl. Iskandar Muda'] },
  { city: 'Yogyakarta', province: 'DI Yogyakarta', region: '3471', areas: [['Terban', 'Gondokusuman', '55223']], streets: ['Jl. Malioboro', 'Jl. Kaliurang'] },
  { city: 'Denpasar', province: 'Bali', region: '5171', areas: [['Sanur', 'Denpasar Selatan', '80228']], streets: ['Jl. Danau Tamblingan', 'Jl. Teuku Umar'] },
  { city: 'Makassar', province: 'Sulawesi Selatan', region: '7371', areas: [['Losari', 'Ujung Pandang', '90111']], streets: ['Jl. Penghibur', 'Jl. Somba Opu'] },
];
// 3-digit bank codes; account lengths follow each bank and have no public check digit.
const BANKS = [
  { name: 'Bank Central Asia (BCA)', bic: 'CENAIDJA', code: '014', length: 10 },
  { name: 'Bank Mandiri', bic: 'BMRIIDJA', code: '008', length: 13 },
  { name: 'Bank Rakyat Indonesia (BRI)', bic: 'BRINIDJA', code: '002', length: 15 },
  { name: 'Bank Negara Indonesia (BNI)', bic: 'BNINIDJA', code: '009', length: 10 },
  { name: 'CIMB Niaga', bic: 'BNIAIDJA', code: '022', length: 13 },
];

export const id: CountryModule = {
  code: 'ID',
  name: 'Indonesia',
  flag: '🇮🇩',
  currency: 'IDR',
  group: 'Asia-Pacific',
  banks: BANKS.map(bankName),
  generate(rng, options) {
    const gender = pickGender(rng, options);
    const given = rng.pick(NAMES.ID[gender]);
    const family = rng.pick(NAMES.ID.family);
    const dob = birthDate(rng, options);

    const place = rng.pick(PLACES);
    const [kelurahan, kecamatan, postcode] = rng.pick(place.areas);
    const street = rng.pick(place.streets);
    const number = rng.int(1, 200);
    const rt = pad(rng.int(1, 15), 3);
    const rw = pad(rng.int(1, 12), 3);

    // NIK: province + regency (4), district (2), DDMMYY with 40 added to the day for women, serial (4). No check digit.
    const day = dob.day + (gender === 'female' ? 40 : 0);
    const nik = `${place.region}${pad(rng.int(1, 10), 2)}${pad(day, 2)}${pad(dob.month, 2)}${pad(dob.year % 100, 2)}${pad(rng.int(1, 3000), 4)}`;

    const bank = pickBank(rng, BANKS, options);
    const account = rng.digits(bank.length, true);

    return {
      gender,
      name: { full: `${given} ${family}`, given, family, accountHolder: `${given} ${family}`.toUpperCase() },
      dateOfBirth: dob.iso,
      age: dob.age,
      nationality: 'Indonesian',
      address: {
        lines: [`${street} No. ${number}, RT ${rt}/RW ${rw}`, `Kel. ${kelurahan}, Kec. ${kecamatan}`, `${place.city}, ${place.province} ${postcode}`],
        structured: postalAddress({
          StrtNm: street,
          BldgNb: number,
          PstCd: postcode,
          TwnNm: place.city,
          TwnLctnNm: kelurahan,
          DstrctNm: kecamatan,
          CtrySubDvsn: place.province,
          Ctry: 'ID',
        }),
      },
      phone: `+62 8${rng.pick(['1', '2', '5', '7'])}${rng.digits(1)}-${rng.digits(4)}-${rng.digits(4)}`,
      email: email(rng, given, family),
      identity: [
        { label: 'NIK (Nomor Induk Kependudukan)', value: nik },
        { label: 'NPWP', value: nik },
      ],
      bank: {
        bankName: bank.name,
        bic: bank.bic,
        currency: 'IDR',
        domestic: [
          { label: 'Bank code', value: bank.code },
          { label: 'Account number (nomor rekening)', value: account },
        ],
        international: [
          { label: 'SWIFT / BIC', value: bank.bic },
          { label: 'Account number', value: account },
          { label: 'IBAN', value: 'Not used in Indonesia' },
        ],
      },
      notes: ['Since 2024 an individual’s NPWP (tax number) is their NIK.'],
    };
  },
};
