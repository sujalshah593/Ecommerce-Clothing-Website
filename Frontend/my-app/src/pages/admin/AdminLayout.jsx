import { NavLink, Outlet, Link, useLocation } from "react-router-dom";
import { Mail, Store, ClipboardList, LayoutDashboard, LogOut, Menu, Moon, Package, ShoppingCart, Sun, Users, X } from "lucide-react";
import AdminDialog from "./AdminDialog";
import "./adminResponsive.css";
import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext.jsx";

const AdminLayout = () => {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [theme, setTheme] = useState(() => localStorage.getItem("shreeji-admin-theme") || "dark");
  const { logout } = useAuth();
  const navItems = [
    { to: "/admin", label: "Overview", icon: <LayoutDashboard size={17} />, end: true },
    { to: "/admin/users", label: "Customers", icon: <Users size={17} /> },
    { to: "/admin/products", label: "Products", icon: <Package size={17} /> },
    { to: "/admin/inventory", label: "Inventory", icon: <ClipboardList size={17} /> },
    { to: "/admin/newsletter", label: "Newsletter", icon: <Mail size={17} /> },
    { to: "/admin/orders", label: "Orders", icon: <ShoppingCart size={17} /> },
  ];
  const toggleTheme = () => setTheme((current) => { const next = current === "dark" ? "light" : "dark"; localStorage.setItem("shreeji-admin-theme", next); return next; });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { pathname } = useLocation();
  const closeDrawer = () => setDrawerOpen(false);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    desktop.addEventListener("change", closeDrawer);
    window.addEventListener("popstate", closeDrawer);
    return () => {
      desktop.removeEventListener("change", closeDrawer);
      window.removeEventListener("popstate", closeDrawer);
    };
  }, []);

  const sidebar = (mobile) => {
    const expanded = mobile || sidebarOpen;
    return (
      <aside className={expanded ? "admin-sidebar" : "admin-sidebar is-collapsed"}>
        <div className="admin-brand">
          <Link to="/" className="brand-mark" aria-label="Shreeji storefront">S</Link>
          {expanded && <div><strong>SHRÉEJI</strong><span>Admin workspace</span></div>}
          {mobile && <button className="admin-menu-close" onClick={closeDrawer} aria-label="Close menu"><X /></button>}
        </div>
        <div className="sidebar-section-label">Workspace</div>
        <nav className="admin-nav" aria-label="Admin">
          {navItems.map(({ to, label, icon, end }) => (
            <NavLink key={to} to={to} end={end} aria-label={label} title={label}
              onClick={closeDrawer} className={({ isActive }) => isActive ? "admin-nav-link active" : "admin-nav-link"}>
              {icon}{expanded && <span>{label}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          {!mobile && (
            <button className="sidebar-toggle" onClick={() => setSidebarOpen(!sidebarOpen)}
              aria-expanded={sidebarOpen} aria-label={sidebarOpen ? "Collapse menu" : "Expand menu"}>
              {sidebarOpen ? <><X size={17} /><span>Collapse menu</span></> : <Menu size={17} />}
            </button>
          )}
          <button className="admin-logout" aria-label="Log out" onClick={logout}>
            <LogOut size={17} />{expanded && <span>Log out</span>}
          </button>
        </div>
      </aside>
    );
  };

  return (
    <div className="admin-shell" data-theme={theme}>
      {sidebar(false)}
      {drawerOpen && (
        <AdminDialog drawer label="Admin navigation" onDismiss={closeDrawer}>
          {sidebar(true)}
        </AdminDialog>
      )}
      <div className="admin-content">
        <header className="admin-topbar">
          <div className="topbar-title">
            <button className="admin-menu-open" aria-label="Open menu" aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}><Menu /></button>
            <span>Shreeji Admin</span>
          </div>
          <div className="topbar-actions">
            <span className="live-indicator"><i /> Live data</span>
            <button className="theme-toggle" onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}>
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
              <span>{theme === "dark" ? "Light" : "Dark"}</span>
            </button>
            <Link to="/" className="store-link" aria-label="View storefront"><Store size={18} /><span>View storefront</span></Link>
          </div>
        </header>
        <main className="admin-main" key={pathname}><Outlet /></main>
      </div>
    </div>
  );
};
export default AdminLayout;
