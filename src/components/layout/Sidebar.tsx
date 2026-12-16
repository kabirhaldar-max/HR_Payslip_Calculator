import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Calculator,
  FileText,
  PlayCircle,
  Layers,
  UploadCloud,
  History,
  BarChart3,
  Settings,
  PanelLeftClose,
  Table2,
} from 'lucide-react';
import { PMI_LOGO_DATA_URL } from '@/assets/pmiLogo';

interface SidebarProps {
  open: boolean;
  collapsed: boolean;
  onClose: () => void;
  onToggleCollapse: () => void;
}

const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [{ to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Workforce',
    items: [
      { to: '/employees', label: 'Employee Management', icon: Users },
      { to: '/salary-structures', label: 'Salary Structures', icon: Layers },
    ],
  },
  {
    label: 'Payroll & Payslips',
    items: [
      { to: '/payslip-calculator', label: 'Payslip Calculator', icon: Calculator },
      { to: '/payment-management', label: 'Payment Management', icon: Table2 },
      { to: '/payslips', label: 'Payslip Management', icon: FileText },
      { to: '/payroll', label: 'Payroll Processing', icon: PlayCircle },
    ],
  },
  {
    label: 'Data Operations',
    items: [
      { to: '/bulk-upload', label: 'Bulk Employee Upload', icon: UploadCloud },
      { to: '/upload-history', label: 'Upload History', icon: History },
    ],
  },
  {
    label: 'Analytics & Admin',
    items: [
      { to: '/reports', label: 'Reports & Exports', icon: BarChart3 },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  collapsed,
  onClose,
  onToggleCollapse,
}) => {
  return (
    <>
      <div className={`sidebar-backdrop ${open ? 'open' : ''}`} onClick={onClose} />
      <aside
        className={`app-sidebar ${open ? 'open' : ''} ${collapsed ? 'collapsed' : ''}`}
        aria-label="Primary navigation"
      >
        <div className="app-sidebar-brand">
          <div className="app-sidebar-brand-left">
            <img src={PMI_LOGO_DATA_URL} alt="PMI Solutions" />
            <span>HR &amp; Payroll</span>
          </div>
          <button
            type="button"
            className="sidebar-collapse-btn desktop-sidebar-toggle"
            onClick={onToggleCollapse}
            title="Collapse sidebar (Ctrl+B)"
            aria-label="Collapse sidebar"
          >
            <PanelLeftClose size={15} />
          </button>
        </div>

        <nav className="app-sidebar-nav">
          {NAV_GROUPS.map((group) => (
            <React.Fragment key={group.label}>
              <div className="nav-section-label">{group.label}</div>
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    title={collapsed ? item.label : undefined}
                    className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                    onClick={onClose}
                  >
                    <Icon size={18} style={{ flexShrink: 0 }} />
                    <span className="nav-link-text">{item.label}</span>
                  </NavLink>
                );
              })}
            </React.Fragment>
          ))}
        </nav>

        {!collapsed && (
          <div className="app-sidebar-footer">
            <span>Ctrl+B to toggle sidebar</span>
          </div>
        )}
      </aside>
    </>
  );
};
