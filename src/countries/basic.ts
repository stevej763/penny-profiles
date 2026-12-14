/**
 * Basic-tier countries: every country in the SWIFT IBAN registry that has no full module.
 *
 * A basic persona has a name, birth date, address, phone, email and a checksum-valid IBAN with
 * the bank's BIC. It has no domestic account details or identity documents. Where the
 * country's BBAN carries national check digits that validators enforce (BA, CZ, HU, MC, ME, MK,
 * RS, SI) or embeds another identifier (the Icelandic kennitala), those are computed properly.
 */
import type { BankAccount, CountryModule } from '../core/types';
import type { Rng } from '../core/rng';
import { ascii, birthDate, email, pickBank, pickGender, type BirthDate, type Gendered } from '../core/person';
import { formatIban, makeIban } from '../core/iban';
import { mod97, pad, weightedSum } from '../core/checks';
import { postalAddress } from '../core/iso20022';
import { NAMES, GR_GIVEN, GR_FAMILY, surnameFor } from './names';
import { italianCheckChar, ribKey } from './eurozone';

export const BASIC_NOTE =
  'Basic profile: the IBAN and BIC are valid, but this country has no domestic account details or identity documents yet.';

interface BasicBank {
  name: string;
  bic: string;
  /** National bank code used in the BBAN, where it isn't the first four letters of the BIC. */
  code?: string;
}

interface BasicCity {
  name: string;
  /** Postcode pattern: `#` is a random digit, anything else is literal. Omit where there are none; the address then uses a P.O. box. */
  postcode?: string;
}

interface BbanContext {
  rng: Rng;
  bank: BasicBank;
  dob: BirthDate;
}

interface BasicConfig {
  code: string;
  name: string;
  currency: string;
  group: string;
  nationality: string;
  given: Gendered<string[]>;
  /** Gendered surnames are written "male/female". */
  family: string[];
  doubleSurname?: boolean;
  familyFirst?: boolean;
  cities: BasicCity[];
  streets: string[];
  /** 'eu': "Street 12" / "1234 Town"; 'en': "12 Street" / "Town 1234". */
  style?: 'eu' | 'en';
  /** Phone pattern; `#` is a random digit. */
  phone: string;
  banks: BasicBank[];
  bban: (ctx: BbanContext) => string;
}

/** Replace each `#` with a random digit. */
const fill = (rng: Rng, pattern: string) => pattern.replace(/#/g, () => String(rng.int(0, 9)));
const bic4 = (bank: BasicBank) => bank.bic.slice(0, 4);
const code = (bank: BasicBank) => bank.code ?? bic4(bank);

/** ISO 7064 MOD 97-10 check digits appended to a numeric body (BA, ME, MK, RS, SI). */
const mod9710Check = (body: string) => pad(98 - mod97(body + '00'), 2);

/** Czech account: 10 digits whose 6-3-7-9-10-5-8-4-2-1 weighted sum is divisible by 11. */
export function czAccount(rng: Rng): string {
  for (;;) {
    const body = rng.digits(9);
    const r = weightedSum(body, [6, 3, 7, 9, 10, 5, 8, 4, 2]) % 11;
    if (r !== 1) return body + (r === 0 ? 0 : 11 - r);
  }
}

/** Hungarian check digit: weights 9-7-3-1 repeating, (10 − sum mod 10) mod 10. */
export const huCheck = (digits: string) =>
  (10 - (weightedSum(digits, [9, 7, 3, 1, 9, 7, 3, 1, 9, 7, 3, 1, 9, 7, 3].slice(0, digits.length)) % 10)) % 10;

/** Icelandic kennitala: DDMMYY, two random digits, a mod-11 check digit, then the century. */
export function kennitala(rng: Rng, dob: BirthDate): string {
  const head = `${pad(dob.day, 2)}${pad(dob.month, 2)}${pad(dob.year % 100, 2)}`;
  for (;;) {
    const body = head + pad(rng.int(20, 99), 2);
    const r = weightedSum(body, [3, 2, 7, 6, 5, 4, 3, 2]) % 11;
    const check = r === 0 ? 0 : 11 - r;
    if (check < 10) return `${body}${check}${dob.year >= 2000 ? 0 : 9}`;
  }
}

/** Regional-indicator flag, kept for the persona data shape (the UI shows code chips). */
const flagOf = (cc: string) => String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0)));

