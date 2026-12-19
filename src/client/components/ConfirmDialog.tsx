import { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, CheckCheck, X } from 'lucide-react';
import { useModalA11y } from './useModalA11y';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  details?: React.ReactNode;
  confirmLabel?: string;
  variant?: 'danger' | 'primary';
  requireTypedConfirmation?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  details,
  confirmLabel = 'Eliminar',
  variant = 'danger',
  requireTypedConfirmation,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const confirmInputRef = useRef<HTMLInputElement | null>(null);
  const confirmInputId = useId();
  const [typedValue, setTypedValue] = useState('');

  useEffect(() => {
    if (open) {
      setTypedValue('');
    }
  }, [open, requireTypedConfirmation]);

  const { titleId, descriptionId, containerRef, backdropProps } = useModalA11y({
    open,
    onClose: onCancel,
    disabled: loading,
    initialFocusRef: requireTypedConfirmation ? confirmInputRef : cancelBtnRef,
  });

  if (!open) return null;

  const isPrimary = variant === 'primary';
  const typedMatches =
    !requireTypedConfirmation ||
    typedValue.trim().toLowerCase() === requireTypedConfirmation.trim().toLowerCase();
  const canConfirm = !loading && typedMatches;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      {...backdropProps}
    >
      <div
        ref={containerRef}
        className="app-surface w-full max-w-md rounded-2xl border p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                isPrimary ? 'bg-accent-soft text-accent' : 'bg-red-500/15 text-red-400'
              }`}
            >
              {isPrimary ? (
                <CheckCheck className="h-5 w-5" />
              ) : (
                <AlertTriangle className="h-5 w-5" />
              )}
            </div>
            <h3 id={titleId} className="text-base font-semibold text-zinc-100">
              {title}
            </h3>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 disabled:opacity-50 sm:min-h-9 sm:min-w-9"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p id={descriptionId} className="mt-3 text-sm text-zinc-300">
          {description}
        </p>

        {details && <div className="mt-3">{details}</div>}

        {requireTypedConfirmation && (
          <div className="mt-4">
            <label htmlFor={confirmInputId} className="mb-1.5 block text-xs text-zinc-300">
              Escribí{' '}
              <code className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-xs font-semibold text-red-300">
                {requireTypedConfirmation}
              </code>{' '}
              para confirmar
            </label>
            <input
              ref={confirmInputRef}
              id={confirmInputId}
              type="text"
              autoComplete="off"
              spellCheck={false}
              disabled={loading}
              placeholder={requireTypedConfirmation}
              value={typedValue}
              onChange={(e) => setTypedValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && canConfirm) {
                  e.preventDefault();
                  onConfirm();
                }
              }}
              className="app-canvas w-full rounded-xl border border-zinc-700 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-red-500/70"
            />
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="min-h-11 rounded-xl border border-zinc-700/80 px-4 py-2 text-sm font-medium text-zinc-200 hover:bg-zinc-800/80 disabled:opacity-50 sm:min-h-9"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={onConfirm}
            className={`min-h-11 rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 sm:min-h-9 ${
              isPrimary ? 'btn-primary' : 'bg-red-600 hover:bg-red-500'
            }`}
          >
            {loading ? 'Procesando...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
