import type { WeightUnit } from '../types';

const KG = 0.45359237;
const isKg = (unit: string) => /^k/i.test(unit);
/** A weight in the other unit, to two decimals. */
export const convertWeight = (value: number, from: string, to: string) => (isKg(from) === isKg(to) ? value : Math.round((isKg(to) ? value * KG : value / KG) * 100) / 100);
export const isWeightUnit = (unit: string) => /^(lbs?|kgs?)$/i.test(unit);
export const weightUnitOf = (unit: string): WeightUnit => (isKg(unit) ? 'kg' : 'lbs');
