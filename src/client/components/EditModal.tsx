import { X } from 'lucide-react';
import { useModalA11y } from './useModalA11y';

interface EditModalProps {
  open: boolean;
  title: string;
  error?: string | null;
  onClose: () => void;
  children: React.ReactNode;
}

export function EditModal({ open, title, error, onClose, children }: EditModalProps) {
  const { titleId, containerRef } = useModalA11y({ open, onClose });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={containerRef}
        className="app-surface max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border p-5 shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 id={titleId} className="text-base font-semibold text-zinc-100">
              {title}
            </h2>
            <span className="badge-accent rounded-full px-2 py-0.5 text-[11px] font-semibold">
              Editando
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 sm:min-h-9 sm:min-w-9"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-300"
          >
            {error}
          </p>
        )}

        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}
