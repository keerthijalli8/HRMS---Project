
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Settings as SettingsIcon,
  UserRound,
  LockKeyhole,
  Save,
  Trash2,
  Camera,
  PenLine,
  Upload,
  Eraser,
  Eye,
  X,
} from "lucide-react";
import "./Settings.css";
import { apiClient, getStoredToken } from "../../../../api/index.js";
import { notifySaveSuccess } from "../../utils/saveNavigation";
import { ThemeToggleButton } from "../../../../components/ThemeToggleButton.jsx";
import { useTheme } from "../../../../context/ThemeContext.jsx";
import { useNavigation } from "../../context/NavigationContext";
import { getSuperAdminAuthorization } from "../../utils/digitalSignature";

function readSaved(key, fallback) {
  try {
    const stored = localStorage.getItem(key);
    return stored ? JSON.parse(stored) : fallback;
  } catch {
    return fallback;
  }
}

const DEFAULT_SETTINGS = {
  platformName: "HRMS Super Admin",
  supportEmail: "support@example.com",
  timezone: "Asia/Kolkata",
  dateFormat: "DD/MM/YYYY",
  maintenanceMode: false,
  emailNotifications: true,
};

const FALLBACK_TIMEZONES = [
  "UTC", "Africa/Cairo", "Africa/Johannesburg", "America/Chicago",
  "America/Denver", "America/Los_Angeles", "America/New_York",
  "America/Sao_Paulo", "Asia/Dubai", "Asia/Hong_Kong", "Asia/Jakarta",
  "Asia/Kolkata", "Asia/Singapore", "Asia/Tokyo", "Australia/Melbourne",
  "Australia/Sydney", "Europe/Amsterdam", "Europe/Berlin", "Europe/London",
  "Europe/Paris", "Europe/Rome", "Pacific/Auckland", "Pacific/Honolulu",
];

const getTimezoneIds = () => {
  const supported = typeof Intl.supportedValuesOf === "function"
    ? Intl.supportedValuesOf("timeZone")
    : FALLBACK_TIMEZONES;
  return ["UTC", ...supported.filter((zone) => zone !== "UTC")];
};

const timezoneName = (zone) => zone.replace(/_/g, " ").replace(/\//g, " / ");

const timezoneOffset = (zone) => {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      timeZoneName: "longOffset",
    }).formatToParts(new Date());
    const offset = parts.find((part) => part.type === "timeZoneName")?.value;
    return offset?.replace("GMT", "UTC") || "UTC";
  } catch {
    return "UTC";
  }
};

const timezoneLabel = (zone) => `${timezoneName(zone)} (${timezoneOffset(zone)})`;

