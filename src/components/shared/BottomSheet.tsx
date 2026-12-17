import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  icon?: React.ReactNode;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  maxWidthClass?: string;
  zIndexClass?: string;
  noBodyPadding?: boolean;
  bodyClassName?: string;
  preventBackdropClose?: boolean;
  asForm?: boolean;
  onSubmit?: (e: React.FormEvent<HTMLFormElement>) => void;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  badge,
  icon,
  headerActions,
  footer,
  children,
  maxWidthClass = 'sm:max-w-lg',
  zIndexClass = 'z-50',
  noBodyPadding = false,
  bodyClassName = '',
  preventBackdropClose = false,
  asForm = false,
  onSubmit
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !preventBackdropClose) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose, preventBackdropClose]);

  if (!isOpen) return null;

  const panelClasses = `bottom-sheet-panel w-full ${maxWidthClass} bg-white text-[#0F172A] rounded-t-[28px] sm:rounded-3xl border border-slate-100 shadow-[0_24px_60px_rgba(15,23,42,0.18)] flex flex-col max-h-[92dvh] sm:max-h-[88dvh] overflow-hidden`;

  const innerContent = (
    <>
      {/* Mobile drag handle */}
      <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
        <span className="w-10 h-1.5 rounded-full bg-slate-300" aria-hidden="true" />
      </div>

      {/* Sticky Sheet Header */}
      {(title || subtitle || icon || headerActions) && (
        <div className="px-5 pt-3 sm:pt-5 pb-3.5 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0 bg-white">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            {icon && (
              <div className="w-11 h-11 rounded-2xl bg-orange-50 text-[#F97316] flex items-center justify-center shrink-0">
                {icon}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                {title && (
                  <h3 className="text-base sm:text-lg font-extrabold text-[#0F172A] tracking-tight leading-snug">
                    {title}
                  </h3>
                )}
                {badge}
              </div>
              {subtitle && (
                <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="min-h-[44px] min-w-[44px] -mr-1.5 -mt-1 rounded-2xl flex items-center justify-center text-slate-400 hover:text-[#0F172A] hover:bg-slate-100 active:scale-95 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* Scrollable Body */}
      <div
        className={`flex-1 overflow-y-auto overscroll-contain ${
          noBodyPadding ? '' : 'p-5'
        } ${bodyClassName}`}
      >
        {children}
      </div>

      {/* Sticky Footer Actions */}
      {footer && (
        <div className="px-5 py-3.5 border-t border-slate-100 bg-white pb-[max(env(safe-area-inset-bottom,0.875rem),0.875rem)] sm:pb-4 shrink-0">
          {footer}
        </div>
      )}
    </>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      className={`bottom-sheet-backdrop fixed inset-0 ${zIndexClass} flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-[2px] sm:p-4`}
      onClick={() => {
        if (!preventBackdropClose) onClose();
      }}
    >
      {asForm ? (
        <form
          onSubmit={onSubmit}
          onClick={(e) => e.stopPropagation()}
          className={panelClasses}
        >
          {innerContent}
        </form>
      ) : (
        <div onClick={(e) => e.stopPropagation()} className={panelClasses}>
          {innerContent}
        </div>
      )}
    </div>
  );
};
