import { useState } from "react";
import { LocateFixed, MapPin, Pencil, Save, ShieldCheck } from "lucide-react";
import { Button, Field, Panel, StatusBadge } from "./ui/index.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { audit, transaction } from "../database/database.js";
import { sessionFor } from "../services/authService.js";
import { getCurrentGpsPosition } from "../utils/geofence.js";

const RADIUS_PRESETS = [
  [100, "100 m"],
  [200, "200 m"],
  [500, "500 m"],
  [1000, "1 km"],
  [2000, "2 km"],
  [3000, "3 km"],
];

export function StaffGeofencePanel({ db, roleLabel = "Admin" }) {
  const { notify } = useToast();
  const existing = db?.staffAttendancePolicy || {};
  const [enabled, setEnabled] = useState(Boolean(existing.geofenceEnabled));
  const [schoolLat, setSchoolLat] = useState(
    existing.schoolLat != null ? String(existing.schoolLat) : "",
  );
  const [schoolLng, setSchoolLng] = useState(
    existing.schoolLng != null ? String(existing.schoolLng) : "",
  );
  const [radiusMeters, setRadiusMeters] = useState(
    String(existing.radiusMeters || 150),
  );
  const [editing, setEditing] = useState(false);
  const [locBusy, setLocBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);

  const hasSavedCoords =
    existing.schoolLat != null &&
    existing.schoolLng != null &&
    Number.isFinite(Number(existing.schoolLat)) &&
    Number.isFinite(Number(existing.schoolLng));

  async function persistPolicy(nextEnabled, latVal, lngVal, radVal) {
    await transaction((draftDb) => {
      const now = new Date().toISOString();
      const actor = sessionFor(draftDb) || {
        userId: draftDb.currentUserId || "system",
        name: roleLabel,
        role: roleLabel.toLowerCase(),
      };
      const before = structuredClone(draftDb.staffAttendancePolicy || {});
      draftDb.staffAttendancePolicy = {
        scheduledStart: "08:00",
        scheduledEnd: "14:30",
        lateGraceMinutes: 15,
        earlyGraceMinutes: 15,
        ...(draftDb.staffAttendancePolicy || {}),
        geofenceEnabled: Boolean(nextEnabled),
        schoolLat: latVal,
        schoolLng: lngVal,
        radiusMeters: Math.max(10, Math.round(radVal || 150)),
        updatedAt: now,
        updatedBy: roleLabel,
      };
      audit(
        draftDb,
        actor,
        "Updated staff attendance geofence",
        "staffAttendancePolicy",
        "geofence",
        before,
        draftDb.staffAttendancePolicy,
        nextEnabled ? `Radius ${Math.round(radVal || 150)} m` : "Geofence disabled",
      );
    });
  }

  async function handleToggle(nextChecked) {
    setEnabled(nextChecked);
    if (!nextChecked) {
      setEditing(false);
      try {
        await persistPolicy(
          false,
          schoolLat === "" ? null : Number(schoolLat),
          schoolLng === "" ? null : Number(schoolLng),
          Number(radiusMeters || 150),
        );
        notify("Geofence turned OFF. Teachers can mark attendance from anywhere.");
      } catch (err) {
        notify(err.message || "Could not update geofence", true);
      }
      return;
    }
    // Turning ON: if coordinates aren't saved yet, open edit form automatically
    if (!hasSavedCoords) {
      setEditing(true);
    } else {
      try {
        await persistPolicy(
          true,
          Number(schoolLat || existing.schoolLat),
          Number(schoolLng || existing.schoolLng),
          Number(radiusMeters || existing.radiusMeters || 150),
        );
        notify(`Geofence turned ON (${Math.round(Number(radiusMeters || 150))} m radius).`);
      } catch (err) {
        notify(err.message || "Could not enable geofence", true);
      }
    }
  }

  async function useMyLocation() {
    setLocBusy(true);
    try {
      const pos = await getCurrentGpsPosition();
      setSchoolLat(String(pos.lat));
      setSchoolLng(String(pos.lng));
      notify(`Captured location (${pos.lat}, ${pos.lng}) · ±${pos.accuracy} m`);
    } catch (err) {
      notify(err.message || "Could not capture GPS location", true);
    } finally {
      setLocBusy(false);
    }
  }

  async function savePolicy(e) {
    e.preventDefault();
    const lat = schoolLat === "" ? null : Number(schoolLat);
    const lng = schoolLng === "" ? null : Number(schoolLng);
    const rad = Number(radiusMeters || 0);

    if (
      lat == null ||
      lng == null ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      notify("Enter valid school latitude and longitude (or click Use Current Location).", true);
      return;
    }
    if (!Number.isFinite(rad) || rad < 10 || rad > 50000) {
      notify("Allowed radius must be between 10 and 50,000 meters.", true);
      return;
    }

    setSaveBusy(true);
    try {
      await persistPolicy(true, lat, lng, rad);
      setEditing(false);
      notify(`Geofence saved! Teachers must be within ${Math.round(rad)} m of school.`);
    } catch (err) {
      notify(err.message || "Could not save geofence settings", true);
    } finally {
      setSaveBusy(false);
    }
  }

  return (
    <Panel
      title="Teacher Attendance GPS Geofence"
      icon={MapPin}
      action={
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <StatusBadge tone={enabled ? "green" : "neutral"}>
            <ShieldCheck size={13} />
            {enabled ? `ON · ${radiusMeters || 150} m` : "OFF"}
          </StatusBadge>
          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              cursor: "pointer",
              fontSize: 12.5,
              fontWeight: 700,
              color: enabled ? "#15803d" : "var(--muted)",
              userSelect: "none",
            }}
          >
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => handleToggle(e.target.checked)}
              style={{ width: 16, height: 16, cursor: "pointer" }}
            />
            {enabled ? "On" : "Off"}
          </label>
        </div>
      }
    >
      {/* When OFF, show nothing */}
      {!enabled ? null : !editing ? (
        /* When ON & saved (collapsed view) — only summary + Edit button */
        <div
          className="padded"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <div style={{ display: "grid", gap: 2 }}>
            <strong style={{ fontSize: 13.5 }}>
              Radius restriction active ({radiusMeters || 150} m around school)
            </strong>
            <small className="muted">
              {hasSavedCoords
                ? "School GPS location saved. Teachers outside this radius cannot mark attendance."
                : "School GPS location not set yet — click Edit to configure."}
            </small>
          </div>
          <Button icon={Pencil} onClick={() => setEditing(true)}>
            Edit
          </Button>
        </div>
      ) : (
        /* When ON & editing — full coordinates/radius form */
        <form className="padded" onSubmit={savePolicy} style={{ display: "grid", gap: 14 }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: 12,
              alignItems: "end",
            }}
          >
            <Field label="School Latitude">
              <input
                type="number"
                step="any"
                required
                value={schoolLat}
                onChange={(e) => setSchoolLat(e.target.value)}
                placeholder="e.g. 29.098765"
              />
            </Field>
            <Field label="School Longitude">
              <input
                type="number"
                step="any"
                required
                value={schoolLng}
                onChange={(e) => setSchoolLng(e.target.value)}
                placeholder="e.g. 77.265432"
              />
            </Field>
            <Field label="Allowed Radius (meters)">
              <input
                type="number"
                min="10"
                max="50000"
                required
                value={radiusMeters}
                onChange={(e) => setRadiusMeters(e.target.value)}
                placeholder="e.g. 150"
              />
            </Field>
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 8,
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
              <small className="muted" style={{ fontWeight: 600 }}>Quick radius:</small>
              {RADIUS_PRESETS.map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setRadiusMeters(String(m))}
                  style={{
                    padding: "4px 10px",
                    borderRadius: 99,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                    border: Number(radiusMeters) === m ? "1px solid var(--link)" : "1px solid var(--border)",
                    background: Number(radiusMeters) === m ? "rgba(37,99,235,0.1)" : "var(--soft)",
                    color: Number(radiusMeters) === m ? "var(--link)" : "var(--text)",
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <Button
                type="button"
                icon={LocateFixed}
                disabled={locBusy}
                onClick={useMyLocation}
              >
                {locBusy ? "Detecting GPS…" : "Use My Current Location"}
              </Button>
              <Button type="button" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button type="submit" kind="primary" icon={Save} disabled={saveBusy}>
                {saveBusy ? "Saving…" : "Save"}
              </Button>
            </div>
          </div>

          <small className="muted">
            Tip: Stand inside the school campus and click <strong>Use My Current Location</strong> to save exact coordinates automatically.
          </small>
        </form>
      )}
    </Panel>
  );
}

export default StaffGeofencePanel;