function GeneralSettings() {
  const { theme } = useTheme();
  const [settings, setSettings] = useState(() => {
    try {
      const saved = localStorage.getItem("superAdminSettings");
      return saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });
  const [message, setMessage] = useState("");
  const [timezoneSearch, setTimezoneSearch] = useState(() => timezoneLabel(settings.timezone));
  const [timezoneOpen, setTimezoneOpen] = useState(false);
  const timezoneOptions = useMemo(() => getTimezoneIds(), []);
  const filteredTimezones = useMemo(() => {
    const query = timezoneSearch.trim().toLowerCase();
    return timezoneOptions
      .filter((zone) => !query || `${zone} ${timezoneName(zone)}`.toLowerCase().includes(query))
      .slice(0, 80);
  }, [timezoneOptions, timezoneSearch]);

  const updateField = (field, value) => {
    setSettings((previous) => ({ ...previous, [field]: value }));
    setMessage("");
  };

  const handleSave = async (event) => {
    event.preventDefault();
    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:")) {
      try {
        await apiClient.put("/v1/settings/me", { settings: { superAdminSettings: settings } });
      } catch (error) {
        setMessage(error?.message || "Unable to save settings to the backend.");
        return;
      }
    }
    try {
      localStorage.setItem("superAdminSettings", JSON.stringify(settings));
      window.dispatchEvent(new Event("superAdminSettingsUpdated"));
      setMessage("General settings saved successfully.");
      notifySaveSuccess("General settings saved successfully.");
    } catch {
      setMessage("Unable to save settings.");
    }
  };

  return (
    <div className="gs-page">
      <div className="gs-heading">
        <h2>General Settings</h2>
        <p>Configure your HRMS platform preferences.</p>
      </div>
      <form className="gs-panel" onSubmit={handleSave}>
        <div className="gs-field-grid">
          <label className="gs-field">
            <span>Platform Name</span>
            <input
              type="text"
              value={settings.platformName}
              onChange={(event) => updateField("platformName", event.target.value)}
              required
            />
          </label>
          <label className="gs-field">
            <span>Support Email</span>
            <input
              type="email"
              value={settings.supportEmail}
              onChange={(event) => updateField("supportEmail", event.target.value)}
              required
            />
          </label>
          <label className="gs-field gs-timezone-field">
            <span>Timezone</span>
            <div className="gs-timezone-picker">
              <input
                value={timezoneSearch}
                role="combobox"
                aria-expanded={timezoneOpen}
                aria-label="Search timezone by country or city"
                onFocus={() => setTimezoneOpen(true)}
                onChange={(event) => {
                  setTimezoneSearch(event.target.value);
                  setTimezoneOpen(true);
                }}
                onBlur={() => window.setTimeout(() => setTimezoneOpen(false), 150)}
              />
              {timezoneOpen && (
                <div className="gs-timezone-options" role="listbox">
                  {filteredTimezones.map((zone) => (
                    <button
                      type="button"
                      role="option"
                      aria-selected={settings.timezone === zone}
                      key={zone}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        updateField("timezone", zone);
                        setTimezoneSearch(timezoneLabel(zone));
                        setTimezoneOpen(false);
                      }}
                    >
                      {timezoneLabel(zone)}
                    </button>
                  ))}
                  {!filteredTimezones.length && (
                    <span className="gs-timezone-empty">No matching IANA timezone.</span>
                  )}
                </div>
              )}
            </div>
            <small className="gs-field-hint">
              IANA timezone: {settings.timezone}. Daylight-saving rules are applied automatically.
            </small>
          </label>
          <label className="gs-field">
            <span>Date Format</span>
            <select
              value={settings.dateFormat}
              onChange={(event) => updateField("dateFormat", event.target.value)}
            >
              <option value="DD/MM/YYYY">DD/MM/YYYY</option>
              <option value="MM/DD/YYYY">MM/DD/YYYY</option>
              <option value="YYYY-MM-DD">YYYY-MM-DD</option>
            </select>
          </label>
        </div>
        <div className="gs-toggle">
          <div>
            <strong>Appearance Theme ({theme === "light" ? "Light" : "Dark"})</strong>
            <p>Switch between Dark and Light modes across all HRMS dashboards.</p>
          </div>
          <ThemeToggleButton />
        </div>
        <div className="gs-toggle">
          <div>
            <strong>Maintenance Mode</strong>
            <p>Enable the maintenance mode preference.</p>
          </div>
          <input
            type="checkbox"
            checked={settings.maintenanceMode}
            onChange={(event) => updateField("maintenanceMode", event.target.checked)}
          />
        </div>
        <div className="gs-toggle">
          <div>
            <strong>Email Notifications</strong>
            <p>Enable platform email notification preference.</p>
          </div>
          <input
            type="checkbox"
            checked={settings.emailNotifications}
            onChange={(event) => updateField("emailNotifications", event.target.checked)}
          />
        </div>
        <div className="gs-footer">
          {message && <span>{message}</span>}
          <button className="gs-save" type="submit">Save Changes</button>
        </div>
      </form>
    </div>
  );
}

const defaultProfile = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  designation: "Super Admin",
  photo: "",
  signature: "",
};

