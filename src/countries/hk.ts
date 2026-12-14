import type { CountryModule } from '../core/types';
import { birthDate, email, pickGender, pickBank, bankName } from '../core/person';
import { pad } from '../core/checks';
import { postalAddress } from '../core/iso20022';
import { ENGLISH_GIVEN, HK_FAMILY, HK_GIVEN } from './names';

/**
 * HKID check digit. Letters count A=10 … Z=35 and a one-letter prefix is padded with a space
 * worth 36. Weights run 9 down to 2; the check is (11 − sum mod 11) mod 11, with 10 written "A".
 */
export function hkidCheck(prefix: string, digits: string): string {
  const letters = prefix.length === 1 ? [36, prefix.charCodeAt(0) - 55] : [...prefix].map((c) => c.charCodeAt(0) - 55);
  const values = [...letters, ...[...digits].map(Number)];
  const sum = values.reduce((s, v, i) => s + v * (9 - i), 0);
  const check = (11 - (sum % 11)) % 11;
  return check === 10 ? 'A' : String(check);
}

const PLACES = [
  { region: 'Kowloon', regionZh: '九龍', district: 'Tsim Sha Tsui', districtZh: '尖沙咀', streets: [['彌敦道', 'Nathan Road'], ['加連威老道', 'Granville Road']] },
  { region: 'Kowloon', regionZh: '九龍', district: 'Mong Kok', districtZh: '旺角', streets: [['亞皆老街', 'Argyle Street'], ['西洋菜南街', 'Sai Yeung Choi Street South']] },
  { region: 'Kowloon', regionZh: '九龍', district: 'Kwun Tong', districtZh: '觀塘', streets: [['觀塘道', 'Kwun Tong Road'], ['開源道', 'Hoi Yuen Road']] },
  { region: 'Hong Kong Island', regionZh: '香港', district: 'Causeway Bay', districtZh: '銅鑼灣', streets: [['軒尼詩道', 'Hennessy Road'], ['怡和街', 'Yee Wo Street']] },
  { region: 'Hong Kong Island', regionZh: '香港', district: 'Wan Chai', districtZh: '灣仔', streets: [['駱克道', 'Lockhart Road'], ['莊士敦道', 'Johnston Road']] },
  { region: 'Hong Kong Island', regionZh: '香港', district: 'North Point', districtZh: '北角', streets: [['英皇道', "King's Road"], ['渣華道', 'Java Road']] },
  { region: 'New Territories', regionZh: '新界', district: 'Sha Tin', districtZh: '沙田', streets: [['大埔道', 'Tai Po Road'], ['沙田正街', 'Sha Tin Centre Street']] },
  { region: 'New Territories', regionZh: '新界', district: 'Tsuen Wan', districtZh: '荃灣', streets: [['青山公路', 'Castle Peak Road'], ['沙咀道', 'Sha Tsui Road']] },
  { region: 'New Territories', regionZh: '新界', district: 'Tseung Kwan O', districtZh: '將軍澳', streets: [['常寧路', 'Chung Ning Road'], ['唐德街', 'Tong Tak Street']] },
];
const BUILDINGS = [['海景閣', 'Harbour View Court'], ['富豪花園', 'Fortune Garden'], ['金輝大廈', 'Golden Glory Mansion'], ['翠雅閣', 'Tsui Nga Court'], ['美麗大廈', 'Mei Lai Building'], ['怡安閣', 'Yee On Court']];
// Single-letter HKID prefixes in current use for permanent residents.
const HKID_PREFIXES = ['A', 'C', 'D', 'E', 'G', 'H', 'K', 'M', 'P', 'R', 'V', 'Y', 'Z'];
// Bank code (3) + branch (3) + account; formats differ by bank and have no public check digit.
const BANKS = [
  { en: 'HSBC', zh: '香港上海滙豐銀行', bic: 'HSBCHKHH', code: '004', groups: [6, 3] },
  { en: 'Hang Seng Bank', zh: '恒生銀行', bic: 'HASEHKHH', code: '024', groups: [6, 3] },
  { en: 'Bank of China (Hong Kong)', zh: '中國銀行（香港）', bic: 'BKCHHKHH', code: '012', groups: [2, 8] },
  { en: 'Standard Chartered Bank (Hong Kong)', zh: '渣打銀行（香港）', bic: 'SCBLHKHH', code: '003', groups: [8] },
  { en: 'The Bank of East Asia', zh: '東亞銀行', bic: 'BEASHKHH', code: '015', groups: [2, 7] },
];

