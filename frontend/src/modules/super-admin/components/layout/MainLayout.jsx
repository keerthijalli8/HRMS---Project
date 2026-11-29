
import { useEffect, useState } from "react";
import { Outlet } from "react-router-dom";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";
import { useNavigation } from "../../context/NavigationContext";
import { useTheme } from "../../../../context/ThemeContext";
import { SAVE_SUCCESS_EVENT } from "../../utils/saveNavigation";
import { SUPERADMIN_PAGE_NAMES } from "../../routes";

export default function MainLayout() {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const { setActivePage } = useNavigation();
  const [saveToast, setSaveToast] = useState("");
  const pageNames = SUPERADMIN_PAGE_NAMES;

  useEffect(() => {
    const handleSaveSuccess = (event) => {
      setSaveToast(event.detail?.message || "Changes saved successfully.");
      window.setTimeout(() => setSaveToast(""), 2600);
    };

    window.addEventListener(SAVE_SUCCESS_EVENT, handleSaveSuccess);
    return () => window.removeEventListener(SAVE_SUCCESS_EVENT, handleSaveSuccess);
  }, []);

  // Close the mobile drawer whenever the viewport enters desktop mode.
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth > 900) {
        setMobileSidebarOpen(false);
      }
    };

    handleResize();
    window.addEventListener("resize", handleResize);

    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const handlePageClick = () => {
    const path = window.location.pathname;
    setActivePage(pageNames[path] || "Dashboard");
  };

  const { theme } = useTheme();
  const initialTheme = theme === "light" ? "light" : (() => {
    try {
      const saved = localStorage.getItem("superAdminTheme");
      return saved === "dark" || saved === "monsoon" ? saved : "monsoon";
    } catch {
      return "monsoon";
    }
  })();

  return (
    <div className="mod-superadmin" data-theme={initialTheme}>
      <div className="app-shell">
      <div
        className={`mobile-sidebar-overlay ${
          mobileSidebarOpen ? "show" : ""
        }`}
        onClick={() => setMobileSidebarOpen(false)}
      />

      <div
        className={`sidebar-wrapper ${
          mobileSidebarOpen ? "mobile-sidebar-open" : ""
        }`}
      >
        <Sidebar />
      </div>

      <main className="main-area">
        <Topbar onMenuClick={() => setMobileSidebarOpen(true)} />

        <div className="page-content" onClick={handlePageClick}>
          {saveToast && <div className="global-save-toast" role="status">{saveToast}</div>}
          <Outlet />
        </div>
      </main>
      </div>
    </div>
  );
}