function basicCountry(config: BasicConfig): CountryModule {
  return {
    code: config.code,
    name: config.name,
    flag: flagOf(config.code),
    currency: config.currency,
    group: config.group,
    basic: true,
    banks: config.banks.map((b) => b.name),
    generate(rng, options) {
      const gender = pickGender(rng, options);
      const given = rng.pick(config.given[gender]);
      const first = rng.pick(config.family);
      let family = surnameFor(first, gender);
      if (config.doubleSurname) family += ' ' + surnameFor(rng.pick(config.family.filter((f) => f !== first)), gender);
      const dob = birthDate(rng, options);

      const city = rng.pick(config.cities);
      const street = rng.pick(config.streets);
      const nb = rng.int(1, 120);
      const pc = city.postcode ? fill(rng, city.postcode) : '';
      // Where there are no postcodes, mail goes to a P.O. box.
      const poBox = city.postcode ? undefined : String(rng.int(100, 99999));
      const lines =
        config.style === 'en'
          ? [`${nb} ${street}`, [city.name, pc].filter(Boolean).join(' ')]
          : [`${street} ${nb}`, [pc, city.name].filter(Boolean).join(' ')];
      if (poBox) lines.splice(1, 0, `P.O. Box ${poBox}`);

      const bank = pickBank(rng, config.banks, options);
      const iban = makeIban(config.code, config.bban({ rng, bank, dob }));
      const account: BankAccount = {
        bankName: bank.name,
        bic: bank.bic,
        currency: config.currency,
        domestic: [],
        international: [
          { label: 'IBAN', value: formatIban(iban), check: 'ISO 13616 mod 97' },
          { label: 'BIC / SWIFT', value: bank.bic },
        ],
      };
      const full = config.familyFirst ? `${family} ${given}` : `${given} ${family}`;

      return {
        gender,
        name: { full, given, family, accountHolder: ascii(full).toUpperCase() },
        dateOfBirth: dob.iso,
        age: dob.age,
        nationality: config.nationality,
        address: {
          lines,
          structured: postalAddress({ StrtNm: street, BldgNb: nb, PstBx: poBox, PstCd: pc, TwnNm: city.name, Ctry: config.code }),
        },
        phone: fill(rng, config.phone),
        email: email(rng, given, family.replace(/[\s'-]+/g, '')),
        identity: [],
        bank: account,
        notes: [BASIC_NOTE],
      };
    },
  };
}

// ---------------------------------------------------------------------------- shared name pools

const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
const pool = (male: string, female: string): Gendered<string[]> => ({ male: list(male), female: list(female) });

const ARAB = pool(
  'Ahmed, Mohammed, Ali, Hassan, Khalid, Omar, Yousef, Abdullah, Ibrahim, Mahmoud, Saeed, Tariq',
  'Fatima, Maryam, Noor, Aisha, Sara, Layla, Huda, Reem, Zainab, Amina, Hanan, Rania',
);
const LATAM = pool(
  'José, Luis, Carlos, Juan, Jorge, Andrés, Daniel, Diego, Mario, Esteban, Miguel, Fernando',
  'María, Ana, Laura, Daniela, Gabriela, Sofía, Valeria, Mariana, Karla, Andrea, Paola, Lucía',
);
const SOUTH_SLAVIC = pool(
  'Nikola, Marko, Stefan, Milan, Aleksandar, Nemanja, Dragan, Luka, Miloš, Dušan, Ivan, Petar',
  'Milica, Jelena, Ana, Marija, Ivana, Jovana, Tijana, Dragana, Snežana, Teodora, Maja, Sanja',
);
const ALBANIAN = pool(
  'Arben, Besnik, Ermal, Fatmir, Gentian, Ilir, Kastriot, Luan, Dritan, Erion, Agron, Valon',
  'Arta, Blerta, Elira, Fjolla, Jonida, Klea, Mirela, Rina, Vjosa, Teuta, Drita, Albana',
);
const ALBANIAN_FAMILY = list('Hoxha, Shehu, Gashi, Krasniqi, Berisha, Leka, Dervishi, Kola, Murati, Basha, Çela, Hasani, Morina, Kelmendi');
const DANISH = pool(
  'Peter, Jens, Lars, Michael, Henrik, Søren, Thomas, Mads, Rasmus, Anders, Niels, Mikkel',
  'Anne, Kirsten, Mette, Hanne, Camilla, Louise, Maria, Ida, Emma, Sofie, Freja, Line',
);
const ENGLISH = { male: NAMES.GB.male, female: NAMES.GB.female };
const GREEK = {
  male: GR_GIVEN.male.map(([, latin]) => latin),
  female: GR_GIVEN.female.map(([, latin]) => latin),
};
const GREEK_FAMILY = GR_FAMILY.map(([, latin]) => latin);
const PORTUGUESE = { male: NAMES.PT.male, female: NAMES.PT.female };

// ---------------------------------------------------------------------------- Europe (euro)

const EURO = 'Eurozone';
const NON_EURO = 'Europe (non-euro)';
const CAUCASUS = 'Caucasus & Central Asia';
const MEA = 'Middle East & Africa';
const AMERICAS = 'Americas';
const APAC = 'Asia-Pacific';

const ad = basicCountry({
  code: 'AD', name: 'Andorra', currency: 'EUR', group: EURO, nationality: 'Andorran',
  given: { male: NAMES.ES.male, female: NAMES.ES.female }, family: NAMES.ES.family, doubleSurname: true,
  cities: [{ name: 'Andorra la Vella', postcode: 'AD500' }, { name: 'Escaldes-Engordany', postcode: 'AD700' }, { name: 'Encamp', postcode: 'AD200' }, { name: 'Sant Julià de Lòria', postcode: 'AD600' }],
  streets: ['Avinguda Meritxell', 'Avinguda Carlemany', 'Carrer Major', 'Avinguda del Fener'],
  phone: '+376 3## ###',
  banks: [{ name: 'Andbank', bic: 'BACAADAD', code: '0001' }, { name: 'Crèdit Andorrà', bic: 'CRDAADAD', code: '0003' }, { name: 'MoraBanc', bic: 'BINAADAD', code: '0004' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(4) + rng.digits(12),
});

const bg = basicCountry({
  code: 'BG', name: 'Bulgaria', currency: 'EUR', group: EURO, nationality: 'Bulgarian',
  given: pool('Georgi, Ivan, Dimitar, Nikolay, Petar, Hristo, Stoyan, Todor, Aleksandar, Martin, Vasil, Kaloyan', 'Maria, Ivanka, Elena, Desislava, Yordanka, Gergana, Viktoria, Nikol, Petya, Radka, Teodora, Svetla'),
  family: list('Ivanov/Ivanova, Georgiev/Georgieva, Dimitrov/Dimitrova, Petrov/Petrova, Nikolov/Nikolova, Hristov/Hristova, Stoyanov/Stoyanova, Todorov/Todorova, Iliev/Ilieva, Vasilev/Vasileva, Angelov/Angelova, Atanasov/Atanasova'),
  cities: [{ name: 'Sofia', postcode: '1###' }, { name: 'Plovdiv', postcode: '40##' }, { name: 'Varna', postcode: '90##' }, { name: 'Burgas', postcode: '80##' }],
  streets: ['bul. Vitosha', 'ul. Georgi S. Rakovski', 'bul. Tsar Osvoboditel', 'ul. Graf Ignatiev', 'bul. Vasil Levski'],
  phone: '+359 88# ### ###',
  banks: [{ name: 'UniCredit Bulbank', bic: 'UNCRBGSF' }, { name: 'DSK Bank', bic: 'STSABGSF' }, { name: 'Postbank', bic: 'BPBIBGSF' }, { name: 'United Bulgarian Bank', bic: 'UBBSBGSF' }],
  bban: ({ rng, bank }) => code(bank) + rng.digits(4) + rng.pick(['10', '15']) + rng.digits(8),
});

const cy = basicCountry({
  code: 'CY', name: 'Cyprus', currency: 'EUR', group: EURO, nationality: 'Cypriot',
  given: GREEK, family: GREEK_FAMILY,
  cities: [{ name: 'Nicosia', postcode: '10##' }, { name: 'Limassol', postcode: '30##' }, { name: 'Larnaca', postcode: '60##' }, { name: 'Paphos', postcode: '80##' }],
  streets: ['Makariou III Avenue', 'Ledras Street', 'Archbishop Kyprianou Street', 'Griva Digeni Avenue', 'Stasinou Avenue'],
  phone: '+357 9# ######',
  banks: [{ name: 'Bank of Cyprus', bic: 'BCYPCY2N', code: '002' }, { name: 'Hellenic Bank', bic: 'HEBACY2N', code: '005' }, { name: 'Eurobank Cyprus', bic: 'ERBKCY2N', code: '018' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(5) + rng.digits(16),
});

const lt = basicCountry({
  code: 'LT', name: 'Lithuania', currency: 'EUR', group: EURO, nationality: 'Lithuanian',
  given: pool('Jonas, Tomas, Mindaugas, Andrius, Darius, Paulius, Mantas, Lukas, Matas, Vytautas, Dovydas, Karolis', 'Ona, Rūta, Jurgita, Laura, Eglė, Greta, Gabija, Ieva, Austėja, Kristina, Agnė, Viktorija'),
  family: list('Kazlauskas/Kazlauskienė, Jankauskas/Jankauskienė, Petrauskas/Petrauskienė, Stankevičius/Stankevičienė, Vasiliauskas/Vasiliauskienė, Žukauskas/Žukauskienė, Butkus/Butkienė, Paulauskas/Paulauskienė, Urbonas/Urbonienė, Kavaliauskas/Kavaliauskienė'),
  cities: [{ name: 'Vilnius', postcode: 'LT-0####' }, { name: 'Kaunas', postcode: 'LT-44###' }, { name: 'Klaipėda', postcode: 'LT-91###' }, { name: 'Šiauliai', postcode: 'LT-76###' }],
  streets: ['Gedimino pr.', 'Laisvės al.', 'Vilniaus g.', 'Pilies g.', 'Konstitucijos pr.'],
  phone: '+370 6## #####',
  banks: [{ name: 'Swedbank', bic: 'HABALT22', code: '73000' }, { name: 'SEB bankas', bic: 'CBVILT2X', code: '70440' }, { name: 'Luminor Bank', bic: 'AGBLLT2X', code: '40100' }, { name: 'Šiaulių bankas', bic: 'CBSBLT26', code: '71800' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(11),
});

const lv = basicCountry({
  code: 'LV', name: 'Latvia', currency: 'EUR', group: EURO, nationality: 'Latvian',
  given: pool('Jānis, Andris, Edgars, Mārtiņš, Kārlis, Roberts, Artūrs, Aivars, Dāvis, Raivis, Toms, Gints', 'Anna, Kristīne, Ilze, Inese, Laura, Līga, Santa, Elīna, Marta, Evelīna, Dace, Zane'),
  family: list('Bērziņš/Bērziņa, Kalniņš/Kalniņa, Ozoliņš/Ozoliņa, Jansons/Jansone, Ozols/Ozola, Liepiņš/Liepiņa, Krūmiņš/Krūmiņa, Balodis/Balode, Zariņš/Zariņa, Pētersons/Pētersone'),
  cities: [{ name: 'Rīga', postcode: 'LV-10##' }, { name: 'Daugavpils', postcode: 'LV-54##' }, { name: 'Liepāja', postcode: 'LV-34##' }, { name: 'Jelgava', postcode: 'LV-30##' }],
  streets: ['Brīvības iela', 'Elizabetes iela', 'Krišjāņa Barona iela', 'Tērbatas iela', 'Lāčplēša iela'],
  phone: '+371 2### ####',
  banks: [{ name: 'Swedbank', bic: 'HABALV22' }, { name: 'SEB banka', bic: 'UNLALV2X' }, { name: 'Citadele', bic: 'PARXLV22' }, { name: 'Luminor Bank', bic: 'RIKOLV2X' }],
  bban: ({ rng, bank }) => code(bank) + rng.digits(13),
});

const mc = basicCountry({
  code: 'MC', name: 'Monaco', currency: 'EUR', group: EURO, nationality: 'Monégasque',
  given: { male: NAMES.FR.male, female: NAMES.FR.female }, family: NAMES.FR.family,
  cities: [{ name: 'Monaco', postcode: '98000' }],
  streets: ['Boulevard des Moulins', 'Avenue de la Costa', 'Boulevard Princesse Charlotte', 'Rue Grimaldi', 'Boulevard Albert Ier'],
  phone: '+377 6 ## ## ## ##',
  banks: [{ name: 'CFM Indosuez Wealth Management', bic: 'CFMOMCMX', code: '12739' }, { name: 'Banque Populaire Méditerranée', bic: 'CCBPMCM1', code: '14607' }],
  bban: ({ rng, bank }) => {
    const branch = rng.digits(5);
    const account = rng.digits(11);
    return bank.code! + branch + account + ribKey(bank.code!, branch, account);
  },
});

const me = basicCountry({
  code: 'ME', name: 'Montenegro', currency: 'EUR', group: EURO, nationality: 'Montenegrin',
  given: SOUTH_SLAVIC,
  family: list('Vujović, Popović, Radović, Đukanović, Vuković, Bulatović, Kovačević, Marković, Perović, Šćekić, Lazović, Radulović'),
  cities: [{ name: 'Podgorica', postcode: '81000' }, { name: 'Nikšić', postcode: '81400' }, { name: 'Bar', postcode: '85000' }, { name: 'Budva', postcode: '85310' }],
  streets: ['Bulevar Svetog Petra Cetinjskog', 'Njegoševa', 'Slobode', 'Bulevar Džordža Vašingtona', 'Hercegovačka'],
  phone: '+382 6# ### ###',
  banks: [{ name: 'Crnogorska komercijalna banka', bic: 'CKBCMEPG', code: '510' }, { name: 'NLB Banka', bic: 'MNBAMEPG', code: '530' }, { name: 'Erste Bank', bic: 'OPPOMEPG', code: '540' }],
  bban: ({ rng, bank }) => {
    const body = bank.code! + rng.digits(13);
    return body + mod9710Check(body);
  },
});

const mt = basicCountry({
  code: 'MT', name: 'Malta', currency: 'EUR', group: EURO, nationality: 'Maltese', style: 'en',
  given: pool('Joseph, John, Mark, Matthew, Luke, Paul, Andrew, Daniel, Michael, Jean, Karl, Ryan', 'Maria, Rita, Sarah, Rebecca, Nicole, Elena, Claire, Martina, Francesca, Doris, Graziella, Stephanie'),
  family: list('Borg, Camilleri, Vella, Farrugia, Zammit, Galea, Micallef, Grech, Attard, Spiteri, Azzopardi, Mifsud'),
  cities: [{ name: 'Valletta', postcode: 'VLT 1###' }, { name: 'Sliema', postcode: 'SLM 1###' }, { name: 'Birkirkara', postcode: 'BKR 1###' }, { name: 'Qormi', postcode: 'QRM 2###' }],
  streets: ['Republic Street', 'Merchants Street', 'Triq il-Kbira', 'Tower Road', 'Triq San Pawl'],
  phone: '+356 99## ####',
  banks: [{ name: 'Bank of Valletta', bic: 'VALLMTMT' }, { name: 'HSBC Bank Malta', bic: 'MMEBMTMT' }, { name: 'APS Bank', bic: 'APSBMTMT' }],
  bban: ({ rng, bank }) => code(bank) + rng.digits(5) + rng.digits(18),
});

const si = basicCountry({
  code: 'SI', name: 'Slovenia', currency: 'EUR', group: EURO, nationality: 'Slovenian',
  given: pool('Luka, Marko, Matej, Žiga, Jan, Nejc, Rok, Andrej, Janez, Gregor, Tadej, Miha', 'Maja, Ana, Eva, Nina, Sara, Mojca, Tina, Urška, Petra, Špela, Katja, Nika'),
  family: list('Novak, Horvat, Kovačič, Krajnc, Zupančič, Potočnik, Kovač, Mlakar, Kos, Vidmar, Golob, Turk'),
  cities: [{ name: 'Ljubljana', postcode: '1000' }, { name: 'Maribor', postcode: '2000' }, { name: 'Celje', postcode: '3000' }, { name: 'Kranj', postcode: '4000' }],
  streets: ['Slovenska cesta', 'Trubarjeva cesta', 'Prešernova ulica', 'Dunajska cesta', 'Gosposvetska cesta'],
  phone: '+386 4# ### ###',
  banks: [{ name: 'NLB', bic: 'LJBASI2X', code: '02' }, { name: 'OTP banka', bic: 'SKBASI2X', code: '03' }, { name: 'Nova KBM', bic: 'KBMASI2X', code: '04' }],
  bban: ({ rng, bank }) => {
    const body = bank.code! + rng.digits(3) + rng.digits(8);
    return body + mod9710Check(body);
  },
});

const sm = basicCountry({
  code: 'SM', name: 'San Marino', currency: 'EUR', group: EURO, nationality: 'Sammarinese',
  given: { male: NAMES.IT.male, female: NAMES.IT.female }, family: NAMES.IT.family,
  cities: [{ name: 'San Marino', postcode: '47890' }, { name: 'Serravalle', postcode: '47899' }, { name: 'Borgo Maggiore', postcode: '47893' }],
  streets: ['Via Ventotto Luglio', 'Via XXV Marzo', 'Via Gino Giacomini', 'Strada di Paderna', 'Via Piana'],
  phone: '+378 66 ######',
  banks: [{ name: 'Cassa di Risparmio della Repubblica di San Marino', bic: 'CSSMSMSM', code: '06067' }, { name: 'Banca di San Marino', bic: 'BSDSSMSM', code: '08540' }, { name: 'Banca Agricola Commerciale', bic: 'BACSSMSM', code: '03034' }],
  bban: ({ rng, bank }) => {
    const cab = '098' + rng.digits(2);
    const account = rng.digits(12);
    return italianCheckChar(bank.code! + cab + account) + bank.code! + cab + account;
  },
});

const va = basicCountry({
  code: 'VA', name: 'Vatican City', currency: 'EUR', group: EURO, nationality: 'Vatican',
  given: { male: NAMES.IT.male, female: NAMES.IT.female }, family: NAMES.IT.family,
  cities: [{ name: 'Città del Vaticano', postcode: '00120' }],
  streets: ['Via del Governatorato', 'Via della Tipografia', 'Via del Pellegrino', 'Via della Posta'],
  phone: '+39 06 698 #####',
  banks: [{ name: 'Istituto per le Opere di Religione', bic: 'IOPRVAVX', code: '001' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(15),
});

const xk = basicCountry({
  code: 'XK', name: 'Kosovo', currency: 'EUR', group: EURO, nationality: 'Kosovar',
  given: ALBANIAN, family: ALBANIAN_FAMILY,
  cities: [{ name: 'Prishtinë', postcode: '10000' }, { name: 'Prizren', postcode: '20000' }, { name: 'Pejë', postcode: '30000' }, { name: 'Gjakovë', postcode: '50000' }],
  streets: ['Bulevardi Nënë Tereza', 'Rruga Agim Ramadani', 'Rruga UÇK', 'Bulevardi Bill Clinton'],
  phone: '+383 4# ### ###',
  banks: [{ name: 'ProCredit Bank', bic: 'MBKOXKPR', code: '11' }, { name: 'Raiffeisen Bank Kosovo', bic: 'RBKOXKPR', code: '15' }, { name: 'TEB', bic: 'TEBKXKPR', code: '20' }],
  bban: ({ rng, bank }) => {
    const body = bank.code! + rng.digits(2) + rng.digits(10);
    return body + mod9710Check(body);
  },
});

// ---------------------------------------------------------------------------- Europe (non-euro)

const al = basicCountry({
  code: 'AL', name: 'Albania', currency: 'ALL', group: NON_EURO, nationality: 'Albanian',
  given: ALBANIAN, family: ALBANIAN_FAMILY,
  cities: [{ name: 'Tiranë', postcode: '10##' }, { name: 'Durrës', postcode: '20##' }, { name: 'Vlorë', postcode: '94##' }, { name: 'Shkodër', postcode: '40##' }],
  streets: ['Rruga e Kavajës', 'Rruga Myslym Shyri', 'Bulevardi Dëshmorët e Kombit', 'Rruga e Durrësit', 'Rruga Ismail Qemali'],
  phone: '+355 6# ### ####',
  banks: [{ name: 'Raiffeisen Bank Albania', bic: 'SGSBALTX', code: '202' }, { name: 'Banka Kombëtare Tregtare', bic: 'NCBAALTX', code: '205' }, { name: 'Credins Bank', bic: 'CDISALTR', code: '212' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(4) + rng.digits(1) + rng.digits(16),
});

const ba = basicCountry({
  code: 'BA', name: 'Bosnia and Herzegovina', currency: 'BAM', group: NON_EURO, nationality: 'Bosnian',
  given: pool('Adnan, Amir, Emir, Haris, Kenan, Mirza, Nedim, Dario, Nikola, Marko, Tarik, Edin', 'Amila, Lejla, Selma, Amra, Ajla, Emina, Jelena, Ivana, Maja, Ana, Merima, Sara'),
  family: list('Hodžić, Hadžić, Begić, Delić, Kovačević, Hasanović, Jovanović, Babić, Marić, Mehmedović, Ibrahimović, Šehić'),
  cities: [{ name: 'Sarajevo', postcode: '71000' }, { name: 'Banja Luka', postcode: '78000' }, { name: 'Tuzla', postcode: '75000' }, { name: 'Mostar', postcode: '88000' }],
  streets: ['Maršala Tita', 'Ferhadija', 'Zmaja od Bosne', 'Kralja Petra I Karađorđevića', 'Titova'],
  phone: '+387 6# ### ###',
  banks: [{ name: 'Raiffeisen Bank BiH', bic: 'RZBABA2S', code: '161' }, { name: 'UniCredit Bank', bic: 'UNCRBA22', code: '338' }, { name: 'Sparkasse Bank', bic: 'ABSBBA22', code: '199' }],
  bban: ({ rng, bank }) => {
    const body = bank.code! + rng.digits(3) + rng.digits(8);
    return body + mod9710Check(body);
  },
});

const cz = basicCountry({
  code: 'CZ', name: 'Czechia', currency: 'CZK', group: NON_EURO, nationality: 'Czech',
  given: pool('Jan, Petr, Jiří, Pavel, Tomáš, Martin, Jakub, Lukáš, Ondřej, Josef, Michal, Vojtěch', 'Jana, Eva, Hana, Lucie, Tereza, Kateřina, Petra, Veronika, Lenka, Markéta, Barbora, Anna'),
  family: list('Novák/Nováková, Svoboda/Svobodová, Novotný/Novotná, Dvořák/Dvořáková, Černý/Černá, Procházka/Procházková, Kučera/Kučerová, Veselý/Veselá, Horák/Horáková, Němec/Němcová, Marek/Marková, Pokorný/Pokorná'),
  cities: [{ name: 'Praha', postcode: '1## ##' }, { name: 'Brno', postcode: '6## ##' }, { name: 'Ostrava', postcode: '7## ##' }, { name: 'Plzeň', postcode: '3## ##' }],
  streets: ['Václavské náměstí', 'Národní', 'Masarykova', 'Husova', 'Palackého', 'Vinohradská'],
  phone: '+420 7## ### ###',
  banks: [{ name: 'Česká spořitelna', bic: 'GIBACZPX', code: '0800' }, { name: 'Komerční banka', bic: 'KOMBCZPP', code: '0100' }, { name: 'ČSOB', bic: 'CEKOCZPP', code: '0300' }, { name: 'Raiffeisenbank', bic: 'RZBCCZPP', code: '5500' }, { name: 'Air Bank', bic: 'AIRACZPP', code: '3030' }],
  // No account-number prefix, which is the norm for personal accounts.
  bban: ({ rng, bank }) => bank.code! + '000000' + czAccount(rng),
});

const dk = basicCountry({
  code: 'DK', name: 'Denmark', currency: 'DKK', group: NON_EURO, nationality: 'Danish',
  given: DANISH,
  family: list('Jensen, Nielsen, Hansen, Pedersen, Andersen, Christensen, Larsen, Sørensen, Rasmussen, Jørgensen, Petersen, Madsen'),
  cities: [{ name: 'København', postcode: '1###' }, { name: 'Aarhus', postcode: '8000' }, { name: 'Odense', postcode: '5000' }, { name: 'Aalborg', postcode: '9000' }],
  streets: ['Vesterbrogade', 'Nørrebrogade', 'Østergade', 'Søndergade', 'Algade', 'Jernbanegade'],
  phone: '+45 ## ## ## ##',
  // Registration numbers: the first digit identifies the bank, the rest the branch.
  banks: [{ name: 'Danske Bank', bic: 'DABADKKK', code: '3' }, { name: 'Nordea', bic: 'NDEADKKK', code: '2' }, { name: 'Jyske Bank', bic: 'JYBADKKK', code: '7' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(3) + rng.digits(10),
});

const fo = basicCountry({
  code: 'FO', name: 'Faroe Islands', currency: 'DKK', group: NON_EURO, nationality: 'Faroese',
  given: pool('Jóan, Heðin, Rógvi, Bárður, Jens, Óli, Høgni, Símun, Sjúrður, Pól', 'Guðrun, Sigrid, Marjun, Rannvá, Turið, Elin, Bjørg, Anna, Sólja, Hjørdis'),
  family: list('Joensen, Hansen, Jacobsen, Olsen, Poulsen, Petersen, Johannesen, Danielsen, Djurhuus, Thomsen'),
  cities: [{ name: 'Tórshavn', postcode: 'FO-100' }, { name: 'Klaksvík', postcode: 'FO-700' }, { name: 'Runavík', postcode: 'FO-620' }],
  streets: ['Niels Finsens gøta', 'Áarvegur', 'Tinghúsvegur', 'Dalavegur'],
  phone: '+298 ######',
  banks: [{ name: 'BankNordik', bic: 'FIFBFOTX', code: '6460' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(10),
});

const gi = basicCountry({
  code: 'GI', name: 'Gibraltar', currency: 'GIP', group: NON_EURO, nationality: 'Gibraltarian', style: 'en',
  given: ENGLISH, family: NAMES.GB.family,
  cities: [{ name: 'Gibraltar', postcode: 'GX11 1AA' }],
  streets: ['Main Street', 'Irish Town', 'Line Wall Road', 'Queensway', 'Engineer Lane'],
  phone: '+350 5#######',
  banks: [{ name: 'NatWest International', bic: 'NWBKGIGI' }],
  bban: ({ rng, bank }) => code(bank) + rng.digits(15),
});

const gl = basicCountry({
  code: 'GL', name: 'Greenland', currency: 'DKK', group: NON_EURO, nationality: 'Greenlandic',
  given: pool('Aputsiaq, Nuka, Inuk, Malik, Hans, Niels, Kuno, Minik, Ole, Peter', 'Naja, Pipaluk, Ivalo, Nivi, Aviaja, Sara, Arnaq, Paninnguaq, Ane, Karen'),
  family: list('Kleist, Petersen, Olsen, Lyberth, Berthelsen, Kristiansen, Heilmann, Motzfeldt, Lynge, Rosing'),
  cities: [{ name: 'Nuuk', postcode: '3900' }, { name: 'Sisimiut', postcode: '3911' }, { name: 'Ilulissat', postcode: '3952' }],
  streets: ['Aqqusinersuaq', 'Imaneq', 'Tuapannguit', 'Hans Egedesvej'],
  phone: '+299 ## ## ##',
  banks: [{ name: 'GrønlandsBANKEN', bic: 'GRENGLGX', code: '6471' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(10),
});

const hu = basicCountry({
  code: 'HU', name: 'Hungary', currency: 'HUF', group: NON_EURO, nationality: 'Hungarian', familyFirst: true,
  given: pool('László, István, József, Zoltán, Gábor, Péter, Attila, Bence, Máté, Dávid, Tamás, Ádám', 'Mária, Erzsébet, Katalin, Ildikó, Eszter, Anna, Zsófia, Réka, Viktória, Krisztina, Dóra, Hanna'),
  family: list('Nagy, Kovács, Tóth, Szabó, Horváth, Varga, Kiss, Molnár, Németh, Farkas, Balogh, Papp'),
  cities: [{ name: 'Budapest', postcode: '1###' }, { name: 'Debrecen', postcode: '40##' }, { name: 'Szeged', postcode: '67##' }, { name: 'Pécs', postcode: '76##' }],
  streets: ['Andrássy út', 'Váci utca', 'Rákóczi út', 'Kossuth Lajos utca', 'Petőfi Sándor utca'],
  phone: '+36 30 ### ####',
  banks: [{ name: 'OTP Bank', bic: 'OTPVHUHB', code: '117' }, { name: 'K&H Bank', bic: 'OKHBHUHB', code: '104' }, { name: 'Erste Bank Hungary', bic: 'GIBAHUHB', code: '116' }, { name: 'Raiffeisen Bank', bic: 'UBRTHUHB', code: '120' }],
  // The 16-digit account form, padded to 24 digits with zeros as in the IBAN.
  bban: ({ rng, bank }) => {
    const bankBranch = bank.code! + rng.digits(4);
    const account = rng.digits(7);
    return bankBranch + huCheck(bankBranch) + account + huCheck(account) + '00000000';
  },
});

const is = basicCountry({
  code: 'IS', name: 'Iceland', currency: 'ISK', group: NON_EURO, nationality: 'Icelandic',
  given: pool('Jón, Sigurður, Guðmundur, Gunnar, Ólafur, Einar, Kristján, Magnús, Stefán, Arnar, Bjarni, Helgi', 'Guðrún, Anna, Kristín, Sigríður, Margrét, Helga, Sigrún, Ingibjörg, Katrín, Elín, Hildur, Sara'),
  // Patronymics: "-son" for men, "-dóttir" for women.
  family: list('Jónsson/Jónsdóttir, Sigurðsson/Sigurðardóttir, Guðmundsson/Guðmundsdóttir, Gunnarsson/Gunnarsdóttir, Ólafsson/Ólafsdóttir, Einarsson/Einarsdóttir, Kristjánsson/Kristjánsdóttir, Magnússon/Magnúsdóttir, Stefánsson/Stefánsdóttir, Jóhannsson/Jóhannsdóttir'),
  cities: [{ name: 'Reykjavík', postcode: '1##' }, { name: 'Kópavogur', postcode: '200' }, { name: 'Hafnarfjörður', postcode: '220' }, { name: 'Akureyri', postcode: '600' }],
  streets: ['Laugavegur', 'Skólavörðustígur', 'Hverfisgata', 'Bankastræti', 'Suðurgata'],
  phone: '+354 8## ####',
  banks: [{ name: 'Landsbankinn', bic: 'NBIIISRE', code: '01' }, { name: 'Arion banki', bic: 'ESSBISRE', code: '03' }, { name: 'Íslandsbanki', bic: 'GLITISRE', code: '05' }],
  // Bank and branch, ledger 26 (current account), account number, then the holder's kennitala.
  bban: ({ rng, bank, dob }) => bank.code! + rng.digits(2) + '26' + rng.digits(6) + kennitala(rng, dob),
});

const li = basicCountry({
  code: 'LI', name: 'Liechtenstein', currency: 'CHF', group: NON_EURO, nationality: 'Liechtensteiner',
  given: { male: NAMES.CH.male, female: NAMES.CH.female }, family: NAMES.CH.family,
  cities: [{ name: 'Vaduz', postcode: '9490' }, { name: 'Schaan', postcode: '9494' }, { name: 'Triesen', postcode: '9495' }, { name: 'Balzers', postcode: '9496' }],
  streets: ['Städtle', 'Landstrasse', 'Austrasse', 'Herrengasse', 'Feldkircher Strasse'],
  phone: '+423 7## ## ##',
  banks: [{ name: 'Liechtensteinische Landesbank', bic: 'LILALI2X', code: '08810' }, { name: 'LGT Bank', bic: 'BLFLLI2X', code: '08800' }, { name: 'VP Bank', bic: 'VPBVLI2X', code: '08805' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(12),
});

const md = basicCountry({
  code: 'MD', name: 'Moldova', currency: 'MDL', group: NON_EURO, nationality: 'Moldovan',
  given: pool('Ion, Vasile, Andrei, Mihai, Alexandru, Sergiu, Dumitru, Nicolae, Victor, Igor, Eugen, Valeriu', 'Maria, Ana, Elena, Natalia, Tatiana, Cristina, Olga, Victoria, Irina, Ludmila, Doina, Mariana'),
  family: list('Rusu, Ceban, Ciobanu, Țurcan, Cebotari, Lungu, Popa, Munteanu, Cojocaru, Rotari, Sârbu, Bivol'),
  cities: [{ name: 'Chișinău', postcode: 'MD-20##' }, { name: 'Bălți', postcode: 'MD-31##' }, { name: 'Cahul', postcode: 'MD-39##' }],
  streets: ['bd. Ștefan cel Mare și Sfânt', 'str. Mihai Eminescu', 'str. Alexandru cel Bun', 'str. Columna', 'bd. Dacia'],
  phone: '+373 6# ### ###',
  banks: [{ name: 'Moldova Agroindbank', bic: 'AGRNMD2X', code: 'AG' }, { name: 'Moldindconbank', bic: 'MOLDMD2X', code: 'ML' }, { name: 'Victoriabank', bic: 'VICBMD2X', code: 'VI' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(18),
});

const mk = basicCountry({
  code: 'MK', name: 'North Macedonia', currency: 'MKD', group: NON_EURO, nationality: 'Macedonian',
  given: pool('Aleksandar, Nikola, Stefan, Dimitar, Goran, Igor, Marko, Darko, Filip, Bojan, Kiril, Zoran', 'Elena, Marija, Ana, Biljana, Ivana, Katerina, Sanja, Jovana, Simona, Tamara, Vesna, Mila'),
  family: list('Stojanovski/Stojanovska, Nikolovski/Nikolovska, Trajkovski/Trajkovska, Georgievski/Georgievska, Petrovski/Petrovska, Jovanovski/Jovanovska, Ristovski/Ristovska, Dimitrovski/Dimitrovska, Angelovski/Angelovska, Kostovski/Kostovska'),
  cities: [{ name: 'Skopje', postcode: '1000' }, { name: 'Bitola', postcode: '7000' }, { name: 'Kumanovo', postcode: '1300' }, { name: 'Ohrid', postcode: '6000' }],
  streets: ['bul. Partizanski Odredi', 'ul. Makedonija', 'bul. Ilinden', 'ul. Dame Gruev', 'bul. Kuzman Josifovski Pitu'],
  phone: '+389 7# ### ###',
  banks: [{ name: 'Komercijalna banka', bic: 'KOBSMK2X', code: '300' }, { name: 'Stopanska banka', bic: 'STOBMK2X', code: '200' }, { name: 'NLB Banka', bic: 'TUTNMK22', code: '210' }],
  bban: ({ rng, bank }) => {
    const body = bank.code! + rng.digits(10);
    return body + mod9710Check(body);
  },
});

const ro = basicCountry({
  code: 'RO', name: 'Romania', currency: 'RON', group: NON_EURO, nationality: 'Romanian',
  given: pool('Andrei, Alexandru, Ion, Mihai, Gheorghe, Ștefan, Florin, Adrian, Cristian, Vlad, Bogdan, Radu', 'Maria, Elena, Ioana, Andreea, Ana, Cristina, Mihaela, Alexandra, Gabriela, Daniela, Raluca, Roxana'),
  family: list('Popescu, Ionescu, Popa, Pop, Radu, Dumitru, Stoica, Stan, Gheorghe, Matei, Constantin, Munteanu'),
  cities: [{ name: 'București', postcode: '0#####' }, { name: 'Cluj-Napoca', postcode: '400###' }, { name: 'Timișoara', postcode: '300###' }, { name: 'Iași', postcode: '700###' }],
  streets: ['Calea Victoriei', 'Bulevardul Unirii', 'Strada Lipscani', 'Bulevardul Eroilor', 'Strada Memorandumului'],
  phone: '+40 7## ### ###',
  banks: [{ name: 'Banca Transilvania', bic: 'BTRLRO22' }, { name: 'BCR', bic: 'RNCBROBU' }, { name: 'BRD', bic: 'BRDEROBU' }, { name: 'ING Bank', bic: 'INGBROBU' }],
  bban: ({ rng, bank }) => code(bank) + rng.digits(16),
});

const rs = basicCountry({
  code: 'RS', name: 'Serbia', currency: 'RSD', group: NON_EURO, nationality: 'Serbian',
  given: SOUTH_SLAVIC,
  family: list('Jovanović, Petrović, Nikolić, Marković, Đorđević, Stojanović, Ilić, Stanković, Pavlović, Milošević, Popović, Živković'),
  cities: [{ name: 'Beograd', postcode: '11000' }, { name: 'Novi Sad', postcode: '21000' }, { name: 'Niš', postcode: '18000' }, { name: 'Kragujevac', postcode: '34000' }],
  streets: ['Knez Mihailova', 'Bulevar kralja Aleksandra', 'Nemanjina', 'Takovska', 'Bulevar oslobođenja'],
  phone: '+381 6# ### ####',
  banks: [{ name: 'Banca Intesa', bic: 'DBDBRSBG', code: '160' }, { name: 'UniCredit Bank Srbija', bic: 'BACXRSBG', code: '170' }, { name: 'Raiffeisen banka', bic: 'RZBSRSBG', code: '265' }, { name: 'Komercijalna banka', bic: 'KOBBRSBG', code: '205' }],
  bban: ({ rng, bank }) => {
    const body = bank.code! + rng.digits(13);
    return body + mod9710Check(body);
  },
});

// ---------------------------------------------------------------------------- Caucasus & Central Asia

const az = basicCountry({
  code: 'AZ', name: 'Azerbaijan', currency: 'AZN', group: CAUCASUS, nationality: 'Azerbaijani',
  given: pool('Elvin, Rashad, Kamran, Orkhan, Tural, Farid, Anar, Elchin, Nijat, Ramil, Vusal, Murad', 'Aysel, Leyla, Gunel, Nigar, Sevinj, Aynur, Narmin, Lala, Kamala, Gulnar, Sabina, Fidan'),
  family: list('Aliyev/Aliyeva, Mammadov/Mammadova, Hasanov/Hasanova, Huseynov/Huseynova, Guliyev/Guliyeva, Ismayilov/Ismayilova, Abbasov/Abbasova, Rzayev/Rzayeva, Babayev/Babayeva, Jafarov/Jafarova'),
  cities: [{ name: 'Baku', postcode: 'AZ10##' }, { name: 'Ganja', postcode: 'AZ20##' }, { name: 'Sumqayit', postcode: 'AZ50##' }],
  streets: ['Nizami küçəsi', 'Neftçilər prospekti', 'Füzuli küçəsi', 'Azadlıq prospekti', 'Rəşid Behbudov küçəsi'],
  phone: '+994 50 ### ## ##',
  banks: [{ name: 'Kapital Bank', bic: 'AIIBAZ2X' }, { name: 'PASHA Bank', bic: 'PAHAAZ22' }, { name: 'International Bank of Azerbaijan', bic: 'IBAZAZ2X' }],
  bban: ({ rng, bank }) => code(bank) + rng.digits(20),
});

const ge = basicCountry({
  code: 'GE', name: 'Georgia', currency: 'GEL', group: CAUCASUS, nationality: 'Georgian',
  given: pool('Giorgi, Davit, Levan, Irakli, Nika, Luka, Zurab, Lasha, Tornike, Sandro, Otar, Beka', 'Nino, Tamar, Mariam, Ana, Eka, Natia, Salome, Ketevan, Maia, Tea, Nana, Lika'),
  family: list('Beridze, Kapanadze, Gelashvili, Maisuradze, Giorgadze, Lomidze, Tsiklauri, Bolkvadze, Kvaratskhelia, Nozadze, Abashidze, Javakhishvili'),
  cities: [{ name: 'Tbilisi', postcode: '01##' }, { name: 'Batumi', postcode: '6000' }, { name: 'Kutaisi', postcode: '4600' }],
  streets: ['Rustaveli Avenue', 'Chavchavadze Avenue', 'Aghmashenebeli Avenue', 'Pekini Avenue', 'Kostava Street'],
  phone: '+995 5## ## ## ##',
  banks: [{ name: 'TBC Bank', bic: 'TBCBGE22', code: 'TB' }, { name: 'Bank of Georgia', bic: 'BAGAGE22', code: 'BG' }, { name: 'Liberty Bank', bic: 'LBRTGE22', code: 'LB' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(16),
});

const kz = basicCountry({
  code: 'KZ', name: 'Kazakhstan', currency: 'KZT', group: CAUCASUS, nationality: 'Kazakh',
  given: pool('Nurlan, Yerlan, Askar, Daniyar, Arman, Bauyrzhan, Aidos, Timur, Yerzhan, Ruslan, Alikhan, Dias', 'Aigerim, Dana, Gulnara, Aizhan, Saule, Madina, Zhanar, Dinara, Aruzhan, Assel, Kamila, Zarina'),
  family: list('Akhmetov/Akhmetova, Nurlanov/Nurlanova, Zhakupov/Zhakupova, Abenov/Abenova, Iskakov/Iskakova, Omarov/Omarova, Suleimenov/Suleimenova, Kassymov/Kassymova, Tulegenov/Tulegenova, Seitkali'),
  cities: [{ name: 'Almaty', postcode: '0500##' }, { name: 'Astana', postcode: '0100##' }, { name: 'Shymkent', postcode: '1600##' }],
  streets: ['Abay Avenue', 'Dostyk Avenue', 'Tole Bi Street', 'Kabanbay Batyr Avenue', 'Satpayev Street'],
  phone: '+7 70# ### ## ##',
  banks: [{ name: 'Halyk Bank', bic: 'HSBKKZKX', code: '601A' }, { name: 'Kaspi Bank', bic: 'CASPKZKA', code: '722S' }, { name: 'ForteBank', bic: 'IRTYKZKA', code: '996S' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(12),
});

// ---------------------------------------------------------------------------- Middle East & Africa

const arab = (family: string) => ({ given: ARAB, family: list(family) });

const bh = basicCountry({
  code: 'BH', name: 'Bahrain', currency: 'BHD', group: MEA, nationality: 'Bahraini', style: 'en',
  ...arab('Al-Mahmood, Al-Sayed, Al-Ansari, Al-Haddad, Al-Mannai, Al-Doseri, Al-Shirawi, Janahi, Al-Khaja, Fakhro'),
  cities: [{ name: 'Manama' }, { name: 'Muharraq' }, { name: 'Riffa' }, { name: 'Isa Town' }],
  streets: ['Road 1701, Block 317', 'Road 2408, Block 324', 'Government Avenue', 'Road 3803, Block 338'],
  phone: '+973 3### ####',
  banks: [{ name: 'National Bank of Bahrain', bic: 'NBOBBHBM' }, { name: 'Bank of Bahrain and Kuwait', bic: 'BBKUBHBM' }, { name: 'Ahli United Bank', bic: 'AUBBBHBM' }],
  bban: ({ rng, bank }) => code(bank) + rng.digits(14),
});

const eg = basicCountry({
  code: 'EG', name: 'Egypt', currency: 'EGP', group: MEA, nationality: 'Egyptian',
  ...arab('Hassan, Mahmoud, Ibrahim, Abdel Rahman, El-Sayed, Mostafa, Fawzy, Saeed, Ramadan, Gamal, Abdel Aziz, Soliman'),
  cities: [{ name: 'Cairo', postcode: '11###' }, { name: 'Alexandria', postcode: '21###' }, { name: 'Giza', postcode: '12###' }, { name: 'Mansoura', postcode: '35###' }],
  streets: ['Tahrir Street', 'Abbas El Akkad Street', 'Gameat El Dowal El Arabeya Street', 'El Horreya Road', 'Talaat Harb Street'],
  phone: '+20 10 #### ####',
  banks: [{ name: 'National Bank of Egypt', bic: 'NBEGEGCX', code: '0003' }, { name: 'Banque Misr', bic: 'BMISEGCX', code: '0002' }, { name: 'Commercial International Bank', bic: 'CIBEEGCX', code: '0010' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(4) + rng.digits(17),
});

const iq = basicCountry({
  code: 'IQ', name: 'Iraq', currency: 'IQD', group: MEA, nationality: 'Iraqi',
  ...arab('Al-Jubouri, Al-Dulaimi, Al-Obaidi, Al-Tamimi, Al-Saadi, Al-Rubaie, Kadhim, Jassim, Al-Khafaji, Al-Hashimi'),
  cities: [{ name: 'Baghdad', postcode: '10###' }, { name: 'Basra', postcode: '61###' }, { name: 'Erbil', postcode: '44###' }, { name: 'Mosul', postcode: '41###' }],
  streets: ['Al-Rasheed Street', 'Al-Mutanabbi Street', 'Abu Nuwas Street', 'Palestine Street', 'Al-Karrada Street'],
  phone: '+964 77# ### ####',
  banks: [{ name: 'National Bank of Iraq', bic: 'NBIQIQBA' }, { name: 'Rafidain Bank', bic: 'RAFBIQBA' }, { name: 'Trade Bank of Iraq', bic: 'TRIQIQBA' }],
  bban: ({ rng, bank }) => code(bank) + rng.digits(3) + rng.digits(12),
});

const jo = basicCountry({
  code: 'JO', name: 'Jordan', currency: 'JOD', group: MEA, nationality: 'Jordanian',
  ...arab('Haddad, Khoury, Nasser, Saleh, Hamdan, Awad, Khalil, Mansour, Al-Masri, Al-Zoubi, Obeidat, Al-Momani'),
  cities: [{ name: 'Amman', postcode: '11###' }, { name: 'Irbid', postcode: '21###' }, { name: 'Zarqa', postcode: '13###' }, { name: 'Aqaba', postcode: '77###' }],
  streets: ['Rainbow Street', 'Mecca Street', 'Zahran Street', 'Wasfi Al-Tal Street', 'Queen Rania Street'],
  phone: '+962 7# ### ####',
  banks: [{ name: 'Arab Bank', bic: 'ARABJOAX' }, { name: 'Housing Bank', bic: 'HBHOJOAX' }, { name: 'Bank of Jordan', bic: 'BJORJOAX' }],
  bban: ({ rng, bank }) => code(bank) + rng.digits(4) + rng.digits(18),
});

const kw = basicCountry({
  code: 'KW', name: 'Kuwait', currency: 'KWD', group: MEA, nationality: 'Kuwaiti', style: 'en',
  ...arab('Al-Mutairi, Al-Ajmi, Al-Enezi, Al-Rashidi, Al-Azmi, Al-Shammari, Al-Kandari, Al-Hajri, Al-Otaibi, Al-Fadhli'),
  cities: [{ name: 'Kuwait City', postcode: '13###' }, { name: 'Hawalli', postcode: '32###' }, { name: 'Salmiya', postcode: '22###' }, { name: 'Jahra', postcode: '01###' }],
  streets: ['Gulf Road', 'Fahad Al-Salem Street', 'Salem Al-Mubarak Street', 'Tunis Street', 'Ahmad Al-Jaber Street'],
  phone: '+965 6### ####',
  banks: [{ name: 'National Bank of Kuwait', bic: 'NBOKKWKW' }, { name: 'Kuwait Finance House', bic: 'KFHOKWKW' }, { name: 'Gulf Bank', bic: 'GULBKWKW' }],
  bban: ({ rng, bank }) => code(bank) + rng.digits(22),
});

const lb = basicCountry({
  code: 'LB', name: 'Lebanon', currency: 'LBP', group: MEA, nationality: 'Lebanese',
  ...arab('Haddad, Khoury, Saade, Nassar, Gemayel, Haidar, Khalil, Aoun, Fakhoury, Karam, Abboud, Daher'),
  cities: [{ name: 'Beirut', postcode: '11## ####' }, { name: 'Tripoli', postcode: '13## ####' }, { name: 'Sidon', postcode: '16## ####' }, { name: 'Jounieh', postcode: '12## ####' }],
  streets: ['Hamra Street', 'Bliss Street', 'Armenia Street', 'Charles Malek Avenue', 'Verdun Street'],
  phone: '+961 3 ### ###',
  banks: [{ name: 'Bank Audi', bic: 'AUDBLBBX', code: '0056' }, { name: 'BLOM Bank', bic: 'BLOMLBBX', code: '0014' }, { name: 'Byblos Bank', bic: 'BYBALBBX', code: '0039' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(20),
});

const ly = basicCountry({
  code: 'LY', name: 'Libya', currency: 'LYD', group: MEA, nationality: 'Libyan',
  ...arab('Al-Warfalli, Al-Obeidi, Al-Misrati, Al-Zawi, Ben Omran, Al-Tarhouni, Al-Senussi, Al-Magarief, Abushagur, Al-Fitouri'),
  cities: [{ name: 'Tripoli' }, { name: 'Benghazi' }, { name: 'Misrata' }],
  streets: ['Omar Al-Mukhtar Street', 'Mizran Street', 'Gamal Abdel Nasser Street', 'Al-Jamahiriya Street'],
  phone: '+218 91 ### ####',
  banks: [{ name: 'Jumhouria Bank', bic: 'JMHRLYLT', code: '002' }, { name: 'Sahara Bank', bic: 'SHABLYLT', code: '004' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(3) + rng.digits(15),
});

const mr = basicCountry({
  code: 'MR', name: 'Mauritania', currency: 'MRU', group: MEA, nationality: 'Mauritanian',
  given: ARAB,
  family: list('Ould Ahmed, Ould Mohamed, Ould Sidi, Ould Abdallah, Ould Cheikh, Ould Brahim, Ould Salem, Ould Moctar, Ould Ely, Ould Bah'),
  cities: [{ name: 'Nouakchott' }, { name: 'Nouadhibou' }, { name: 'Kiffa' }],
  streets: ['Avenue Gamal Abdel Nasser', 'Avenue du Général de Gaulle', 'Avenue Charles de Gaulle', 'Rue Mamadou Konaté'],
  phone: '+222 4# ## ## ##',
  banks: [{ name: 'BMCI', bic: 'BMCIMRMR', code: '00020' }, { name: 'Banque Nationale de Mauritanie', bic: 'BNMAMRMR', code: '00001' }],
  bban: ({ rng, bank }) => {
    const branch = rng.digits(5);
    const account = rng.digits(11);
    return bank.code! + branch + account + ribKey(bank.code!, branch, account);
  },
});

const mu = basicCountry({
  code: 'MU', name: 'Mauritius', currency: 'MUR', group: MEA, nationality: 'Mauritian', style: 'en',
  given: pool('Rajesh, Kevin, Vikash, Yannick, Jean, Ashwin, Nitish, Christopher, Arvind, Didier', 'Priya, Anjali, Marie, Sabrina, Nathalie, Kavita, Deepa, Stephanie, Vanessa, Pooja'),
  family: list('Ramdin, Boodhoo, Lam, Bissessur, Ramdass, Rose, Chan, Gopaul, Jhurry, Pillay, Ah-Kong, Seebaluck'),
  cities: [{ name: 'Port Louis', postcode: '11###' }, { name: 'Curepipe', postcode: '74###' }, { name: 'Quatre Bornes', postcode: '72###' }, { name: 'Vacoas', postcode: '73###' }],
  streets: ['Royal Road', 'Sir William Newton Street', 'Desforges Street', 'St Jean Road', 'Pope Hennessy Street'],
  phone: '+230 5### ####',
  banks: [{ name: 'The Mauritius Commercial Bank', bic: 'MCBLMUMU' }, { name: 'SBM Bank', bic: 'STCBMUMU' }],
  bban: ({ rng, bank }) => code(bank) + rng.digits(2) + rng.digits(2) + rng.digits(12) + '000' + 'MUR',
});

const om = basicCountry({
  code: 'OM', name: 'Oman', currency: 'OMR', group: MEA, nationality: 'Omani', style: 'en',
  ...arab('Al-Balushi, Al-Harthy, Al-Hinai, Al-Rawahi, Al-Lawati, Al-Kindi, Al-Maskari, Al-Shukaili, Al-Siyabi, Al-Hashmi'),
  cities: [{ name: 'Muscat', postcode: '1##' }, { name: 'Salalah', postcode: '211' }, { name: 'Sohar', postcode: '311' }, { name: 'Nizwa', postcode: '611' }],
  streets: ['Sultan Qaboos Street', 'Way 2501', 'Al Kharjiyah Street', 'Way 3013', '18th November Street'],
  phone: '+968 9### ####',
  banks: [{ name: 'Bank Muscat', bic: 'BMUSOMRX', code: '027' }, { name: 'National Bank of Oman', bic: 'NBOMOMRX', code: '018' }, { name: 'Bank Dhofar', bic: 'BDOFOMRU', code: '028' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(16),
});

const ps = basicCountry({
  code: 'PS', name: 'Palestine', currency: 'ILS', group: MEA, nationality: 'Palestinian',
  ...arab('Abu Ali, Barghouti, Nusseibeh, Khalidi, Darwish, Hamdan, Shaheen, Qasem, Odeh, Masri, Jaber, Saleh'),
  cities: [{ name: 'Ramallah' }, { name: 'Nablus' }, { name: 'Hebron' }, { name: 'Bethlehem' }],
  streets: ['Rukab Street', 'Al-Irsal Street', 'Main Street', 'Manger Street', 'Faisal Street'],
  phone: '+970 59# ### ###',
  banks: [{ name: 'Bank of Palestine', bic: 'PALSPS22' }],
  bban: ({ rng, bank }) => code(bank) + rng.digits(21),
});

const qa = basicCountry({
  code: 'QA', name: 'Qatar', currency: 'QAR', group: MEA, nationality: 'Qatari', style: 'en',
  ...arab('Al-Kuwari, Al-Marri, Al-Naimi, Al-Kaabi, Al-Mohannadi, Al-Sulaiti, Al-Emadi, Al-Hajri, Al-Khulaifi, Al-Muftah'),
  cities: [{ name: 'Doha' }, { name: 'Al Rayyan' }, { name: 'Al Wakrah' }, { name: 'Al Khor' }],
  streets: ['Al Corniche Street', 'C Ring Road', 'Salwa Road', 'Al Sadd Street', 'Al Waab Street'],
  phone: '+974 5### ####',
  banks: [{ name: 'Qatar National Bank', bic: 'QNBAQAQA' }, { name: 'Commercial Bank of Qatar', bic: 'CBQAQAQA' }, { name: 'Qatar Islamic Bank', bic: 'QISBQAQA' }, { name: 'Doha Bank', bic: 'DOHBQAQA' }],
  bban: ({ rng, bank }) => code(bank) + rng.digits(21),
});

const sc = basicCountry({
  code: 'SC', name: 'Seychelles', currency: 'SCR', group: MEA, nationality: 'Seychellois', style: 'en',
  given: pool('Jean, Marc, Patrick, Daniel, Bernard, Ronny, Joel, Kevin, Michel, Brian', 'Marie, Sylvette, Jeanine, Natasha, Linda, Sharon, Michelle, Vanessa, Cindy, Anne'),
  family: list('Hoareau, Payet, Laporte, Morel, Pillay, Dubel, Ernesta, Labiche, Michel, Savy, Fanchette, Barbe'),
  cities: [{ name: 'Victoria' }, { name: 'Anse Boileau' }, { name: 'Beau Vallon' }],
  streets: ['Independence Avenue', 'Francis Rachel Street', 'Albert Street', 'Market Street', '5th June Avenue'],
  phone: '+248 2 ### ###',
  banks: [{ name: 'Seychelles Commercial Bank', bic: 'SSCBSCSC' }, { name: 'MCB Seychelles', bic: 'MCBLSCSC' }, { name: 'Nouvobanq', bic: 'NOVHSCSC' }],
  bban: ({ rng, bank }) => code(bank) + rng.digits(2) + rng.digits(2) + rng.digits(16) + 'SCR',
});

const sd = basicCountry({
  code: 'SD', name: 'Sudan', currency: 'SDG', group: MEA, nationality: 'Sudanese',
  ...arab('Osman, Abdelrahman, Babiker, Elhassan, Mohamed Ahmed, Elamin, Abdalla, Musa, Yousif, Hamid'),
  cities: [{ name: 'Khartoum', postcode: '111##' }, { name: 'Omdurman', postcode: '141##' }, { name: 'Port Sudan', postcode: '311##' }],
  streets: ['Nile Street', 'Al Qasr Avenue', 'Africa Road', 'Al Mek Nimir Street', 'Al Gamhoria Street'],
  phone: '+249 91 ### ####',
  banks: [{ name: 'Bank of Khartoum', bic: 'BKHASDKH', code: '29' }, { name: 'Faisal Islamic Bank', bic: 'FIBSSDKH', code: '21' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(12),
});

const so = basicCountry({
  code: 'SO', name: 'Somalia', currency: 'SOS', group: MEA, nationality: 'Somali',
  given: pool('Abdirahman, Mohamed, Abdi, Ahmed, Hassan, Abdullahi, Omar, Yusuf, Ali, Ismail', 'Hodan, Faadumo, Sahra, Hibo, Amina, Ifrah, Ayaan, Khadra, Muna, Nimco'),
  family: list('Mohamed, Abdi, Hassan, Warsame, Farah, Yusuf, Ali, Osman, Jama, Ahmed, Nur, Elmi'),
  cities: [{ name: 'Mogadishu' }, { name: 'Hargeisa' }, { name: 'Kismayo' }],
  streets: ['Maka Al Mukarama Road', 'Wadnaha Road', 'Afgooye Road', 'Industrial Road'],
  phone: '+252 61 ### ####',
  banks: [{ name: 'Premier Bank', bic: 'PBSMSOSM', code: '1100' }, { name: 'Salaam Somali Bank', bic: 'SSBMSOSM', code: '1300' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(3) + rng.digits(12),
});

const st = basicCountry({
  code: 'ST', name: 'São Tomé and Príncipe', currency: 'STN', group: MEA, nationality: 'Santomean',
  given: PORTUGUESE, family: NAMES.PT.family,
  cities: [{ name: 'São Tomé' }, { name: 'Trindade' }, { name: 'Santo António' }],
  streets: ['Avenida Marginal 12 de Julho', 'Rua de Moçambique', 'Avenida Kwame Nkrumah', 'Rua 3 de Fevereiro'],
  phone: '+239 99# ####',
  banks: [{ name: 'Banco Internacional de São Tomé e Príncipe', bic: 'BISTSTST', code: '0001' }],
  bban: ({ rng, bank }) => {
    const body = bank.code! + rng.digits(4) + rng.digits(11);
    return body + mod9710Check(body);
  },
});

const tn = basicCountry({
  code: 'TN', name: 'Tunisia', currency: 'TND', group: MEA, nationality: 'Tunisian',
  ...arab('Trabelsi, Ben Salah, Gharbi, Jaziri, Mejri, Hammami, Chaabane, Ben Youssef, Bouaziz, Ayari, Jebali, Mansouri'),
  cities: [{ name: 'Tunis', postcode: '10##' }, { name: 'Sfax', postcode: '30##' }, { name: 'Sousse', postcode: '40##' }, { name: 'Bizerte', postcode: '70##' }],
  streets: ['Avenue Habib Bourguiba', 'Avenue de la Liberté', 'Rue de Marseille', 'Avenue Mohamed V', 'Rue de Rome'],
  phone: '+216 2# ### ###',
  banks: [{ name: 'BIAT', bic: 'BIATTNTT', code: '08' }, { name: 'Société Tunisienne de Banque', bic: 'STBKTNTT', code: '10' }, { name: 'Banque Nationale Agricole', bic: 'BNTETNTT', code: '03' }, { name: 'Attijari Bank', bic: 'BSTUTNTT', code: '04' }],
  // RIB key: 97 − (bank, branch and account × 100 mod 97).
  bban: ({ rng, bank }) => {
    const body = bank.code! + rng.digits(3) + rng.digits(13);
    return body + pad(97 - mod97(body + '00'), 2);
  },
});

const ye = basicCountry({
  code: 'YE', name: 'Yemen', currency: 'YER', group: MEA, nationality: 'Yemeni',
  ...arab('Al-Hamdani, Saleh, Al-Haddad, Al-Amri, Ba Wazir, Al-Kathiri, Al-Absi, Al-Eryani, Al-Sakkaf, Al-Ahdal'),
  cities: [{ name: "Sana'a" }, { name: 'Aden' }, { name: 'Taiz' }, { name: 'Mukalla' }],
  streets: ['Al-Zubairi Street', 'Hadda Street', 'Al-Sitteen Street', 'Queen Arwa Road', 'Gamal Abdul Nasser Street'],
  phone: '+967 77# ### ###',
  banks: [{ name: 'Yemen Kuwait Bank', bic: 'YKBAYESA' }, { name: 'Tadhamon Bank', bic: 'TIBYYESA' }, { name: 'International Bank of Yemen', bic: 'IBYEYESA' }],
  bban: ({ rng, bank }) => code(bank) + rng.digits(4) + rng.digits(18),
});

// ---------------------------------------------------------------------------- Americas

const latam = (family: string) => ({ given: LATAM, family: list(family), doubleSurname: true });

const cr = basicCountry({
  code: 'CR', name: 'Costa Rica', currency: 'CRC', group: AMERICAS, nationality: 'Costa Rican',
  ...latam('Rodríguez, Jiménez, Mora, Vargas, Rojas, Solís, Castro, Herrera, Araya, Chaves, Quesada, Calderón'),
  cities: [{ name: 'San José', postcode: '10###' }, { name: 'Alajuela', postcode: '20###' }, { name: 'Heredia', postcode: '40###' }, { name: 'Cartago', postcode: '30###' }],
  streets: ['Avenida Central', 'Avenida Segunda', 'Calle 5', 'Paseo Colón', 'Avenida 10'],
  phone: '+506 8### ####',
  banks: [{ name: 'Banco Nacional de Costa Rica', bic: 'BNCRCRSJ', code: '151' }, { name: 'Banco de Costa Rica', bic: 'BCRICRSJ', code: '152' }, { name: 'BAC Credomatic', bic: 'BSNJCRSJ', code: '102' }],
  bban: ({ rng, bank }) => '0' + bank.code! + rng.digits(14),
});

const dO = basicCountry({
  code: 'DO', name: 'Dominican Republic', currency: 'DOP', group: AMERICAS, nationality: 'Dominican',
  ...latam('Rodríguez, Pérez, Martínez, García, Sánchez, Jiménez, Peña, Reyes, Díaz, Santana, Rosario, Ramírez'),
  cities: [{ name: 'Santo Domingo', postcode: '10###' }, { name: 'Santiago de los Caballeros', postcode: '51###' }, { name: 'La Romana', postcode: '22###' }],
  streets: ['Avenida Winston Churchill', 'Avenida 27 de Febrero', 'Calle El Conde', 'Avenida Abraham Lincoln', 'Avenida John F. Kennedy'],
  phone: '+1 809 ### ####',
  banks: [{ name: 'Banco Popular Dominicano', bic: 'BPDODOSX' }, { name: 'Banreservas', bic: 'BRRDDOSD' }, { name: 'Banco BHD', bic: 'BCBHDOSD' }],
  bban: ({ rng, bank }) => code(bank) + rng.digits(20),
});

const gt = basicCountry({
  code: 'GT', name: 'Guatemala', currency: 'GTQ', group: AMERICAS, nationality: 'Guatemalan',
  ...latam('López, García, Pérez, Hernández, Morales, Ramírez, Castillo, Juárez, Méndez, Ortiz, Gómez, Ruiz'),
  cities: [{ name: 'Ciudad de Guatemala', postcode: '010##' }, { name: 'Quetzaltenango', postcode: '090##' }, { name: 'Antigua Guatemala', postcode: '03001' }],
  streets: ['Avenida La Reforma', '6a Avenida', 'Calzada Roosevelt', '7a Avenida', 'Avenida Las Américas'],
  phone: '+502 5### ####',
  banks: [{ name: 'Banco Industrial', bic: 'INDLGTGC' }, { name: 'Banrural', bic: 'BRRLGTGC' }, { name: 'Bantrab', bic: 'TRAJGTGC' }],
  // Bank, currency (01 = quetzales), account type, account number.
  bban: ({ rng, bank }) => code(bank) + '01' + rng.pick(['01', '02']) + rng.digits(16),
});

const lc = basicCountry({
  code: 'LC', name: 'Saint Lucia', currency: 'XCD', group: AMERICAS, nationality: 'Saint Lucian', style: 'en',
  given: ENGLISH,
  family: list('Joseph, St. Rose, Charles, Augustin, Louis, Edward, Alexander, Jn Baptiste, Henry, Felix, Francis, Emmanuel'),
  cities: [{ name: 'Castries' }, { name: 'Gros Islet' }, { name: 'Vieux Fort' }, { name: 'Soufrière' }],
  streets: ['Jeremie Street', 'Bridge Street', 'Micoud Street', 'Chaussee Road', 'Brazil Street'],
  phone: '+1 758 ### ####',
  banks: [{ name: 'Bank of Saint Lucia', bic: 'BOSLLCLC' }],
  bban: ({ rng, bank }) => code(bank) + rng.digits(24),
});

const ni = basicCountry({
  code: 'NI', name: 'Nicaragua', currency: 'NIO', group: AMERICAS, nationality: 'Nicaraguan',
  ...latam('López, Martínez, González, Rodríguez, Hernández, García, Pérez, Mendoza, Gutiérrez, Ruiz, Castillo, Rivas'),
  cities: [{ name: 'Managua', postcode: '1####' }, { name: 'León', postcode: '21###' }, { name: 'Granada', postcode: '43###' }],
  streets: ['Carretera a Masaya', 'Avenida Bolívar', 'Calle La Calzada', 'Carretera Norte', 'Avenida Central'],
  phone: '+505 8### ####',
  banks: [{ name: 'Banpro', bic: 'BAPRNIMA' }, { name: 'BANCENTRO Lafise', bic: 'BCENNIMA' }],
  bban: ({ rng, bank }) => code(bank) + rng.digits(20),
});

const sv = basicCountry({
  code: 'SV', name: 'El Salvador', currency: 'USD', group: AMERICAS, nationality: 'Salvadoran',
  ...latam('Hernández, Martínez, López, Rivera, Flores, Ramírez, Cruz, Pérez, Rodríguez, Reyes, Aguilar, Mejía'),
  cities: [{ name: 'San Salvador', postcode: '1101' }, { name: 'Santa Ana', postcode: '2201' }, { name: 'San Miguel', postcode: '3301' }],
  streets: ['Paseo General Escalón', 'Boulevard de los Héroes', 'Calle Arce', 'Avenida Masferrer', 'Alameda Roosevelt'],
  phone: '+503 7### ####',
  banks: [{ name: 'Banco Agrícola', bic: 'BAGRSVSS' }, { name: 'Banco Cuscatlán', bic: 'CUSCSVSS' }, { name: 'Banco Davivienda', bic: 'DAVISVSS' }],
  bban: ({ rng, bank }) => code(bank) + rng.digits(20),
});

const vg = basicCountry({
  code: 'VG', name: 'British Virgin Islands', currency: 'USD', group: AMERICAS, nationality: 'British Virgin Islander', style: 'en',
  given: ENGLISH,
  family: list('Smith, Penn, Malone, Wheatley, Vanterpool, Frett, Lettsome, Stoutt, Fahie, Christopher, Hodge, George'),
  cities: [{ name: 'Road Town', postcode: 'VG1110' }, { name: 'Spanish Town', postcode: 'VG1150' }, { name: 'East End', postcode: 'VG1120' }],
  streets: ['Main Street', 'Waterfront Drive', 'Wickhams Cay', 'Blackburn Highway', 'Fleming Street'],
  phone: '+1 284 ### ####',
  banks: [{ name: 'VP Bank (BVI)', bic: 'VPBVVGVG', code: 'VPVG' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(16),
});

// ---------------------------------------------------------------------------- Asia-Pacific

const mn = basicCountry({
  code: 'MN', name: 'Mongolia', currency: 'MNT', group: APAC, nationality: 'Mongolian', familyFirst: true,
  given: pool('Bat-Erdene, Ganbaatar, Temuulen, Enkhbold, Bold, Tömör, Munkh-Erdene, Batbayar, Erdenebat, Sukhbat', 'Oyunchimeg, Enkhjargal, Sarangerel, Altantsetseg, Nomin, Anu, Bolormaa, Tsetsegmaa, Khulan, Solongo'),
  // Mongolians write the father's name (patronymic) before the given name.
  family: list('Dorj, Ganbold, Tserendorj, Baatar, Sükhbaatar, Erdene, Purev, Nyamaa, Lkhagva, Davaa'),
  cities: [{ name: 'Ulaanbaatar', postcode: '14###' }, { name: 'Erdenet', postcode: '61###' }, { name: 'Darkhan', postcode: '45###' }],
  streets: ['Peace Avenue', 'Chinggis Avenue', 'Seoul Street', 'Baga Toiruu', 'Olympic Street'],
  phone: '+976 9### ####',
  banks: [{ name: 'Khan Bank', bic: 'AGMOMNUB', code: '0005' }, { name: 'Golomt Bank', bic: 'GLMTMNUB', code: '0015' }, { name: 'Trade and Development Bank', bic: 'TDBMMNUB', code: '0004' }],
  bban: ({ rng, bank }) => bank.code! + rng.digits(12),
});

const tl = basicCountry({
  code: 'TL', name: 'Timor-Leste', currency: 'USD', group: APAC, nationality: 'Timorese',
  given: pool('José, João, Manuel, Francisco, Domingos, Agostinho, Mário, Lourenço, Paulo, Tomás', 'Maria, Ana, Rosa, Joana, Filomena, Natália, Isabel, Teresa, Lúcia, Madalena'),
  family: list('da Silva, Soares, Pereira, Ximenes, dos Santos, da Costa, Martins, Freitas, Guterres, Belo, Alves, Mendonça'),
  cities: [{ name: 'Dili' }, { name: 'Baucau' }, { name: 'Maliana' }],
  streets: ['Avenida Presidente Nicolau Lobato', 'Rua Jacinto Cândido', 'Avenida de Portugal', 'Rua de Balide'],
  phone: '+670 77## ####',
  banks: [{ name: 'Banco Nacional Ultramarino', bic: 'BNULTLDI', code: '008' }, { name: 'Banco Nacional de Comércio de Timor-Leste', bic: 'BNCTTLDI', code: '009' }],
  bban: ({ rng, bank }) => {
    const body = bank.code! + rng.digits(14);
    return body + mod9710Check(body);
  },
});

/** Ordered by group, then by name, so they read naturally in the country list. */
export const BASIC: CountryModule[] = [
  ad, bg, cy, xk, lv, lt, mt, mc, me, sm, si, va,
  al, ba, cz, dk, fo, gi, gl, hu, is, li, md, mk, ro, rs,
  az, ge, kz,
  bh, eg, iq, jo, kw, lb, ly, mr, mu, om, ps, qa, st, sc, so, sd, tn, ye,
  cr, dO, sv, gt, ni, lc, vg,
  mn, tl,
];
