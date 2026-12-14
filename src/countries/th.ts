import type { CountryModule } from '../core/types';
import { birthDate, email, pickGender, pickBank, bankName } from '../core/person';
import { pad, weightedSum } from '../core/checks';
import { postalAddress } from '../core/iso20022';
import { TH_FAMILY, TH_GIVEN } from './names';

/** Thai citizen ID check digit: weights 13 down to 2, then (11 − sum mod 11) mod 10. */
export function thaiIdCheck(first12: string): number {
  return (11 - (weightedSum(first12, [13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2]) % 11)) % 10;
}

// Bangkok uses khwaeng/khet; elsewhere it is tambon/amphoe. `code` is the province code in the ID.
const PLACES = [
  { province: 'Bangkok', provinceTh: 'กรุงเทพมหานคร', code: '10', bkk: true, areas: [
    ['คลองเตยเหนือ', 'Khlong Toei Nuea', 'วัฒนา', 'Watthana', '10110'],
    ['ลุมพินี', 'Lumphini', 'ปทุมวัน', 'Pathum Wan', '10330'],
    ['ลาดยาว', 'Lat Yao', 'จตุจักร', 'Chatuchak', '10900'],
    ['สีลม', 'Si Lom', 'บางรัก', 'Bang Rak', '10500'],
  ], roads: [['ถนนสุขุมวิท', 'Sukhumvit Road'], ['ถนนพหลโยธิน', 'Phahonyothin Road'], ['ถนนรัชดาภิเษก', 'Ratchadaphisek Road'], ['ถนนสีลม', 'Si Lom Road']] },
  { province: 'Chiang Mai', provinceTh: 'เชียงใหม่', code: '50', bkk: false, areas: [
    ['ศรีภูมิ', 'Si Phum', 'เมืองเชียงใหม่', 'Mueang Chiang Mai', '50200'],
    ['สุเทพ', 'Suthep', 'เมืองเชียงใหม่', 'Mueang Chiang Mai', '50200'],
  ], roads: [['ถนนนิมมานเหมินท์', 'Nimmanhaemin Road'], ['ถนนห้วยแก้ว', 'Huai Kaeo Road']] },
  { province: 'Khon Kaen', provinceTh: 'ขอนแก่น', code: '40', bkk: false, areas: [
    ['ในเมือง', 'Nai Mueang', 'เมืองขอนแก่น', 'Mueang Khon Kaen', '40000'],
  ], roads: [['ถนนมิตรภาพ', 'Mittraphap Road'], ['ถนนศรีจันทร์', 'Si Chan Road']] },
  { province: 'Phuket', provinceTh: 'ภูเก็ต', code: '83', bkk: false, areas: [
    ['ตลาดใหญ่', 'Talat Yai', 'เมืองภูเก็ต', 'Mueang Phuket', '83000'],
  ], roads: [['ถนนเทพกระษัตรี', 'Thep Krasattri Road'], ['ถนนภูเก็ต', 'Phuket Road']] },
  { province: 'Nonthaburi', provinceTh: 'นนทบุรี', code: '12', bkk: false, areas: [
    ['บางกระสอ', 'Bang Kraso', 'เมืองนนทบุรี', 'Mueang Nonthaburi', '11000'],
  ], roads: [['ถนนงามวงศ์วาน', 'Ngam Wong Wan Road'], ['ถนนรัตนาธิเบศร์', 'Rattanathibet Road']] },
];
// 3-digit bank codes; 10-digit accounts written xxx-x-xxxxx-x, with no public check digit.
const BANKS = [
  { en: 'Bangkok Bank', th: 'ธนาคารกรุงเทพ', bic: 'BKKBTHBK', code: '002' },
  { en: 'Kasikornbank', th: 'ธนาคารกสิกรไทย', bic: 'KASITHBK', code: '004' },
  { en: 'Siam Commercial Bank', th: 'ธนาคารไทยพาณิชย์', bic: 'SICOTHBK', code: '014' },
  { en: 'Krungthai Bank', th: 'ธนาคารกรุงไทย', bic: 'KRTHTHBK', code: '006' },
  { en: 'Bank of Ayudhya (Krungsri)', th: 'ธนาคารกรุงศรีอยุธยา', bic: 'AYUDTHBK', code: '025' },
];

