"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";

export type ToastType = "success" | "error" | "info" | "warning";

export type ToastOptions = {
  type: ToastType;
  title: string;
  description?: string;
  durationMs?: number;
};

type ToastItem = ToastOptions & {
  id: string;
};

type ToastContextValue = {
  showToast: (options: ToastOptions) => void;
  dismissToast: (id: string) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}

const typeStyles: Record<
  ToastType,
  { container: string; dot: string; title: string }
> = {
  success: {
    container: "border-[#65866B] bg-[#FAF8F1] text-[#24483B]",
    dot: "bg-[#24483B]",
    title: "text-[#24483B]",
  },
  error: {
    container: "border-[#C26D53] bg-[#FBF0EC] text-[#7A2E1B]",
    dot: "bg-[#C26D53]",
    title: "text-[#7A2E1B]",
  },
  warning: {
    container: "border-[#B77950] bg-[#F6EDE3] text-[#6E4528]",
    dot: "bg-[#B77950]",
    title: "text-[#6E4528]",
  },
  info: {
    container: "border-[#887D6D] bg-[#FAF8F1] text-[#252B27]",
    dot: "bg-[#54715A]",
    title: "text-[#252B27]",
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  const dismissToast = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    ({ type, title, description, durationMs = 4500 }: ToastOptions) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);

      const timer = setTimeout(() => {
        dismissToast(id);
      }, durationMs);
      timersRef.current.set(id, timer);
    },
    [dismissToast]
  );

  const value = useMemo(
    () => ({ showToast, dismissToast }),
    [showToast, dismissToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2.5 sm:right-6 sm:bottom-6"
      >
        {toasts.map((toast) => {
          const style = typeStyles[toast.type];
          return (
            <div
              key={toast.id}
              role="status"
              className={`pointer-events-auto flex items-start gap-3 rounded-2xl border px-4 py-3.5 shadow-xl shadow-[#252B27]/10 transition-all ${style.container}`}
            >
              <span
                className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${style.dot}`}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className={`text-sm font-semibold ${style.title}`}>
                  {toast.title}
                </p>
                {toast.description && (
                  <p className="mt-0.5 text-xs leading-5 opacity-90">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="shrink-0 rounded-lg px-1.5 py-0.5 text-xs font-medium opacity-60 transition hover:opacity-100"
              >
                ✕
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
