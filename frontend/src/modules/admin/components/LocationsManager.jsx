import { useCallback, useEffect, useState } from "react";
import { Building2, Edit3, Eye, Layers, MapPin, Plus, Save, Trash2, Upload, X } from "lucide-react";
import { apiClient, hasBackendSession } from "../../../api/index.js";

const EMPTY_LOCATION = {
  id: "",
  name: "",
  image: "",
  manager: "",
  pincode: "",
  address: "",
  city: "",
  state: "",
  country: "India",
  latitude: "",
  longitude: "",
  status: "Active",
  floors: [],
};

const EMPTY_FLOOR = {
  id: "",
  floorNumber: "",
  name: "",
  capacity: 0,
  department: "",
  notes: "",
};

export function LocationsManager({ onLocationsChange }) {
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingLoc, setEditingLoc] = useState(null);
  const [viewingLoc, setViewingLoc] = useState(null);
  const [floorDraft, setFloorDraft] = useState(null);
  const [floorTargetLocId, setFloorTargetLocId] = useState("");
  const [saving, setSaving] = useState(false);

  const loadLocations = useCallback(async () => {
    if (!hasBackendSession()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await apiClient.get("/v1/organization/locations");
      const list = Array.isArray(res?.data) ? res.data : [];
      setLocations(list);
      onLocationsChange?.(list);
    } catch (err) {
      setError(err?.message || "Unable to load office locations.");
    } finally {
      setLoading(false);
    }
  }, [onLocationsChange]);

  useEffect(() => {
    loadLocations();
  }, [loadLocations]);

  const handleImageUpload = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setEditingLoc((prev) => (prev ? { ...prev, image: String(reader.result || "") } : prev));
    };
    reader.readAsDataURL(file);
  };

  const saveLocation = async (event) => {
    event.preventDefault();
    if (!editingLoc?.name?.trim()) return;
    setSaving(true);
    setError("");
    try {
      const payload = {
        name: editingLoc.name.trim(),
        image: editingLoc.image || "",
        manager: editingLoc.manager || "",
        pincode: editingLoc.pincode || "",
        address: editingLoc.address || "",
        city: editingLoc.city || "",
        state: editingLoc.state || "",
        country: editingLoc.country || "India",
        latitude: editingLoc.latitude !== "" && editingLoc.latitude !== null ? Number(editingLoc.latitude) : null,
        longitude: editingLoc.longitude !== "" && editingLoc.longitude !== null ? Number(editingLoc.longitude) : null,
        status: editingLoc.status || "Active",
      };
      if (editingLoc.id) {
        await apiClient.patch(`/v1/organization/locations/${encodeURIComponent(editingLoc.id)}`, payload);
        setNotice(`Location "${payload.name}" updated.`);
      } else {
        await apiClient.post("/v1/organization/locations", payload);
        setNotice(`Location "${payload.name}" added.`);
      }
      setEditingLoc(null);
      await loadLocations();
    } catch (err) {
      setError(err?.message || "Unable to save location.");
    } finally {
      setSaving(false);
      setTimeout(() => setNotice(""), 3000);
    }
  };

  const deleteLocation = async (loc) => {
    if (!window.confirm(`Delete location "${loc.name}"?`)) return;
    setError("");
    try {
      await apiClient.delete(`/v1/organization/locations/${encodeURIComponent(loc.id)}`);
      if (viewingLoc?.id === loc.id) setViewingLoc(null);
      setNotice(`Location "${loc.name}" deleted.`);
      await loadLocations();
    } catch (err) {
      setError(err?.message || "Unable to delete location.");
    } finally {
      setTimeout(() => setNotice(""), 3000);
    }
  };

  const saveFloor = async (event) => {
    event.preventDefault();
    if (!floorTargetLocId || !floorDraft?.name?.trim()) return;
    setSaving(true);
    setError("");
    try {
      const res = await apiClient.post(`/v1/organization/locations/${encodeURIComponent(floorTargetLocId)}/floors`, {
        id: floorDraft.id || undefined,
        name: floorDraft.name.trim(),
        floorNumber: String(floorDraft.floorNumber || ""),
        capacity: Number(floorDraft.capacity || 0),
        department: floorDraft.department || "",
        notes: floorDraft.notes || "",
      });
      if (res?.data && viewingLoc?.id === floorTargetLocId) {
        setViewingLoc(res.data);
      }
      setFloorDraft(null);
      setFloorTargetLocId("");
      setNotice("Floor saved.");
      await loadLocations();
    } catch (err) {
      setError(err?.message || "Unable to save floor.");
    } finally {
      setSaving(false);
      setTimeout(() => setNotice(""), 3000);
    }
  };

  const deleteFloor = async (locId, floorId) => {
    if (!window.confirm("Delete this floor?")) return;
    try {
      const res = await apiClient.delete(
        `/v1/organization/locations/${encodeURIComponent(locId)}/floors/${encodeURIComponent(floorId)}`
      );
      if (res?.data && viewingLoc?.id === locId) {
        setViewingLoc(res.data);
      }
      await loadLocations();
    } catch (err) {
      setError(err?.message || "Unable to delete floor.");
    }
  };

  return (
    <div className="module-card" style={{ marginTop: 16 }}>
      <div className="module-card-heading">
        <div>
          <h2>Locations &amp; Floors Management</h2>
          <p>Manage office branches, geofencing coordinates, managers, and floor plans.</p>
        </div>
        <button
          type="button"
          className="module-button"
          onClick={() => setEditingLoc({ ...EMPTY_LOCATION })}
        >
          <Plus size={15} />
          Add Location
        </button>
      </div>

      {notice && <div className="module-notice" style={{ marginBottom: 12 }}>{notice}</div>}
      {error && (
        <div style={{ marginBottom: 12, padding: "8px 12px", borderRadius: 8, background: "#fef2f2", color: "#b91c1c", fontSize: 13 }}>
          {error}
        </div>
      )}

      {editingLoc && (
        <form onSubmit={saveLocation} className="module-inline-form" style={{ marginBottom: 16 }}>
          <div className="module-card-heading" style={{ marginBottom: 12 }}>
            <h3>{editingLoc.id ? "Edit Location" : "Add New Location"}</h3>
            <button type="button" className="module-icon-button" onClick={() => setEditingLoc(null)}>
              <X size={16} />
            </button>
          </div>
          <div className="module-form-grid">
            <div className="module-form-field">
              <label>Location Name *</label>
              <input
                required
                className="module-input"
                value={editingLoc.name}
                onChange={(e) => setEditingLoc({ ...editingLoc, name: e.target.value })}
              />
            </div>
            <div className="module-form-field">
              <label>Location Manager</label>
              <input
                className="module-input"
                value={editingLoc.manager}
                onChange={(e) => setEditingLoc({ ...editingLoc, manager: e.target.value })}
              />
            </div>
            <div className="module-form-field">
              <label>PIN Code</label>
              <input
                className="module-input"
                value={editingLoc.pincode}
                onChange={(e) => setEditingLoc({ ...editingLoc, pincode: e.target.value })}
              />
            </div>
            <div className="module-form-field">
              <label>City</label>
              <input
                className="module-input"
                value={editingLoc.city}
                onChange={(e) => setEditingLoc({ ...editingLoc, city: e.target.value })}
              />
            </div>
            <div className="module-form-field">
              <label>State</label>
              <input
                className="module-input"
                value={editingLoc.state}
                onChange={(e) => setEditingLoc({ ...editingLoc, state: e.target.value })}
              />
            </div>
            <div className="module-form-field">
              <label>Country</label>
              <input
                className="module-input"
                value={editingLoc.country}
                onChange={(e) => setEditingLoc({ ...editingLoc, country: e.target.value })}
              />
            </div>
            <div className="module-form-field">
              <label>Latitude (Geofencing)</label>
              <input
                type="number"
                step="any"
                className="module-input"
                value={editingLoc.latitude ?? ""}
                onChange={(e) => setEditingLoc({ ...editingLoc, latitude: e.target.value })}
              />
            </div>
            <div className="module-form-field">
              <label>Longitude (Geofencing)</label>
              <input
                type="number"
                step="any"
                className="module-input"
                value={editingLoc.longitude ?? ""}
                onChange={(e) => setEditingLoc({ ...editingLoc, longitude: e.target.value })}
              />
            </div>
            <div className="module-form-field">
              <label>Status</label>
              <select
                className="module-select"
                value={editingLoc.status}
                onChange={(e) => setEditingLoc({ ...editingLoc, status: e.target.value })}
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
            <div className="module-form-field">
              <label>Location Picture</label>
              <label className="module-button secondary" style={{ cursor: "pointer", width: "fit-content" }}>
                <Upload size={14} />
                Upload Image
                <input type="file" accept="image/*" hidden onChange={handleImageUpload} />
              </label>
            </div>
            <div className="module-form-field full-width">
              <label>Complete Address</label>
              <input
                className="module-input"
                value={editingLoc.address}
                onChange={(e) => setEditingLoc({ ...editingLoc, address: e.target.value })}
              />
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <button type="button" className="module-button secondary" onClick={() => setEditingLoc(null)}>
              Cancel
            </button>
            <button type="submit" className="module-button" disabled={saving}>
              <Save size={15} />
              {saving ? "Saving..." : "Save Location"}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p style={{ fontSize: 13, color: "var(--muted)" }}>Loading locations...</p>
      ) : locations.length === 0 ? (
        <div className="module-empty">No office locations configured yet. Click Add Location to create one.</div>
      ) : (
        <div className="module-table-wrap">
          <table className="module-table">
            <thead>
              <tr>
                <th>Location</th>
                <th>Manager</th>
                <th>City / PIN</th>
                <th>Floors</th>
                <th>Coordinates</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {locations.map((loc) => (
                <tr key={loc.id}>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      {loc.image ? (
                        <img src={loc.image} alt={loc.name} style={{ width: 32, height: 32, borderRadius: 6, objectFit: "cover" }} />
                      ) : (
                        <MapPin size={16} />
                      )}
                      <div>
                        <strong>{loc.name}</strong>
                        {loc.address && <div style={{ fontSize: 12, color: "var(--muted)" }}>{loc.address}</div>}
                      </div>
                    </div>
                  </td>
                  <td>{loc.manager || "—"}</td>
                  <td>{[loc.city, loc.state, loc.pincode].filter(Boolean).join(", ") || "—"}</td>
                  <td>{(loc.floors || []).length} floors</td>
                  <td>
                    {loc.latitude != null && loc.longitude != null
                      ? `${Number(loc.latitude).toFixed(4)}, ${Number(loc.longitude).toFixed(4)}`
                      : "Not set"}
                  </td>
                  <td>
                    <span className={`module-status ${String(loc.status).toLowerCase() === "active" ? "success" : "muted"}`}>
                      {loc.status}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button type="button" className="module-icon-button" title="View location & floors" onClick={() => setViewingLoc(loc)}>
                        <Eye size={15} />
                      </button>
                      <button type="button" className="module-icon-button" title="Edit location" onClick={() => setEditingLoc({ ...loc })}>
                        <Edit3 size={15} />
                      </button>
                      <button
                        type="button"
                        className="module-icon-button"
                        title="Add floor"
                        onClick={() => {
                          setViewingLoc(loc);
                          setFloorTargetLocId(loc.id);
                          setFloorDraft({ ...EMPTY_FLOOR });
                        }}
                      >
                        <Layers size={15} />
                      </button>
                      <button type="button" className="module-icon-button danger" title="Delete location" onClick={() => deleteLocation(loc)}>
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {viewingLoc && (
        <div className="module-card" style={{ marginTop: 14, background: "var(--surface2)" }}>
          <div className="module-card-heading">
            <div>
              <h3>{viewingLoc.name} — Location &amp; Floor Details</h3>
              <p>{[viewingLoc.address, viewingLoc.city, viewingLoc.state, viewingLoc.country, viewingLoc.pincode].filter(Boolean).join(", ") || "Address not specified"}</p>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="module-button"
                onClick={() => {
                  setFloorTargetLocId(viewingLoc.id);
                  setFloorDraft({ ...EMPTY_FLOOR });
                }}
              >
                <Plus size={14} />
                Add Floor
              </button>
              <button type="button" className="module-button secondary" onClick={() => setViewingLoc(null)}>
                Close
              </button>
            </div>
          </div>

          {floorDraft && floorTargetLocId === viewingLoc.id && (
            <form onSubmit={saveFloor} className="module-inline-form" style={{ marginBottom: 12 }}>
              <div className="module-form-grid">
                <div className="module-form-field">
                  <label>Floor Name *</label>
                  <input required className="module-input" value={floorDraft.name} onChange={(e) => setFloorDraft({ ...floorDraft, name: e.target.value })} />
                </div>
                <div className="module-form-field">
                  <label>Floor Number</label>
                  <input className="module-input" value={floorDraft.floorNumber} onChange={(e) => setFloorDraft({ ...floorDraft, floorNumber: e.target.value })} />
                </div>
                <div className="module-form-field">
                  <label>Seating Capacity</label>
                  <input type="number" className="module-input" value={floorDraft.capacity} onChange={(e) => setFloorDraft({ ...floorDraft, capacity: e.target.value })} />
                </div>
                <div className="module-form-field">
                  <label>Department</label>
                  <input className="module-input" value={floorDraft.department} onChange={(e) => setFloorDraft({ ...floorDraft, department: e.target.value })} />
                </div>
                <div className="module-form-field full-width">
                  <label>Notes</label>
                  <input className="module-input" value={floorDraft.notes} onChange={(e) => setFloorDraft({ ...floorDraft, notes: e.target.value })} />
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <button type="button" className="module-button secondary" onClick={() => setFloorDraft(null)}>Cancel</button>
                <button type="submit" className="module-button" disabled={saving}><Save size={14} />Save Floor</button>
              </div>
            </form>
          )}

          {(viewingLoc.floors || []).length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--muted)" }}>No floors added to this location yet.</p>
          ) : (
            <div className="module-table-wrap">
              <table className="module-table">
                <thead>
                  <tr>
                    <th>Floor</th>
                    <th>Floor #</th>
                    <th>Capacity</th>
                    <th>Department</th>
                    <th>Notes</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {viewingLoc.floors.map((fl) => (
                    <tr key={fl.id}>
                      <td><strong>{fl.name}</strong></td>
                      <td>{fl.floorNumber || "—"}</td>
                      <td>{fl.capacity || 0}</td>
                      <td>{fl.department || "—"}</td>
                      <td>{fl.notes || "—"}</td>
                      <td>
                        <button type="button" className="module-icon-button danger" onClick={() => deleteFloor(viewingLoc.id, fl.id)}>
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