function ProfileSettings() {
  const { user } = useNavigation();
  const [profile, setProfile] = useState(defaultProfile);
  const [savedSignature, setSavedSignature] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [signatureText, setSignatureText] = useState("");
  const signatureCanvasRef = useRef(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    const authenticatedName = user?.name && user.name !== "Employee" ? user.name.trim() : "";
    const nameParts = authenticatedName ? authenticatedName.split(/\s+/) : [];
    const defaults = {
      ...defaultProfile,
      firstName: nameParts.shift() || "",
      lastName: nameParts.join(" "),
      email: user?.email || "",
    };
    try {
      const stored = localStorage.getItem("superAdminProfile");
      if (stored) {
        const savedProfile = { ...defaults, ...JSON.parse(stored) };
        setProfile(savedProfile);
        setSavedSignature(savedProfile.signature || "");
      } else {
        setProfile(defaults);
        setSavedSignature("");
      }
    } catch {
      setProfile(defaults);
      setSavedSignature("");
      setError("Unable to read your saved profile from browser storage.");
    }

    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:")) {
      let active = true;
      Promise.all([
        apiClient.get("/v1/auth/me").catch(() => null),
        apiClient.get("/v1/settings/me").catch(() => null),
      ]).then(([meRes, setRes]) => {
        if (!active) return;
        const dbUser = meRes?.user;
        const saPref = setRes?.data?.superAdminProfile || {};
        if (dbUser || Object.keys(saPref).length) {
          const fullName = String(dbUser?.name || saPref.fullName || "").trim();
          const parts = fullName ? fullName.split(/\s+/) : [];
          const merged = {
            ...defaults,
            firstName: saPref.firstName || parts[0] || defaults.firstName,
            lastName: saPref.lastName || parts.slice(1).join(" ") || defaults.lastName,
            email: dbUser?.email || saPref.email || defaults.email,
            phone: dbUser?.phone || saPref.phone || defaults.phone,
            designation: dbUser?.designation || saPref.designation || defaults.designation,
            photo: dbUser?.avatarUrl || dbUser?.profile?.avatarUrl || saPref.photo || "",
            signature: saPref.signature || "",
          };
          setProfile(merged);
          setSavedSignature(merged.signature || "");
        }
      });
      return () => { active = false; };
    }
  }, [user?.id, user?.name, user?.email]);

  useEffect(() => {
    const canvas = signatureCanvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.lineWidth = 3;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#18343C";
    if (!profile.signature) return;
    const image = new Image();
    image.onload = () => context.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.src = profile.signature;
  }, [profile.signature]);

  const update = (key, value) => {
    setProfile((previous) => ({ ...previous, [key]: value }));
    setSaved(false);
    setError("");
  };

  const handlePhoto = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Please select a JPG, PNG or WebP image.");
      event.target.value = "";
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError("Image size must be below 2 MB.");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") update("photo", reader.result);
    };
    reader.onerror = () => setError("Unable to read the selected image.");
    reader.readAsDataURL(file);
    event.target.value = "";
  };

  const removePhoto = () => update("photo", "");

  const getSignaturePoint = (event) => {
    const canvas = signatureCanvasRef.current;
    const bounds = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) / bounds.width) * canvas.width,
      y: ((event.clientY - bounds.top) / bounds.height) * canvas.height,
    };
  };

  const beginSignature = (event) => {
    const canvas = signatureCanvasRef.current;
    if (!canvas) return;
    drawingRef.current = true;
    canvas.setPointerCapture?.(event.pointerId);
    const point = getSignaturePoint(event);
    const context = canvas.getContext("2d");
    context.arc(point.x, point.y, 1.5, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.moveTo(point.x, point.y);
  };

  const drawSignature = (event) => {
    if (!drawingRef.current) return;
    const point = getSignaturePoint(event);
    const context = signatureCanvasRef.current.getContext("2d");
    context.lineTo(point.x, point.y);
    context.stroke();
  };

  const finishSignature = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = signatureCanvasRef.current;
    update("signature", canvas.toDataURL("image/png"));
  };

  const createTypedSignature = () => {
    const text = signatureText.trim();
    const canvas = signatureCanvasRef.current;
    if (!text || !canvas) {
      setError("Enter text to create a signature preview.");
      return;
    }
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#18343C";
    context.textBaseline = "middle";
    let fontSize = 62;
    context.font = `italic ${fontSize}px "Segoe Script", "Brush Script MT", "Apple Chancery", cursive`;
    while (context.measureText(text).width > canvas.width - 36 && fontSize > 24) {
      fontSize -= 2;
      context.font = `italic ${fontSize}px "Segoe Script", "Brush Script MT", "Apple Chancery", cursive`;
    }
    context.fillText(text, 18, canvas.height / 2);
    update("signature", canvas.toDataURL("image/png"));
  };

  const clearSignature = () => {
    const canvas = signatureCanvasRef.current;
    if (canvas) canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    update("signature", "");
  };

  const handleSignatureUpload = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      setError("Please select a JPG or PNG signature image.");
      event.target.value = "";
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError("Signature image must be below 2 MB.");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") update("signature", reader.result);
    };
    reader.onerror = () => setError("Unable to read the signature image.");
    reader.readAsDataURL(file);
    event.target.value = "";
  };

  const persistProfile = async (nextProfile, successMessage) => {
    const cleaned = {
      ...nextProfile,
      firstName: nextProfile.firstName.trim(),
      lastName: nextProfile.lastName.trim(),
      email: nextProfile.email.trim(),
      phone: nextProfile.phone.trim(),
      designation: nextProfile.designation.trim(),
    };
    if (!cleaned.firstName || !cleaned.lastName || !cleaned.email) {
      setError("First name, last name and email are required.");
      return false;
    }
    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:")) {
      try {
        const fullName = `${cleaned.firstName} ${cleaned.lastName}`.trim();
        await Promise.all([
          apiClient.put("/v1/auth/profile", {
            name: fullName,
            phone: cleaned.phone,
            designation: cleaned.designation,
            profile: { avatarUrl: cleaned.photo || "" },
          }),
          apiClient.put("/v1/settings/me", {
            settings: {
              superAdminProfile: {
                firstName: cleaned.firstName,
                lastName: cleaned.lastName,
                email: cleaned.email,
                phone: cleaned.phone,
                designation: cleaned.designation,
                photo: cleaned.photo || "",
                signature: cleaned.signature || "",
              },
            },
          }),
        ]);
      } catch (apiError) {
        setError(apiError?.message || "Unable to save profile to the backend.");
        setSaved(false);
        return false;
      }
    }
    try {
      localStorage.setItem("superAdminProfile", JSON.stringify(cleaned));
      localStorage.setItem("superAdminFirstName", cleaned.firstName);
      window.dispatchEvent(new Event("superAdminProfileUpdated"));
      setProfile(cleaned);
      setSavedSignature(cleaned.signature || "");
      setSaved(true);
      setError("");
      notifySaveSuccess(successMessage);
      return true;
    } catch {
      setError("Unable to save profile. Browser storage may be full. Try a smaller photo or signature.");
      setSaved(false);
      return false;
    }
  };

  const saveProfile = (event) => {
    event.preventDefault();
    persistProfile(profile, "Profile updated successfully.");
  };

  const saveSignature = () => {
    persistProfile(profile, "Digital signature saved.");
  };

  const authorizationPreview = getSuperAdminAuthorization(profile);

  return (
    <div className="profile-page">
      <div className="profile-heading">
        <h1>Profile Settings</h1>
        <p>Manage your Super Admin account information and profile picture.</p>
      </div>
      <form className="profile-panel" onSubmit={saveProfile}>
        <div className="profile-photo-area">
          <div className="profile-avatar">
            {profile.photo ? <img src={profile.photo} alt="Super Admin profile" /> : <UserRound size={38} />}
          </div>
          <div className="profile-photo-details">
            <strong>Profile Picture</strong>
            <p>Upload a JPG, PNG or WebP image (maximum 2 MB).</p>
            <div className="profile-photo-actions">
              <label className="profile-upload">
                <Camera size={15} />
                {profile.photo ? "Change Picture" : "Upload Picture"}
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhoto} />
              </label>
              {profile.photo && (
                <button type="button" className="profile-remove" onClick={removePhoto}>
                  <Trash2 size={15} />
                  Remove Photo
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="profile-fields">
          <label>
            First Name
            <input required value={profile.firstName} onChange={(event) => update("firstName", event.target.value)} />
          </label>
          <label>
            Last Name
            <input required value={profile.lastName} onChange={(event) => update("lastName", event.target.value)} />
          </label>
          <label>
            Email Address
            <input required type="email" value={profile.email} onChange={(event) => update("email", event.target.value)} />
          </label>
          <label>
            Phone Number
            <input type="tel" value={profile.phone} onChange={(event) => update("phone", event.target.value)} placeholder="Enter phone number" />
          </label>
          <label className="profile-full">
            Designation
            <input value={profile.designation} onChange={(event) => update("designation", event.target.value)} />
          </label>
        </div>
        <section className="profile-signature-section" aria-labelledby="digital-signature-heading">
          <div className="profile-signature-heading">
            <div>
              <h2 id="digital-signature-heading">Digital Signature</h2>
              <p>Create or upload a visual signature for Super Admin authorization on downloaded documents.</p>
            </div>
            <span className={`profile-signature-status ${savedSignature ? "configured" : "not-configured"}`}>
              {savedSignature ? "Configured" : "Not Configured"}
            </span>
          </div>
          <div className="profile-signature-content">
            <div className="profile-signature-preview">
              <span>Signature preview</span>
              <div className="profile-signature-canvas-wrap">
                <canvas
                  ref={signatureCanvasRef}
                  width="720"
                  height="180"
                  onPointerDown={beginSignature}
                  onPointerMove={drawSignature}
                  onPointerUp={finishSignature}
                  onPointerCancel={finishSignature}
                  onPointerLeave={finishSignature}
                  aria-label="Draw your digital signature"
                />
                {!profile.signature && <small>Draw your signature here</small>}
              </div>
              <p>Visual signature only. It is not a cryptographically verified digital signature.</p>
              {profile.signature !== savedSignature && <p className="profile-signature-unsaved">Signature changes are not saved yet.</p>}
            </div>
            <div className="profile-signature-actions">
              <label className="profile-signature-text-label">
                Type a signature
                <input
                  type="text"
                  value={signatureText}
                  onChange={(event) => setSignatureText(event.target.value)}
                  placeholder="A. Sharma (example)"
                  aria-label="Text to render as a signature"
                />
              </label>
              <button type="button" className="profile-signature-secondary" onClick={createTypedSignature}>
                <PenLine size={15} />
                Create Signature Preview
              </button>
              <label className="profile-upload">
                <Upload size={15} />
                Upload Signature
                <input type="file" accept="image/jpeg,image/png" onChange={handleSignatureUpload} />
              </label>
              <button type="button" className="profile-remove" onClick={clearSignature} disabled={!profile.signature}>
                <Eraser size={15} />
                Clear Signature
              </button>
              <button type="button" className="profile-signature-secondary" onClick={() => setPreviewOpen(true)}>
                <Eye size={15} />
                Preview Authorization
              </button>
              <button type="button" className="profile-save profile-signature-save" onClick={saveSignature}>
                <Save size={15} />
                Save Signature
              </button>
            </div>
          </div>
        </section>
        <div className="profile-footer">
          <div>
            {saved && <span>Profile updated successfully.</span>}
            {error && <span className="profile-error">{error}</span>}
          </div>
          <button className="profile-save" type="submit">
            <Save size={16} />
            Save Profile
          </button>
        </div>
        {previewOpen && (
          <div className="profile-authorization-overlay" onClick={() => setPreviewOpen(false)}>
            <section
              className="profile-authorization-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="authorization-preview-title"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="profile-authorization-heading">
                <div>
                  <h2 id="authorization-preview-title">Authorization Preview</h2>
                  <p>This is how the authorization section appears in downloaded reports.</p>
                </div>
                <button type="button" aria-label="Close preview" onClick={() => setPreviewOpen(false)}>
                  <X size={18} />
                </button>
              </div>
              {authorizationPreview.configured ? (
                <div className="profile-authorization-sheet">
                  <strong>Authorized by: {authorizationPreview.name}</strong>
                  <span>Designation: {authorizationPreview.designation}</span>
                  <img src={authorizationPreview.signature} alt="Configured digital signature" />
                  <span>Authorization Date: {authorizationPreview.date}</span>
                </div>
              ) : (
                <p className="profile-authorization-missing">
                  No signature is configured. Create and save your signature in Profile before downloading authorized files.
                </p>
              )}
            </section>
          </div>
        )}
      </form>
    </div>
  );
}

