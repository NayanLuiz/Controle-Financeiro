import { describe, expect, it } from 'vitest';
import {
  getMaxRecurrenceEndDate,
  isValidRecurrenceEndDate,
} from '../../src/shared/domain/recurrence.js';

describe('Domain: Recurrence window (RF-15, 36 meses)', () => {
  it('getMaxRecurrenceEndDate retorna 36 meses após o início', () => {
    expect(getMaxRecurrenceEndDate('2026-10-15')).toBe('2029-10-15');
    expect(getMaxRecurrenceEndDate('2026-01-31')).toBe('2029-01-31');
  });

  it('getMaxRecurrenceEndDate ajusta o dia quando o mês de destino é mais curto', () => {
    // 29/02/2028 (bissexto) + 36 meses = fevereiro de 2031 (não bissexto): dia 28.
    expect(getMaxRecurrenceEndDate('2028-02-29')).toBe('2031-02-28');
  });

  it('getMaxRecurrenceEndDate retorna null para data inválida', () => {
    expect(getMaxRecurrenceEndDate('2026-13-40')).toBeNull();
    expect(getMaxRecurrenceEndDate('não-é-data')).toBeNull();
  });

  it('isValidRecurrenceEndDate aceita fim dentro da janela e no limite de 36 meses', () => {
    expect(isValidRecurrenceEndDate('2026-10-15', '2026-10-16')).toBe(true);
    expect(isValidRecurrenceEndDate('2026-10-15', '2029-10-15')).toBe(true);
    expect(isValidRecurrenceEndDate('2026-10-15', '2027-10-15')).toBe(true);
  });

  it('isValidRecurrenceEndDate rejeita fim igual/anterior ao início ou além de 36 meses', () => {
    expect(isValidRecurrenceEndDate('2026-10-15', '2026-10-15')).toBe(false);
    expect(isValidRecurrenceEndDate('2026-10-15', '2026-10-14')).toBe(false);
    expect(isValidRecurrenceEndDate('2026-10-15', '2029-10-16')).toBe(false);
    expect(isValidRecurrenceEndDate('2026-10-15', '2035-01-01')).toBe(false);
  });

  it('isValidRecurrenceEndDate rejeita datas inválidas', () => {
    expect(isValidRecurrenceEndDate('2026-10-15', 'invalida')).toBe(false);
    expect(isValidRecurrenceEndDate('invalida', '2027-10-15')).toBe(false);
  });
});
