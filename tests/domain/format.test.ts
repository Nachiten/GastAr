import { describe, expect, it } from 'vitest';
import {
  centavosAInput,
  formatArs,
  formatMontoInput,
  formatUsd,
  parseMontoACentavos,
} from '../../src/client/format';

describe('formateo y parseo de montos (es-AR)', () => {
  it('formatea ARS con separador de miles por punto y centavos solo si != 0', () => {
    expect(formatArs(45_000_00)).toBe('$ 45.000');
    expect(formatArs(45_000_50)).toBe('$ 45.000,50');
    expect(formatArs(-10_000_00)).toBe('-$ 10.000');
    expect(formatArs(0)).toBe('$ 0');
  });

  it('formatea USD como U$S con 2 decimales', () => {
    expect(formatUsd(12_50)).toBe('U$S 12,50');
    expect(formatUsd(1_200_00)).toBe('U$S 1.200,00');
  });

  it('parsea entradas de usuario en formato argentino o decimal estándar', () => {
    expect(parseMontoACentavos('45000')).toBe(45_000_00);
    expect(parseMontoACentavos('45.000')).toBe(45_000_00);
    expect(parseMontoACentavos('45.000,50')).toBe(45_000_50);
    expect(parseMontoACentavos('1,250.00')).toBe(1_250_00);
    expect(parseMontoACentavos('-1,250.50')).toBe(-1_250_50);
    expect(parseMontoACentavos('12,5')).toBe(12_50);
    expect(parseMontoACentavos('12.50')).toBe(12_50);
    expect(parseMontoACentavos('-10.500,25')).toBe(-10_500_25);
    expect(parseMontoACentavos('')).toBeNull();
    expect(parseMontoACentavos('abc')).toBeNull();
  });

  it('formatea montos en vivo estilo español (. miles, , decimales)', () => {
    expect(formatMontoInput('')).toBe('');
    expect(formatMontoInput('-')).toBe('-');
    expect(formatMontoInput('4500')).toBe('4.500');
    expect(formatMontoInput('45000')).toBe('45.000');
    expect(formatMontoInput('45.0000')).toBe('450.000');
    expect(formatMontoInput('1200000')).toBe('1.200.000');
    expect(formatMontoInput('-10000')).toBe('-10.000');
    expect(formatMontoInput('45000,')).toBe('45.000,');
    expect(formatMontoInput('45000,5')).toBe('45.000,5');
    expect(formatMontoInput('45000,509')).toBe('45.000,50');
    expect(formatMontoInput('999999999999999')).toBe('99.999.999.999');
    expect(parseMontoACentavos('999.999.999.999')).toBeNull();
    expect(formatMontoInput(',5')).toBe('0,5');
    expect(formatMontoInput('12.50')).toBe('12,50');
    expect(formatMontoInput('4.99')).toBe('4,99');
    expect(formatMontoInput('12.')).toBe('12,');
    expect(formatMontoInput('.5')).toBe('0,5');
    expect(formatMontoInput('1.200.')).toBe('1.200,');
    expect(formatMontoInput('45.000')).toBe('45.000');
    expect(formatMontoInput('1.200.000')).toBe('1.200.000');
    expect(centavosAInput(45_000_00)).toBe('45.000');
    expect(centavosAInput(45_000_50)).toBe('45.000,50');
    expect(centavosAInput(-10_000_00)).toBe('-10.000');
  });
});
