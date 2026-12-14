import type { CountryModule } from '../core/types';
import { birthDate, email, pickGender, pickBank, bankName } from '../core/person';
import { pad } from '../core/checks';
import { postalAddress } from '../core/iso20022';
import { TW_FAMILY, TW_GIVEN } from './names';

/** Two-digit values of the ID's leading letter; the order is historical, not alphabetical. */
const LETTER_CODE: Record<string, number> = {
  A: 10, B: 11, C: 12, D: 13, E: 14, F: 15, G: 16, H: 17, I: 34, J: 18, K: 19, L: 20, M: 21,
  N: 22, O: 35, P: 23, Q: 24, R: 25, S: 26, T: 27, U: 28, V: 29, W: 32, X: 30, Y: 31, Z: 33,
};

/** National ID check digit: letter code (2 digits) and 8 digits weighted 1,9,8…1; the total including the check is divisible by 10. */
export function twIdCheck(letter: string, digits8: string): number {
  const all = `${LETTER_CODE[letter]}${digits8}`;
  const sum = [...all].reduce((s, d, i) => s + Number(d) * [1, 9, 8, 7, 6, 5, 4, 3, 2, 1][i], 0);
  return (10 - (sum % 10)) % 10;
}

const CITIES = [
  { zh: '臺北市', en: 'Taipei City', letter: 'A', districts: [['中正區', 'Zhongzheng Dist.', '100'], ['大安區', "Da'an Dist.", '106'], ['信義區', 'Xinyi Dist.', '110']] },
  { zh: '新北市', en: 'New Taipei City', letter: 'F', districts: [['板橋區', 'Banqiao Dist.', '220'], ['新店區', 'Xindian Dist.', '231']] },
  { zh: '臺中市', en: 'Taichung City', letter: 'B', districts: [['西屯區', 'Xitun Dist.', '407'], ['北區', 'North Dist.', '404']] },
  { zh: '高雄市', en: 'Kaohsiung City', letter: 'E', districts: [['苓雅區', 'Lingya Dist.', '802'], ['前鎮區', 'Qianzhen Dist.', '806']] },
  { zh: '臺南市', en: 'Tainan City', letter: 'D', districts: [['東區', 'East Dist.', '701']] },
  { zh: '桃園市', en: 'Taoyuan City', letter: 'H', districts: [['桃園區', 'Taoyuan Dist.', '330']] },
];
const ROADS = [['中山路', 'Zhongshan Rd.'], ['民生路', 'Minsheng Rd.'], ['中正路', 'Zhongzheng Rd.'], ['復興路', 'Fuxing Rd.'], ['和平東路', 'Heping E. Rd.'], ['忠孝東路', 'Zhongxiao E. Rd.'], ['建國路', 'Jianguo Rd.']];
const SECTIONS = [['', ''], ['一段', 'Sec. 1, '], ['二段', 'Sec. 2, '], ['三段', 'Sec. 3, ']];
// 3-digit bank codes; account lengths follow each bank and have no public check digit.
const BANKS = [
  { en: 'Bank of Taiwan', zh: '臺灣銀行', bic: 'BKTWTWTP', code: '004', length: 12 },
  { en: 'Cathay United Bank', zh: '國泰世華商業銀行', bic: 'UWCBTWTP', code: '013', length: 12 },
  { en: 'Taipei Fubon Bank', zh: '台北富邦商業銀行', bic: 'TPBKTWTP', code: '012', length: 14 },
  { en: 'E.SUN Bank', zh: '玉山商業銀行', bic: 'ESUNTWTP', code: '808', length: 13 },
  { en: 'CTBC Bank', zh: '中國信託商業銀行', bic: 'CTCBTWTP', code: '822', length: 12 },
];

export const tw: CountryModule = {
  code: 'TW',
  name: 'Taiwan',
  flag: '🇹🇼',
  currency: 'TWD',
  group: 'Asia-Pacific',
  banks: BANKS.map(bankName),
  generate(rng, options) {
    const gender = pickGender(rng, options);
    const [familyZh, family] = rng.pick(TW_FAMILY);
    const [givenZh, givenRaw] = rng.pick(TW_GIVEN[gender]);
    // Passports capitalise both syllables: "Chih-Ming".
    const given = givenRaw.replace(/-(\w)/, (_, c: string) => `-${c.toUpperCase()}`);
    const dob = birthDate(rng, options);

    const city = rng.pick(CITIES);
    const [districtZh, district, zip3] = rng.pick(city.districts);
    const [roadZh, roadEn] = rng.pick(ROADS);
    const [sectionZh, sectionEn] = rng.pick(SECTIONS);
    const street = `${sectionEn}${roadEn}`;
    const number = rng.int(1, 400);
    const floor = rng.int(2, 20);
    const postcode = zip3 + pad(rng.int(1, 999), 3);

    const digits8 = (gender === 'male' ? '1' : '2') + rng.digits(7);
    const nationalId = `${city.letter}${digits8}${twIdCheck(city.letter, digits8)}`;

    const bank = pickBank(rng, BANKS, options);
    const account = rng.digits(bank.length);

    return {
      gender,
      name: {
        full: `${family} ${given}`,
        given,
        family,
        native: familyZh + givenZh,
        accountHolder: familyZh + givenZh,
        accountHolderLatin: `${family}, ${given}`.toUpperCase(),
        parts: [{ label: 'Name order', value: 'Family name first' }],
      },
      dateOfBirth: dob.iso,
      age: dob.age,
      nationality: 'Taiwanese',
      address: {
        lines: [`${floor}F., No. ${number}, ${street}`, `${district}, ${city.en} ${postcode}`],
        native: [`${postcode}${city.zh}${districtZh}${roadZh}${sectionZh}${number}號${floor}樓`],
        structured: postalAddress({
          StrtNm: street,
          BldgNb: number,
          Flr: `${floor}F`,
          PstCd: postcode,
          TwnNm: city.en,
          DstrctNm: district,
          Ctry: 'TW',
        }),
      },
      phone: `+886 9${rng.digits(2)} ${rng.digits(3)} ${rng.digits(3)}`,
      email: email(rng, given, family),
      identity: [{ label: 'National ID (身分證統一編號)', value: nationalId, check: 'Taiwan ID checksum (mod 10)' }],
      bank: {
        bankName: bank.en,
        bankNameNative: bank.zh,
        bic: bank.bic,
        currency: 'TWD',
        domestic: [
          { label: 'Bank code (銀行代碼)', value: bank.code },
          { label: 'Account number (帳號)', value: account },
        ],
        international: [
          { label: 'SWIFT / BIC', value: bank.bic },
          { label: 'Account number', value: account },
          { label: 'IBAN', value: 'Not used in Taiwan' },
        ],
      },
    };
  },
};
