import { useState } from "react";
import { createPortal } from "react-dom";
import { LogOut } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../../auth/AuthContext.jsx";
import { useCompanyTheme } from "../context/CompanyThemeContext";

export default function LogoutButton({ className = "sidebar-logout" }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const { logout } = useAuth();
  const { adminTheme = "light" } = useCompanyTheme() || {};
  const isClassic = adminTheme === "classic";
  const navigate = useNavigate();

  const confirmLogout = () => {
    try {
      logout();
      setConfirming(false);
      navigate("/login", { replace: true });
    } catch {
      setError("Unable to clear the browser session. Please try again.");
    }
  };

  return (
    <>
      <button type="button" className={className} onClick={() => setConfirming(true)}>
        <LogOut size={15} strokeWidth={1.8} aria-hidden="true" />
        <span>Sign out</span>
      </button>
      {confirming && createPortal(
        <div
          className="mod-admin"
          data-tpl={isClassic ? "glass" : "enterprise"}
          data-admin-theme={adminTheme}
          data-bs-theme={isClassic ? "dark" : "light"}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <div className="logout-dialog-backdrop" onMouseDown={(event) => {
            if (event.target === event.currentTarget) setConfirming(false);
          }}>
            <section className="logout-dialog" role="alertdialog" aria-modal="true" aria-labelledby="logout-title" aria-describedby="logout-description">
              <h2 id="logout-title">Confirm Logout</h2>
              <p id="logout-description">Are you sure you want to log out?</p>
              {error && <p className="logout-error" role="alert">{error}</p>}
              <div className="logout-dialog-actions">
                <button type="button" className="logout-cancel" onClick={() => {
                  setError("");
                  setConfirming(false);
                }}>Cancel</button>
                <button type="button" className="logout-confirm" onClick={confirmLogout}>Logout</button>
              </div>
            </section>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
