import React, { createContext, useCallback, useContext, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  Trash2,
  X,
} from 'lucide-react';

type ToastType = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((message: string, type: ToastType = 'success') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full px-4 sm:px-0 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-lg border shadow-md bg-white ${
              t.type === 'success'
                ? 'border-emerald-200 text-emerald-900'
                : t.type === 'error'
                ? 'border-rose-200 text-rose-900'
                : 'border-sky-200 text-sky-900'
            }`}
          >
            {t.type === 'success' && <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />}
            {t.type === 'error' && <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />}
            {t.type === 'info' && <Info className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />}
            <p className="text-sm font-medium flex-1 leading-snug">{t.message}</p>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="text-slate-400 hover:text-slate-600 p-0.5"
              aria-label="Tutup notifikasi"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast harus digunakan di dalam ToastProvider');
  return ctx;
}

export const StatusLabel: React.FC<{ value: string }> = ({ value }) => {
  const v = value.toUpperCase();
  let colorClass = 'text-slate-700';
  if (['AKTIF', 'ACCEPTED', 'HADIR', 'BAIK', 'DISETUJUI', 'SELESAI', 'SUKSES', 'TERVERIFIKASI', 'TERDAFTAR', 'PEMASUKAN'].includes(v)) {
    colorClass = 'text-emerald-700';
  } else if (['MENUNGGU_PERSETUJUAN', 'MENUNGGU_PEMERIKSAAN', 'DIPROSES', 'DIDISPOSISI', 'DIKERJAKAN', 'RUSAK_RINGAN', 'IZIN', 'SAKIT', 'CUTI', 'DINAS_LUAR', 'MENUNGGU', 'PENDING', 'REVISI', 'SEDANG', 'PENTING'].includes(v)) {
    colorClass = 'text-amber-700';
  } else if (['DITOLAK', 'DIBATALKAN', 'REVOKED', 'KADALUWARSA', 'EXPIRED', 'NONAKTIF', 'RUSAK_BERAT', 'TIDAK_HADIR', 'MUTASI', 'PENGELUARAN', 'TINGGI', 'SEGERA', 'RAHASIA'].includes(v)) {
    colorClass = 'text-rose-700';
  } else if (['DRAFT', 'BARU', 'DIARSIPKAN', 'LULUS', 'TERCATAT'].includes(v)) {
    colorClass = 'text-sky-700';
  }
  return (
    <span className={`text-xs font-semibold tracking-wide whitespace-nowrap ${colorClass}`}>
      {value.replace(/_/g, ' ')}
    </span>
  );
};

export const Modal: React.FC<{
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}> = ({ open, title, onClose, children, maxWidth = 'max-w-2xl' }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto">
      <div className={`bg-white border border-slate-200 rounded-xl shadow-lg w-full ${maxWidth} max-h-[92vh] flex flex-col`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-[#0F294A]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center"
            aria-label="Tutup jendela"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmDeleteModal: React.FC<{
  open: boolean;
  itemName: string;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({ open, itemName, loading = false, onCancel, onConfirm }) => {
  if (!open) return null;
  return (
    <Modal open={open} title="Konfirmasi Penghapusan Data" onClose={onCancel} maxWidth="max-w-md">
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-rose-50 text-rose-700 shrink-0">
            <Trash2 className="w-5 h-5" />
          </div>
          <div className="text-sm text-slate-600 leading-relaxed">
            Apakah Anda yakin ingin menghapus <strong className="text-slate-900">{itemName}</strong>? Tindakan ini tercatat pada log aktivitas sistem dan tidak dapat dibatalkan.
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 min-h-[40px]"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className="px-4 py-2 text-sm font-medium text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-50 min-h-[40px]"
          >
            {loading ? 'Menghapus...' : 'Ya, Hapus Data'}
          </button>
        </div>
      </div>
    </Modal>
  );
};

export const PaginationBar: React.FC<{
  page: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (nextPage: number) => void;
}> = ({ page, totalPages, totalItems, onPageChange }) => {
  if (totalItems === 0) return null;
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-200 text-xs text-slate-600">
      <span className="tabular-nums">
        Menampilkan halaman <strong>{page}</strong> dari <strong>{Math.max(1, totalPages)}</strong> ({totalItems} data)
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 min-h-[36px]"
        >
          <ChevronLeft className="w-4 h-4" />
          Sebelumnya
        </button>
        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 min-h-[36px]"
        >
          Berikutnya
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="py-12 px-6 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
    <h4 className="text-sm font-semibold text-slate-800 mb-1">{title}</h4>
    <p className="text-sm text-slate-500 max-w-md mx-auto mb-4">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="px-4 py-2 text-sm font-medium text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] transition-colors min-h-[40px]"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const LoadingTableSkeleton: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="space-y-2.5 animate-pulse">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-11 bg-slate-100 rounded-lg border border-slate-200/60" />
    ))}
  </div>
);
