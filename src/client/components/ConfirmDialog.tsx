import { useRef } from 'react';
import { AlertTriangle, CheckCheck, X } from 'lucide-react';
import { useModalA11y } from './useModalA11y';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  details?: React.ReactNode;
  confirmLabel?: string;
  variant?: 'danger' | 'primary';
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
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const { titleId, descriptionId, containerRef } = useModalA11y({
    open,
    onClose: onCancel,
    disabled: loading,
    initialFocusRef: cancelBtnRef,
  });

  if (!open) return null;

  const isPrimary = variant === 'primary';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onCancel();
      }}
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
            disabled={loading}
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
