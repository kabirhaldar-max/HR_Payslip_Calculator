import React from 'react';
import { Menu, LogOut, ShieldCheck, PanelLeft, Sun, Moon } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';

interface HeaderProps {
  collapsed: boolean;
  onOpenSidebar: () => void;
  onToggleCollapse: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  collapsed,
  onOpenSidebar,
  onToggleCollapse,
}) => {
  const { profile, user, role, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();

  return (
    <header className="app-header">
      <div className="app-header-left">
        <button
          type="button"
          className="btn btn-secondary btn-sm mobile-menu-btn"
          onClick={onOpenSidebar}
          aria-label="Open navigation menu"
        >
          <Menu size={17} />
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm desktop-sidebar-toggle"
          onClick={onToggleCollapse}
          title={collapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'}
          aria-label="Toggle sidebar"
        >
          <PanelLeft size={17} />
        </button>
        <div style={{ fontSize: '13.5px', color: 'var(--text-muted)', fontWeight: 550, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          PMI Solutions · <span style={{ color: 'var(--text-primary)' }}>Human Resources</span>
        </div>
      </div>

      <div className="app-header-right">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label="Toggle dark mode"
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
        </button>

        <span className="badge badge-info">
          <ShieldCheck size={13} />
          {role.replace(/_/g, ' ')}
        </span>

        <span style={{ fontSize: '13px', color: 'var(--text-secondary)', fontWeight: 500 }}>
          {profile?.full_name || user?.email || 'HR Admin'}
        </span>

        {user && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={signOut}>
            <LogOut size={14} /> Sign out
          </button>
        )}
      </div>
    </header>
  );
};
