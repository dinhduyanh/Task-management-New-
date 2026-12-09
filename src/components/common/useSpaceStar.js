import { useAppShell } from '../../context/appShellContext';
import { tr } from '../../i18n';

/** A user saves at most this many projects to the sidebar Spaces list (same limit as the server). */
export const MAX_STARRED_SPACES = 5;

/**
 * Starring a project is personal: any member who can open it may star it, without the
 * "Project Setting" permission. Returns toggle(space) -> { ok, message }.
 */
export function useSpaceStar() {
  const { spaces = [], pinSpace } = useAppShell();
  const starredCount = spaces.filter((space) => space.pinned).length;
  async function toggle(target) {
    const space = spaces.find((item) => String(item.id) === String(target?.id)) || target;
    if (!space?.id || !pinSpace) return { ok: false, message: tr('Unable to save the project.') };
    if (!space.pinned && starredCount >= MAX_STARRED_SPACES) {
      return { ok: false, message: tr('You can save up to $0 projects. Unstar a saved project first.', MAX_STARRED_SPACES) };
    }
    const error = await pinSpace(space.id, !space.pinned);
    if (error) return { ok: false, message: error };
    return { ok: true, message: space.pinned ? tr('$0 removed from Spaces.', space.name) : tr('$0 saved to Spaces.', space.name) };
  }
  return { toggle, starredCount, full: starredCount >= MAX_STARRED_SPACES };
}
