import { useEffect, useRef, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useCompanyTheme } from "../context/CompanyThemeContext";
import Sidebar from "../components/Sidebar";
import TopNavigation from "../components/TopNavigation";
import "../style/AdminLayout.css";
import "../style/Dashboard.css";

function AdminLayout() {
  const { adminTheme = "light" } = useCompanyTheme() || {};
  const isClassic = adminTheme === "classic";
  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const hamburgerRef = useRef(null);
  const wasMobileNavOpenRef = useRef(false);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (mobileNavOpen) {
      wasMobileNavOpenRef.current = true;
      document.body.style.overflow = "hidden";
      const handleKeyDown = (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          setMobileNavOpen(false);
        }
      };
      window.addEventListener("keydown", handleKeyDown);
      return () => {
        window.removeEventListener("keydown", handleKeyDown);
        document.body.style.overflow = "";
      };
    }
    if (wasMobileNavOpenRef.current) {
      wasMobileNavOpenRef.current = false;
      hamburgerRef.current?.focus();
    }
    return undefined;
  }, [mobileNavOpen]);

  return (
    <div
      className="mod-admin"
      data-tpl={isClassic ? "glass" : "enterprise"}
      data-admin-theme={adminTheme}
      data-bs-theme={isClassic ? "dark" : "light"}
    >
      <div className="admin-layout" data-bs-theme={isClassic ? "dark" : "light"}>
        {mobileNavOpen && (
          <div
            className="admin-sidebar-overlay"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
        )}

        <Sidebar
          mobileOpen={mobileNavOpen}
          onClose={() => setMobileNavOpen(false)}
        />

        <main className="admin-main-content container-fluid px-0">
          <TopNavigation
            navOpen={mobileNavOpen}
            onOpenNav={() => setMobileNavOpen(true)}
            hamburgerRef={hamburgerRef}
          />
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default AdminLayout;
