import Icon from '../../components/common/Icon';
import SpaceStarButton from '../../components/common/SpaceStarButton';
import { navigateProjectTab, visibleProjectTabs } from './projectNavigation';
import { tr } from '../../i18n';

/**
 * Breadcrumb, page title and the project tab bar shared by the project pages.
 * The title is always the project name, whichever tab is open.
 */
export default function ProjectHeader({ space = {}, activeTab, onNavigate = () => {} }) {
  const spaceName = space.name || space.code || 'Untitled Space';
  return (
    <>
      <div className="slv-project-heading">
        <div className="slv-breadcrumb"><span>{tr('Projects')}</span><span>/</span><strong>{spaceName}</strong></div>
        <div className="space-title-row"><h1>{spaceName}</h1><SpaceStarButton space={space} /></div>
      </div>
      <nav className="slv-tabs" aria-label={tr('Project navigation')}>
        {visibleProjectTabs(space).map(({ key: label, icon }) => (
          <button
            key={label}
            type="button"
            className={`slv-tab ${label === activeTab ? 'active' : ''}`}
            aria-current={label === activeTab ? 'page' : undefined}
            onClick={() => { if (label !== activeTab) navigateProjectTab(onNavigate, space, label); }}
          >
            <Icon name={icon} size={15} /><span>{tr(label)}</span>
          </button>
        ))}
      </nav>
    </>
  );
}
