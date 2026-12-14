/** Chinese, Malay and Indian naming, shared by Singapore and Malaysia. */
import type { Gender } from '../core/types';
import type { Rng } from '../core/rng';
import { ENGLISH_GIVEN, MALAY_GIVEN, SEA_CHINESE_FAMILY, SEA_CHINESE_GIVEN, TAMIL_GIVEN } from './names';

export type Ethnicity = 'Chinese' | 'Malay' | 'Indian';

export interface SeaName {
  ethnicity: Ethnicity;
  full: string;
  given: string;
  /** Family name, or the father's name for patronymic naming. */
  family: string;
  parts: { label: string; value: string }[];
}

export function pickEthnicity(rng: Rng, weights: Record<Ethnicity, number>): Ethnicity {
  let n = rng.int(1, weights.Chinese + weights.Malay + weights.Indian);
  for (const e of ['Chinese', 'Malay', 'Indian'] as const) if ((n -= weights[e]) <= 0) return e;
  return 'Chinese';
}

/**
 * Chinese: family name first ("Tan Wei Ming"), sometimes with an English name in front.
 * Malay: given name + bin/binti + father's name. Indian: given name + son/daughter-of + father's name,
 * written s/o, d/o in Singapore and a/l, a/p in Malaysia.
 */
export function seaName(rng: Rng, gender: Gender, ethnicity: Ethnicity, country: 'SG' | 'MY'): SeaName {
  if (ethnicity === 'Chinese') {
    const family = rng.pick(SEA_CHINESE_FAMILY);
    const chinese = rng.pick(SEA_CHINESE_GIVEN[gender]);
    const english = rng.bool(0.4) ? rng.pick(ENGLISH_GIVEN[gender]) : undefined;
    return {
      ethnicity,
      full: [english, family, chinese].filter(Boolean).join(' '),
      given: english ?? chinese,
      family,
      parts: [{ label: 'Name order', value: english ? 'English name, then family name, then Chinese given name' : 'Family name first' }],
    };
  }
  const pool = ethnicity === 'Malay' ? MALAY_GIVEN : TAMIL_GIVEN;
  const given = rng.pick(pool[gender]);
  const father = rng.pick(pool.male.filter((n) => n !== given));
  const link =
    ethnicity === 'Malay'
      ? gender === 'male' ? 'bin' : 'binti'
      : country === 'SG'
        ? gender === 'male' ? 's/o' : 'd/o'
        : gender === 'male' ? 'a/l' : 'a/p';
  return {
    ethnicity,
    full: `${given} ${link} ${father}`,
    given,
    family: father,
    parts: [{ label: "Father's name (patronymic, no family name)", value: father }],
  };
}
