import type { ToastState } from '../types';

interface ToastProps {
  toast: ToastState;
  onClose: () => void;
}

export function Toast({ toast, onClose }: ToastProps) {
  return (
    <div
      className={`fixed bottom-6 right-6 z-50 transform transition-all duration-300 ${
        toast.visible
          ? 'translate-y-0 opacity-100 pointer-events-auto'
          : 'translate-y-32 opacity-0 pointer-events-none'
      }`}
      role="status"
      aria-live="polite"
    >
      <div className="bg-primary text-on-primary px-space-lg py-space-md rounded-xl shadow-xl border border-primary-fixed/30 flex items-center gap-space-md backdrop-blur-xl max-w-md">
        <div className="w-10 h-10 rounded-full bg-primary-container flex items-center justify-center text-primary-fixed shrink-0">
          <span className="material-symbols-outlined text-2xl">
            {toast.icon || 'check_circle'}
          </span>
        </div>
        <div className="min-w-0">
          <div className="font-headline-sm text-sm font-bold leading-snug">{toast.title}</div>
          <div className="font-label-sm text-primary-fixed opacity-90 text-xs mt-0.5">
            {toast.description}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-on-primary/70 hover:text-on-primary mr-2 p-1 rounded-md transition-colors cursor-pointer"
          aria-label="إغلاق التنبيه"
        >
          <span className="material-symbols-outlined text-lg">close</span>
        </button>
      </div>
    </div>
  );
}
