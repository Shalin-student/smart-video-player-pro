import React, { useEffect } from 'react';
import { CheckCircle2, Download, Laptop, MonitorDown, ShieldCheck, X } from 'lucide-react';

interface PwaInstallModalProps {
  canPrompt: boolean;
  isInstalled: boolean;
  onTriggerNativeInstall: () => void;
  onClose: () => void;
}

export const PwaInstallModal: React.FC<PwaInstallModalProps> = ({
  canPrompt,
  isInstalled,
  onTriggerNativeInstall,
  onClose,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card pwa-install-modal"
        style={{ maxWidth: 480, width: '92vw' }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Install Smart Video Player Pro Desktop App"
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: 'linear-gradient(135deg, #2e67f8, #1740c2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                flexShrink: 0,
              }}
            >
              <MonitorDown size={19} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 900 }}>Install Desktop App (PWA)</h2>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Launch Smart Video Player Pro in its own window
              </div>
            </div>
          </div>
          <button className="sp-sidebar-icon-btn" onClick={onClose} title="Close" aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {isInstalled ? (
          <div className="pwa-install-status-box success">
            <CheckCircle2 size={18} />
            <div>
              <strong>Already installed!</strong>
              <div style={{ fontSize: 12.5, opacity: 0.9, marginTop: 2 }}>
                You are already using Smart Video Player Pro as an installed desktop app.
              </div>
            </div>
          </div>
        ) : (
          <>
            <div style={{ display: 'grid', gap: 8, marginBottom: 14, fontSize: 13, color: 'var(--text-secondary)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Laptop size={15} color="var(--accent)" />
                <span>Opens cleanly from your Desktop / Start Menu without browser tabs</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ShieldCheck size={15} color="var(--accent)" />
                <span>Works offline for local course folders, Paint Studio, Notebook &amp; PDF export</span>
              </div>
            </div>

            {canPrompt ? (
              <button
                className="btn-primary"
                style={{ width: '100%', justifyContent: 'center', padding: '12px 16px', fontWeight: 800 }}
                onClick={onTriggerNativeInstall}
              >
                <Download size={16} /> Install Smart Video Player Pro Now
              </button>
            ) : (
              <div className="pwa-install-steps">
                <div style={{ fontWeight: 800, fontSize: 12.5, marginBottom: 8, color: 'var(--text-primary)' }}>
                  How to install from your browser:
                </div>
                <ol style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6, fontSize: 12.5, lineHeight: 1.5 }}>
                  <li>
                    <strong>Chrome / Edge / Brave:</strong> Click the <strong>Install icon</strong> in the right side of
                    the address bar (or open browser menu <strong>⋮ → Cast, save, and share → Install page as app</strong>).
                  </li>
                  <li>
                    <strong>Already installed?</strong> Open it from your Start Menu, Desktop shortcut, or Chrome Apps
                    (<code style={{ fontSize: 11.5 }}>chrome://apps</code>).
                  </li>
                  <li>
                    <strong>Tip:</strong> Local video progress &amp; bookmarks stay safely linked in your browser profile.
                  </li>
                </ol>
              </div>
            )}
          </>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
          <button className="btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
