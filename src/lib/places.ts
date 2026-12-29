// Country names and zones come from the browser's own data, so nothing is fetched.
const CODES =
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'.split(
    ' ',
  );

const names = new Intl.DisplayNames(['en'], { type: 'region' });
export const countryName = (code: string): string => (code ? (names.of(code) ?? code) : '');

export const countries = CODES.map((code) => ({ code, name: countryName(code) })).sort((a, b) =>
  a.name.localeCompare(b.name),
);

export const allZones: string[] = [...Intl.supportedValuesOf('timeZone'), 'UTC'];

type LocaleWithZones = Intl.Locale & { getTimeZones?: () => string[] | undefined; timeZones?: string[] };

/** Zones used in a country. Empty when the browser cannot say. */
export function zonesFor(country: string): string[] {
  if (!country) return [];
  try {
    const locale = new Intl.Locale(`und-${country}`) as LocaleWithZones;
    return locale.getTimeZones?.() ?? locale.timeZones ?? [];
  } catch {
    return [];
  }
}

/**
 * The zone to use after a country is picked: its only zone, or the current one
 * if it already fits. Otherwise empty, because guessing between several zones
 * would put a wrong time on a ticket.
 */
export function zoneAfterCountryChange(country: string, current: string): string {
  const zones = zonesFor(country);
  if (zones.length === 0 || zones.includes(current)) return current;
  return zones.every((z) => sameClock(z, zones[0]!)) ? zones[0]! : '';
}

/** Germany lists Berlin and Büsingen, which always show the same time. Checked month by month for the next two years. */
function sameClock(a: string, b: string): boolean {
  if (a === b) return true;
  const now = Date.now();
  return Array.from({ length: 24 }, (_, i) => now + i * 30.5 * 86_400_000).every((at) => offsetAt(a, at) === offsetAt(b, at));
}
const offsetAt = (tz: string, at: number) =>
  new Intl.DateTimeFormat('en', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(at).find((p) => p.type === 'timeZoneName')?.value;