const DEFAULT_SECURITY = {
  passwordLength: 12,
  sessionTimeout: 30,
  maxAttempts: 5,
  mfa: false,
  loginAlerts: true,
  auditLogging: true
};

function SecurityPreferences() {
  const [security, setSecurity] = useState(() => ({
    ...DEFAULT_SECURITY,
    ...readSaved("superAdminSecurityPreferences", {})
  }));
  const [message, setMessage] = useState("");

  const update = (key, value) => {
    setSecurity((previous) => ({ ...previous, [key]: value }));
    setMessage("");
  };

  const saveSecurity = async (event) => {
    event.preventDefault();
    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:")) {
      try {
        await apiClient.put("/v1/settings/me", { settings: { superAdminSecurityPreferences: security } });
      } catch (error) {
        setMessage(error?.message || "Unable to save security preferences to the backend.");
        return;
      }
    }

    try {
      localStorage.setItem(
        "superAdminSecurityPreferences",
        JSON.stringify(security)
      );
      setMessage("Security preferences saved successfully.");
      notifySaveSuccess("Security preferences saved successfully.");
    } catch {
      setMessage("Unable to save security preferences.");
    }
  };

  return (
    <form className="st-panel" onSubmit={saveSecurity}>
      <div className="st-panel-header">
        <div>
          <h2>Security Preferences</h2>
          <p>Manage platform security configuration.</p>
        </div>
      </div>

      <div className="st-field-grid">
        <label>
          Minimum Password Length
          <select
            value={security.passwordLength}
            onChange={(event) =>
              update("passwordLength", Number(event.target.value))
            }
          >
            <option value={8}>8 Characters</option>
            <option value={10}>10 Characters</option>
            <option value={12}>12 Characters</option>
            <option value={16}>16 Characters</option>
          </select>
        </label>

        <label>
          Session Timeout
          <select
            value={security.sessionTimeout}
            onChange={(event) =>
              update("sessionTimeout", Number(event.target.value))
            }
          >
            <option value={15}>15 Minutes</option>
            <option value={30}>30 Minutes</option>
            <option value={60}>60 Minutes</option>
            <option value={120}>120 Minutes</option>
          </select>
        </label>

        <label>
          Maximum Failed Login Attempts
          <select
            value={security.maxAttempts}
            onChange={(event) =>
              update("maxAttempts", Number(event.target.value))
            }
          >
            <option value={3}>3 Attempts</option>
            <option value={5}>5 Attempts</option>
            <option value={10}>10 Attempts</option>
          </select>
        </label>
      </div>

      {[
        ["mfa", "Multi-Factor Authentication"],
        ["loginAlerts", "Login Alerts"],
        ["auditLogging", "Audit Logging"]
      ].map(([key, title]) => (
        <label className="st-toggle-row" key={key}>
          <span>
            <strong>{title}</strong>
            <small>Enable or disable {title.toLowerCase()} preference.</small>
          </span>

          <input
            type="checkbox"
            checked={security[key]}
            onChange={(event) =>
              update(key, event.target.checked)
            }
          />
        </label>
      ))}

      <div className="st-form-footer">
        {message && <span className="st-feedback" role="status">{message}</span>}

        <button className="st-primary" type="submit">
          <Save size={16} />
          Save Preferences
        </button>
      </div>
    </form>
  );
}

