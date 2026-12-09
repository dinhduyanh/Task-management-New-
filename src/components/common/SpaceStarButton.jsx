import { useState } from 'react';
import Icon from './Icon';
import Toast from './Toast';
import { useAppShell } from '../../context/appShellContext';
import { tr } from '../../i18n';
import { useSpaceStar } from './useSpaceStar';
import './SpaceStarButton.css';

/** Star next to a project title (like the dashboard star). */
export default function SpaceStarButton({ space: given, size = 18, className = '' }) {
  const { spaces = [] } = useAppShell();
  // The page may hold an older copy of the project: the star follows the live list.
  const space = spaces.find((item) => String(item.id) === String(given?.id)) || given;
  const { toggle } = useSpaceStar();
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  if (!space?.id) return null;
  const starred = Boolean(space.pinned);
  async function onClick() {
    setBusy(true);
    const result = await toggle(space);
    setBusy(false);
    setToast({ type: result.ok ? 'success' : 'error', message: result.message });
  }
  return (
    <>
      <button
        type="button"
        className={`space-star-button ${starred ? 'is-starred' : ''} ${className}`}
        onClick={onClick}
        disabled={busy}
        aria-pressed={starred}
        aria-label={starred ? tr('Unstar $0', space.name) : tr('Star $0', space.name)}
        title={starred ? tr('Remove from starred') : tr('Star (pin to the sidebar)')}
      >
        <Icon name={starred ? 'starFilled' : 'star'} size={size} />
      </button>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </>
  );
}