/** "Tai-man" → "Tai Man", as printed on an HKID card. */
const spaced = (given: string) => given.split('-').map((s) => s[0].toUpperCase() + s.slice(1)).join(' ');

export const hk: CountryModule = {
  code: 'HK',
  name: 'Hong Kong',
  flag: '🇭🇰',
  currency: 'HKD',
  group: 'Asia-Pacific',
  banks: BANKS.map(bankName),
  generate(rng, options) {
    const gender = pickGender(rng, options);
    const [familyZh, family] = rng.pick(HK_FAMILY);
    const [givenZh, givenRaw] = rng.pick(HK_GIVEN[gender]);
    const chineseGiven = spaced(givenRaw);
    const english = rng.bool(0.5) ? rng.pick(ENGLISH_GIVEN[gender]) : undefined;
    const dob = birthDate(rng, options);

    const place = rng.pick(PLACES);
    const [streetZh, street] = rng.pick(place.streets);
    const [buildingZh, building] = rng.pick(BUILDINGS);
    const number = rng.int(1, 300);
    const floor = rng.int(2, 40);
    const flat = rng.pick(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);

    const prefix = rng.pick(HKID_PREFIXES);
    const idDigits = rng.digits(6);
    const hkid = `${prefix}${idDigits}(${hkidCheck(prefix, idDigits)})`;

    const bank = pickBank(rng, BANKS, options);
    const branch = pad(rng.int(1, 899), 3);
    const account = [branch, ...bank.groups.map((n) => rng.digits(n))].join('-');
    const mobile = `+852 ${rng.pick(['5', '6', '9'])}${rng.digits(3)} ${rng.digits(4)}`;
    const holder = `${family} ${chineseGiven}${english ? ` ${english}` : ''}`.toUpperCase();

    return {
      gender,
      name: {
        full: english ? `${english} ${family} ${chineseGiven}` : `${family} ${chineseGiven}`,
        given: english ?? chineseGiven,
        family,
        native: familyZh + givenZh,
        accountHolder: holder,
        parts: [
          { label: 'Chinese name (中文姓名)', value: familyZh + givenZh, latin: null },
          { label: 'Name on HKID', value: `${family.toUpperCase()}, ${chineseGiven}${english ? ` ${english}` : ''}` },
          { label: 'Name order', value: 'Family name first; an English name, if any, goes before it in everyday use' },
        ],
      },
      dateOfBirth: dob.iso,
      age: dob.age,
      nationality: 'Chinese (Hong Kong SAR)',
      // Hong Kong has no postcodes.
      address: {
        lines: [`Flat ${flat}, ${floor}/F, ${building}`, `${number} ${street}`, `${place.district}, ${place.region}`],
        native: [`${place.regionZh}${place.districtZh}${streetZh}${number}號${buildingZh}${floor}樓${flat}室`],
        structured: postalAddress({
          StrtNm: street,
          BldgNb: number,
          BldgNm: building,
          Flr: `${floor}/F`,
          Room: `Flat ${flat}`,
          TwnNm: place.district,
          CtrySubDvsn: place.region,
          Ctry: 'HK',
        }),
      },
      phone: mobile,
      email: email(rng, english ?? givenRaw.replace('-', ''), family),
      identity: [{ label: 'HKID (香港身份證號碼)', value: hkid, check: 'HKID check digit (mod 11)' }],
      bank: {
        bankName: bank.en,
        bankNameNative: bank.zh,
        bic: bank.bic,
        currency: 'HKD',
        domestic: [
          { label: 'Bank code (銀行編號)', value: bank.code },
          { label: 'Branch code (分行編號)', value: branch },
          { label: 'Account number (戶口號碼)', value: account },
        ],
        international: [
          { label: 'SWIFT / BIC', value: bank.bic },
          { label: 'Account number', value: bank.code + account.replace(/-/g, '') },
          { label: 'IBAN', value: 'Not used in Hong Kong' },
        ],
        extras: [
          { label: 'FPS ID (轉數快識別碼)', value: rng.digits(7, true) },
          { label: 'FPS (mobile)', value: mobile },
        ],
      },
    };
  },
};