const TABS = [
  { id: "general", label: "General Settings", icon: SettingsIcon },
  { id: "profile", label: "Profile Settings", icon: UserRound },
  { id: "security", label: "Security Preferences", icon: LockKeyhole }
];

export default function Settings() {
  const [searchParams] = useSearchParams();
  const initialTab =
    searchParams.get("tab") || "general";

  const [activeTab, setActiveTab] = useState(
    TABS.some((tab) => tab.id === initialTab)
      ? initialTab
      : "general"
  );

  useEffect(() => {
    const requestedTab = searchParams.get("tab") || "general";
    if (TABS.some((tab) => tab.id === requestedTab)) {
      setActiveTab(requestedTab);
      return;
    }

    setActiveTab("general");
    if (requestedTab === "roles") {
      window.history.replaceState(null, "", "/super-admin/settings");
    }
  }, [searchParams]);

  const changeTab = (tab) => {
    setActiveTab(tab);

    const url =
      tab === "general"
        ? "/super-admin/settings"
        : `/super-admin/settings?tab=${tab}`;

    window.history.replaceState(null, "", url);
  };

  return (
    <div className="st-page">
      <div className="st-heading" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px", flexWrap: "wrap" }}>
        <div>
          <p>
            Manage platform configuration, profile settings and security.
          </p>
        </div>
        <ThemeToggleButton />
      </div>

      <div className="st-tabs">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`st-tab sa-pill-kpi ${activeTab === id ? "active" : ""}`}
            onClick={() => changeTab(id)}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </div>

      {activeTab === "general" && <GeneralSettings />}
      {activeTab === "profile" && <ProfileSettings />}
      {activeTab === "security" && <SecurityPreferences />}
    </div>
  );
}
