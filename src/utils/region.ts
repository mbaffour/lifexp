/**
 * What the browser says about where someone lives, to start their settings from. Only a first guess
 * for someone new: settings that exist are never changed by it.
 */
import type { Settings } from '../types';

const read = <T,>(ask: () => T, other: T) => { try { return ask() ?? other; } catch { return other; } };

/** "US", "DE" and so on: from the first language that names a place, or else where that language is most spoken. */
export function regionOf(languages: readonly string[] = typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language]) {
  const locales = languages.flatMap((name) => read(() => [new Intl.Locale(name)], []));
  return locales.find((locale) => locale.region)?.region ?? locales[0]?.maximize().region ?? 'US';
}

const list = (text: string) => new Set(text.split(' '));
const POUNDS = list('US LR MM'), IMPERIAL = POUNDS;
/** Weeks start on Sunday, or on Saturday, which is nearer to Sunday than to Monday. */
const SUNDAY = list('US CA MX BR JP KR TW HK MO IN PK BD PH TH ID SG ZA IL SA AE EG DZ BH IQ JO KW LY OM QA SD SY YE KE ZW CO VE PE GT HN SV NI PA DO PR JM BZ PY PT ET LA KH NP MM');
const MONTH_FIRST = list('US CA PH FM MH PW GU PR VI AS MP BZ'), YEAR_FIRST = list('CN JP KR TW HU LT MN SE');
/** English is said with a 12-hour clock nearly everywhere, but not in Britain, Ireland or South Africa. */
const TWELVE = list('US CA AU NZ IN PK BD PH EG SA AE JO KW QA MY CO MX SV HN NI KR SG HK');

const EURO = 'AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK ME XK AD MC SM VA';
const MONEY: Record<string, string> = {
  US: 'USD', GB: 'GBP', CA: 'CAD', AU: 'AUD', NZ: 'NZD', CH: 'CHF', LI: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', IS: 'ISK', PL: 'PLN', CZ: 'CZK', HU: 'HUF', RO: 'RON', TR: 'TRY', UA: 'UAH',
  IL: 'ILS', AE: 'AED', SA: 'SAR', EG: 'EGP', ZA: 'ZAR', NG: 'NGN', KE: 'KES', GH: 'GHS', IN: 'INR', PK: 'PKR', BD: 'BDT', JP: 'JPY', KR: 'KRW', CN: 'CNY', HK: 'HKD', TW: 'TWD', SG: 'SGD', MY: 'MYR',
  TH: 'THB', ID: 'IDR', PH: 'PHP', VN: 'VND', MX: 'MXN', BR: 'BRL', AR: 'ARS', CL: 'CLP', CO: 'COP', PE: 'PEN', PR: 'USD', EC: 'USD', SV: 'USD', ...Object.fromEntries(EURO.split(' ').map((region) => [region, 'EUR'])),
};
export const CURRENCIES = [...new Set(Object.values(MONEY))].sort();
export const currencyIn = (region = regionOf()) => MONEY[region] ?? 'USD';
/** "Euro", or the code where the browser has no names. */
export const currencyName = (code: string) => read(() => new Intl.DisplayNames('en', { type: 'currency' }).of(code), code) ?? code;

export type RegionSettings = Pick<Settings, 'units' | 'weightUnit' | 'timeFormat' | 'weekStartsOn' | 'dateFormat' | 'currency'>;
export function settingsFor(region = regionOf()): RegionSettings {
  return {
    units: IMPERIAL.has(region) ? 'imperial' : 'metric', weightUnit: POUNDS.has(region) ? 'lbs' : 'kg', timeFormat: TWELVE.has(region) ? '12h' : '24h', weekStartsOn: SUNDAY.has(region) ? 'sunday' : 'monday',
    dateFormat: MONTH_FIRST.has(region) ? 'MMM d, yyyy' : YEAR_FIRST.has(region) ? 'yyyy-MM-dd' : 'd MMM yyyy', currency: currencyIn(region),
  };
}

let currency: string | undefined;
export const applyCurrency = (code?: string) => { currency = code; };
/** The person's currency. Someone who never chose one sees the guess, and it is not saved for them. */
export const myCurrency = () => currency ?? currencyIn();
/** "$37.50", "€8.00", "¥380". Decimals where the currency has them. */
export const money = (value: number, code = myCurrency()) => read(() => new Intl.NumberFormat('en-US', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).format(value), `${value.toFixed(2)} ${code}`).replace(/\u00a0/g, ' ');
/** The sign to put beside an input: "$", "€", "CHF". */
export const currencySign = (code = myCurrency()) => read(() => new Intl.NumberFormat('en-US', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find((part) => part.type === 'currency')?.value, code) ?? code;
