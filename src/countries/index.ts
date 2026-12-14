import type { CountryModule, GenerateOptions, Persona } from '../core/types';
import { Rng, randomSeed } from '../core/rng';
import { gb } from './gb';
import { EUROZONE } from './eurozone';
import { ASIA_PACIFIC } from './asia-pacific';
import { ru, ir } from './russia-iran';
import { AMERICAS } from './americas';
import { ca } from './ca';
import { ch } from './ch';
import { pl } from './pl';
import { no } from './no';
import { se } from './se';
import { hr } from './hr';
import { lu } from './lu';
import { ee } from './ee';
import { sk } from './sk';
import { tr } from './tr';
import { gr } from './gr';
import { ua } from './ua';
import { by } from './by';
import { il } from './il';
import { kr } from './kr';
import { ae } from './ae';
import { sa } from './sa';
import { pk } from './pk';
import { ph } from './ph';
import { ng } from './ng';
import { ve } from './ve';
import { hk } from './hk';
import { tw } from './tw';
import { sg } from './sg';
import { my } from './my';
import { th } from './th';
import { id } from './id';
import { za } from './za';
import { BASIC } from './basic';

export const COUNTRIES: CountryModule[] = [
  gb,
  ...EUROZONE, gr, hr, lu, ee, sk,
  ch, pl, no, se, tr, ua, by, ru,
  ae, sa, il, ir, ng, za,
  ...ASIA_PACIFIC, kr, pk, ph, hk, tw, sg, my, th, id,
  ...AMERICAS.slice(0, 1), ca, ...AMERICAS.slice(1), ve,
  ...BASIC,
];

export function getCountry(code: string): CountryModule {
  const country = COUNTRIES.find((c) => c.code === code);
  if (!country) throw new Error(`Unknown country: ${code}`);
  return country;
}

export function generatePersona(code: string, options: GenerateOptions = {}, seed = randomSeed()): Persona {
  const country = getCountry(code);
  const minAge = options.minAge ?? 18;
  const body = country.generate(new Rng(seed), {
    gender: options.gender ?? 'any',
    minAge,
    maxAge: Math.max(minAge, options.maxAge ?? 80),
    bank: options.bank ?? 'any',
  });
  return {
    seed,
    generatedAt: new Date().toISOString(),
    country: { code: country.code, name: country.name, flag: country.flag, currency: country.currency },
    ...body,
  };
}
