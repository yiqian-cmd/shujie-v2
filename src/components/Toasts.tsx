import React from 'react';
import { useApp } from '../state/store';

export function Toasts() {
  const { toasts, dismissToast } = useApp();
  if (!toasts.length) return null;
  return (
    <div
      aria-live="polite"
      style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 200, display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 'min(420px, calc(100vw - 32px))' }}
    >
      {toasts.map((t) => (
        <div key={t.id} className={`notice ${t.kind === 'ok' ? 'ok' : t.kind}`} role={t.kind === 'danger' ? 'alert' : 'status'} style={{ boxShadow: 'var(--shadow)' }}>
          <div className="row-between">
            <span className="wrap-any">{t.message}</span>
            <button className="btn sm ghost" onClick={() => dismissToast(t.id)} aria-label="关闭提示">关闭</button>
          </div>
        </div>
      ))}
    </div>
  );
}
