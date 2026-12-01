
import { useEffect, useRef, useState } from "react";
import { Save, UserRound, Trash2, Camera, PenLine, Upload, Eraser, Eye, X } from "lucide-react";
import "./Profile.css";
import { notifySaveSuccess } from "../../../utils/saveNavigation";
import { useNavigation } from "../../../context/NavigationContext";
import { getSuperAdminAuthorization } from "../../../utils/digitalSignature";

const defaultProfile = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  designation: "Super Admin",
  photo: "",
  signature: ""
};

export default function Profile() {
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
      email: user?.email || ""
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
    setProfile((previous) => ({
      ...previous,
      [key]: value
    }));
    setSaved(false);
    setError("");
  };

  const handlePhoto = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

    if (!allowedTypes.includes(file.type)) {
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
      if (typeof reader.result === "string") {
        update("photo", reader.result);
      }
    };

    reader.onerror = () => {
      setError("Unable to read the selected image.");
    };

    reader.readAsDataURL(file);
    event.target.value = "";
  };

  const removePhoto = () => {
    update("photo", "");
  };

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

  const persistProfile = (nextProfile, successMessage) => {
    const cleaned = {
      ...nextProfile,
      firstName: nextProfile.firstName.trim(),
      lastName: nextProfile.lastName.trim(),
      email: nextProfile.email.trim(),
      phone: nextProfile.phone.trim(),
      designation: nextProfile.designation.trim()
    };

    if (!cleaned.firstName || !cleaned.lastName || !cleaned.email) {
      setError("First name, last name and email are required.");
      return false;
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
      setError(
        "Unable to save profile. Browser storage may be full. Try a smaller photo or signature."
      );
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
            {profile.photo ? (
              <img src={profile.photo} alt="Super Admin profile" />
            ) : (
              <UserRound size={38} />
            )}
          </div>

          <div className="profile-photo-details">
            <strong>Profile Picture</strong>
            <p>Upload a JPG, PNG or WebP image (maximum 2 MB).</p>

            <div className="profile-photo-actions">
              <label className="profile-upload">
                <Camera size={15} />
                {profile.photo ? "Change Picture" : "Upload Picture"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhoto}
                />
              </label>

              {profile.photo && (
                <button
                  type="button"
                  className="profile-remove"
                  onClick={removePhoto}
                >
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
            <input
              required
              value={profile.firstName}
              onChange={(event) =>
                update("firstName", event.target.value)
              }
            />
          </label>

          <label>
            Last Name
            <input
              required
              value={profile.lastName}
              onChange={(event) =>
                update("lastName", event.target.value)
              }
            />
          </label>

          <label>
            Email Address
            <input
              required
              type="email"
              value={profile.email}
              onChange={(event) =>
                update("email", event.target.value)
              }
            />
          </label>

          <label>
            Phone Number
            <input
              type="tel"
              value={profile.phone}
              onChange={(event) =>
                update("phone", event.target.value)
              }
              placeholder="Enter phone number"
            />
          </label>

          <label className="profile-full">
            Designation
            <input
              value={profile.designation}
              onChange={(event) =>
                update("designation", event.target.value)
              }
            />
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
              {profile.signature !== savedSignature && (
                <p className="profile-signature-unsaved">Signature changes are not saved yet.</p>
              )}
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
            {saved && (
              <span>Profile updated successfully.</span>
            )}
            {error && (
              <span className="profile-error">{error}</span>
            )}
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