export const th: CountryModule = {
  code: 'TH',
  name: 'Thailand',
  flag: '🇹🇭',
  currency: 'THB',
  group: 'Asia-Pacific',
  banks: BANKS.map(bankName),
  generate(rng, options) {
    const gender = pickGender(rng, options);
    const [givenTh, given] = rng.pick(TH_GIVEN[gender]);
    const [familyTh, family] = rng.pick(TH_FAMILY);
    const [titleTh, title] = gender === 'male' ? ['นาย', 'MR'] : rng.pick([['นาง', 'MRS'], ['นางสาว', 'MISS']]);
    const dob = birthDate(rng, options);

    const place = rng.pick(PLACES);
    const [subTh, sub, distTh, dist, postcode] = rng.pick(place.areas);
    const [roadTh, road] = rng.pick(place.roads);
    const house = `${rng.int(1, 300)}/${rng.int(1, 150)}`;
    const [subPrefix, distPrefix] = place.bkk ? ['แขวง', 'เขต'] : ['ตำบล', 'อำเภอ'];

    // Category 1 (registered at birth) for people born from 1984, when the scheme began; 3 before that.
    const idBody = `${dob.year >= 1984 ? 1 : 3}${place.code}${pad(rng.int(1, 20), 2)}${rng.digits(7)}`;
    const thaiId = idBody + thaiIdCheck(idBody);
    const formattedId = `${thaiId[0]}-${thaiId.slice(1, 5)}-${thaiId.slice(5, 10)}-${thaiId.slice(10, 12)}-${thaiId[12]}`;

    const bank = pickBank(rng, BANKS, options);
    const account = rng.digits(10);
    const mobile = `+66 ${rng.pick(['6', '8', '9'])}${rng.digits(1)} ${rng.digits(3)} ${rng.digits(4)}`;

    return {
      gender,
      name: {
        full: `${given} ${family}`,
        given,
        family,
        native: `${givenTh} ${familyTh}`,
        accountHolder: `${titleTh} ${givenTh} ${familyTh}`,
        accountHolderLatin: `${title} ${given} ${family}`.toUpperCase(),
        parts: [{ label: 'Title (คำนำหน้าชื่อ)', value: titleTh, latin: title }],
      },
      dateOfBirth: dob.iso,
      age: dob.age,
      nationality: 'Thai',
      address: {
        lines: [`${house} ${road}`, `${sub}, ${dist}`, `${place.province} ${postcode}`],
        native: [`${house} ${roadTh} ${subPrefix}${subTh} ${distPrefix}${distTh}`, `${place.provinceTh} ${postcode}`],
        structured: postalAddress({
          StrtNm: road,
          BldgNb: house,
          PstCd: postcode,
          TwnNm: place.province,
          TwnLctnNm: sub,
          DstrctNm: dist,
          Ctry: 'TH',
        }),
      },
      phone: mobile,
      email: email(rng, given, family),
      identity: [{ label: 'Thai national ID (เลขประจำตัวประชาชน)', value: formattedId, check: 'Thai ID check digit (mod 11)' }],
      bank: {
        bankName: bank.en,
        bankNameNative: bank.th,
        bic: bank.bic,
        currency: 'THB',
        domestic: [
          { label: 'Bank code (รหัสธนาคาร)', value: bank.code },
          { label: 'Account number (เลขที่บัญชี)', value: `${account.slice(0, 3)}-${account[3]}-${account.slice(4, 9)}-${account[9]}` },
        ],
        international: [
          { label: 'SWIFT / BIC', value: bank.bic },
          { label: 'Account number', value: account },
          { label: 'IBAN', value: 'Not used in Thailand' },
        ],
        extras: [
          { label: 'PromptPay (mobile)', value: mobile },
          { label: 'PromptPay (national ID)', value: thaiId },
        ],
      },
    };
  },
};
