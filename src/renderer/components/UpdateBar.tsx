import type { UpdateStatus } from '../../shared/types';

interface Props {
  version: string;
  changes: string[];
  status: UpdateStatus;
  percent: number;
  onUpdateNow: () => void;
  onDismiss: () => void;
}

export default function UpdateBar({
  version,
  changes,
  status,
  percent,
  onUpdateNow,
  onDismiss,
}: Props) {
  const busy = status === 'downloading' || status === 'downloaded';
  const label =
    status === 'downloading'
      ? 'Downloading ' + percent + '%'
      : status === 'downloaded'
        ? 'Installing...'
        : 'Update now';
  const changeText = changes.join('  ·  ');

  return (
    <div className="update-bar" role="status" aria-live="polite">
      <span className="update-dot" aria-hidden="true" />
      <span className="update-title">Aira {version} is available</span>
      <span className="update-changes" title={changes.join('\n')}>
        {changeText}
      </span>
      <div className="update-actions">
        <button
          type="button"
          className="btn primary update-btn"
          onClick={onUpdateNow}
          disabled={busy}
        >
          {label}
        </button>
        <button type="button" className="btn ghost update-btn" onClick={onDismiss}>
          Later
        </button>
        <button
          type="button"
          className="update-close"
          onClick={onDismiss}
          aria-label="Close update notice"
          title="Close"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
