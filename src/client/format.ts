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
  return Math.round(num * 100);
}

/** Convierte centavos a string editable limpio para inputs (ej. 4500000 -> "45000", 1250 -> "12,5"). */
export function centavosAInput(centavos: number): string {
  const valor = centavos / 100;
  return centavos % 100 === 0 ? String(valor) : String(valor).replace('.', ',');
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

export const FORMAS_PAGO_SUGERIDAS = ['MP', 'Santander', 'PP', 'Efectivo'] as const;

export const DIAS_SEMANA_ES = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;
