import type { WakeState } from '../../shared/types';

export type Screen = 'home' | 'chat' | 'memory' | 'settings' | 'about';

interface Props {
  screen: Screen;
  onNavigate: (screen: Screen) => void;
  version: string;
  wake: WakeState;
}

const ITEMS: { id: Screen; label: string; icon: string }[] = [
  {
    id: 'home',
    label: 'Home',
    icon: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  },
  {
    id: 'chat',
    label: 'Chat',
    icon: 'M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4v-4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  },
  {
    id: 'memory',
    label: 'Memory',
    icon: 'M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z',
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm8.4 4a8.4 8.4 0 0 0-.1-1.3l2-1.6-2-3.4-2.4 1a8.3 8.3 0 0 0-2.2-1.3L15.3 3h-4l-.4 2.4a8.3 8.3 0 0 0-2.2 1.3l-2.4-1-2 3.4 2 1.6a8.4 8.4 0 0 0 0 2.6l-2 1.6 2 3.4 2.4-1a8.3 8.3 0 0 0 2.2 1.3l.4 2.4h4l.4-2.4a8.3 8.3 0 0 0 2.2-1.3l2.4 1 2-3.4-2-1.6c.1-.4.1-.9.1-1.3z',
  },
  {
    id: 'about',
    label: 'About',
    icon: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4.2a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6zM10.6 11h2.8v6.8h-2.8z',
  },
];

export default function Sidebar({ screen, onNavigate, version, wake }: Props) {
  const wakeText = wake.active
    ? "Listening for 'hey aira'"
    : wake.error
      ? 'Wake word not available'
      : 'Starting wake word...';
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          A
        </div>
        <div>
          <div className="brand-name">Aira</div>
          <div className="brand-sub">Desktop</div>
        </div>
      </div>

      <nav className="nav" aria-label="Main">
        {ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={'nav-item' + (screen === item.id ? ' active' : '')}
            onClick={() => onNavigate(item.id)}
            aria-current={screen === item.id ? 'page' : undefined}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d={item.icon} fill="currentColor" />
            </svg>
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-foot">
        {wake.enabled && (
          <div
            className={'wake-pill' + (wake.active ? ' on' : ' off')}
            role="status"
            title={wake.error || "Say 'hey aira' to wake Aira"}
          >
            <span className="wake-dot" aria-hidden="true" />
            <span>{wakeText}</span>
          </div>
        )}
        <div className="pill-free">Free · Local · No sign in</div>
        <div className="version">v{version}</div>
      </div>
    </aside>
  );
}
