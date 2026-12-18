import type { TipoGasto } from '../db/schema';
import { MAX_MONTO_CENTAVOS } from '../domain/presupuesto';

export const TIPO_GASTO_LABEL: Record<TipoGasto, string> = {
  variable: 'Variable',
  fijo: 'Fijo',
  unico: 'Único',
  servicio: 'Servicio',
  tarjeta: 'Tarjeta ARS',
  tarjeta_usd: 'Tarjeta USD',
};

export function formatTipoGasto(tipo: string): string {
  return TIPO_GASTO_LABEL[tipo as TipoGasto] ?? tipo;
}

const MAX_INT_DIGITS = 11;

/**
 * Formatea centavos de ARS al formato argentino: `$ 45.000` (centavos solo si != 0).
 */
export function formatArs(centavos: number): string {
  const neg = centavos < 0;
  const abs = Math.abs(centavos);
  const tieneCentavos = abs % 100 !== 0;
  const valor = abs / 100;
  const formatted = new Intl.NumberFormat('es-AR', {
    minimumFractionDigits: tieneCentavos ? 2 : 0,
    maximumFractionDigits: tieneCentavos ? 2 : 0,
  }).format(valor);
  return `${neg ? '-' : ''}$ ${formatted}`;
}

/**
 * Formatea centavos de USD como `U$S 12,50`.
 */
export function formatUsd(centavos: number): string {
  const neg = centavos < 0;
  const valor = Math.abs(centavos) / 100;
  const formatted = new Intl.NumberFormat('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(valor);
  return `${neg ? '-' : ''}U$S ${formatted}`;
}

/**
 * Parsea un string ingresado por el usuario (ej. "45000", "45.000", "45.000,50", "-12,5", "12.50")
 * a centavos enteros. Devuelve null si no es un número válido.
 */
export function parseMontoACentavos(raw: string): number | null {
  const trimmed = raw.trim().replace(/\s+/g, '');
  if (!trimmed) return null;

  let normalized = trimmed;
  const hasComma = normalized.includes(',');
  const hasDot = normalized.includes('.');

  if (hasComma && hasDot) {
    // El último separador define el decimal (soporta AR "45.000,50" y US "1,250.00")
    if (normalized.lastIndexOf(',') > normalized.lastIndexOf('.')) {
      normalized = normalized.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = normalized.replace(/,/g, '');
    }
  } else if (hasComma) {
    // 45000,50 -> 45000.50
    normalized = normalized.replace(',', '.');
  } else if (hasDot) {
    // Si tiene punto y los últimos dígitos tras el último punto son exactamente 3 (ej. 45.000 o 1.200.000), tratar como separador de miles
    const parts = normalized.split('.');
    const last = parts[parts.length - 1] ?? '';
    if (parts.length > 2 || last.length === 3) {
      normalized = normalized.replace(/\./g, '');
    }
  }

  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  const centavos = Math.round(num * 100);
  if (Math.abs(centavos) > MAX_MONTO_CENTAVOS) return null;
  return centavos;
}

/**
 * Formatea un monto en vivo mientras el usuario tipea:
 * separador de miles `.` y decimales con `,` (máximo 11 dígitos enteros y 2 decimales), estilo español AR.
 */
export function formatMontoInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const neg = trimmed.startsWith('-');
  const withoutSign = neg ? trimmed.slice(1) : trimmed;
  let commaIdx = withoutSign.indexOf(',');
  let working = withoutSign;
  if (commaIdx === -1) {
    const lastDotIdx = working.lastIndexOf('.');
    if (lastDotIdx !== -1) {
      const afterDot = working.slice(lastDotIdx + 1).replace(/\D/g, '');
      const singleDot = working.indexOf('.') === lastDotIdx;
      // Convierte punto decimal (. / .5 / .50) en coma sin romper separadores de miles (45.000, 1.200.000)
      if (afterDot.length <= 2 && (singleDot || working.endsWith('.'))) {
        working = `${working.slice(0, lastDotIdx)},${working.slice(lastDotIdx + 1)}`;
        commaIdx = lastDotIdx;
      }
    }
  }

  const rawInt = (commaIdx === -1 ? working : working.slice(0, commaIdx)).replace(/\D/g, '');
  const rawDec =
    commaIdx === -1 ? '' : working.slice(commaIdx + 1).replace(/\D/g, '').slice(0, 2);

  if (!rawInt && commaIdx === -1) {
    return neg ? '-' : '';
  }

  const normalizedInt = (rawInt.replace(/^0+(?=\d)/, '') || '0').slice(0, MAX_INT_DIGITS);
  const formattedInt = normalizedInt.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const sign = neg ? '-' : '';

  return commaIdx === -1 ? `${sign}${formattedInt}` : `${sign}${formattedInt},${rawDec}`;
}

/** Convierte centavos a string editable con separador de miles `.` y `,` decimal (ej. 4500000 -> "45.000"). */
export function centavosAInput(centavos: number): string {
  const valor = centavos / 100;
  const base = centavos % 100 === 0 ? String(valor) : valor.toFixed(2).replace('.', ',');
  return formatMontoInput(base);
}

const MESES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export function formatPeriodoLabel(periodo: string): string {
  const [y, m] = periodo.split('-');
  const mes = MESES_ES[Number(m) - 1] ?? m;
  return `${mes} ${y}`;
}

export function formatFechaCorta(dia: string | null): string {
  if (!dia) return 'Sin fecha';
  const parts = dia.split('-');
  if (parts.length !== 3) return dia;
  return `${parts[2]}/${parts[1]}`;
}

export const DIAS_SEMANA_ES = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;
