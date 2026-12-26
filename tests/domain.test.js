import { describe, it, expect } from 'vitest';
import { trierConstats } from '../src/domain/sort.js';
import { plusVieuxQue, dateHeure, dateCourte } from '../src/domain/format.js';

const cats = [
  { id: 'b', nom: 'Bruit' },
  { id: 'a', nom: 'Électricité' },
];
const constats = [
  { numero: 3, criticite: 'faible', categorieId: 'a' },
  { numero: 1, criticite: 'eleve', categorieId: null },
  { numero: 2, criticite: 'critique', categorieId: 'b' },
  { numero: 4, criticite: 'critique', categorieId: 'a' },
];
const nums = (l) => l.map((c) => c.numero);

describe('tri', () => {
  it('par numéro', () => expect(nums(trierConstats(constats, 'numero'))).toEqual([1, 2, 3, 4]));
  it('par criticité, du plus critique au plus faible', () =>
    expect(nums(trierConstats(constats, 'criticite'))).toEqual([2, 4, 1, 3]));
  it('par catégorie (ordre alphabétique, accents compris, sans catégorie en dernier)', () =>
    expect(nums(trierConstats(constats, 'categorie', cats))).toEqual([2, 3, 4, 1]));
});

describe('dates', () => {
  it('rappel des 2 mois', () => {
    const ref = new Date('2026-12-26T12:00:00');
    expect(plusVieuxQue('2026-10-25T12:00:00', 2, ref)).toBe(true);
    expect(plusVieuxQue('2026-10-27T12:00:00', 2, ref)).toBe(false);
  });
  it('formats', () => {
    expect(dateCourte('2026-03-07')).toBe('07/03/2026');
    expect(dateHeure(new Date(2026, 2, 7, 9, 5).toISOString())).toBe('07/03/2026 09:05');
  });
});
