/**
 * Computes straight-line distance in meters between two GPS coordinates (Haversine formula).
 */
export function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000; // Earth radius in meters
  const toRad = (deg) => (Number(deg) * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Fetches the device's current GPS position.
 */
export function getCurrentGpsPosition(timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("GPS / Location is not supported on this device or browser."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
      },
      (err) => {
        if (err.code === 1) {
          reject(
            new Error(
              "Location permission denied. Please allow location access in your browser to mark attendance.",
            ),
          );
        } else if (err.code === 2) {
          reject(
            new Error("Unable to detect your GPS location. Please enable device location/GPS and try again."),
          );
        } else {
          reject(new Error("Location request timed out. Please try again in an open area."));
        }
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
    );
  });
}

/**
 * Verifies whether the user is currently inside the school's configured attendance geofence.
 * Returns { enabled, allowed, lat, lng, distanceMeters } or throws a clear Error if blocked.
 */
export async function verifySchoolGeofence(policy) {
  if (!policy?.geofenceEnabled) {
    return { enabled: false, allowed: true, distanceMeters: null };
  }
  const schoolLat = Number(policy.schoolLat);
  const schoolLng = Number(policy.schoolLng);
  const radiusMeters = Number(policy.radiusMeters || 150);

  if (
    !Number.isFinite(schoolLat) ||
    !Number.isFinite(schoolLng) ||
    (schoolLat === 0 && schoolLng === 0)
  ) {
    throw new Error(
      "School GPS location is not configured yet. Please contact Admin or Clerk.",
    );
  }

  const pos = await getCurrentGpsPosition();
  const distanceMeters = haversineMeters(pos.lat, pos.lng, schoolLat, schoolLng);

  if (distanceMeters > radiusMeters) {
    throw new Error(
      `Outside school radius! You are ${distanceMeters} m away from school. Attendance can only be marked within ${radiusMeters} m.`,
    );
  }

  return {
    enabled: true,
    allowed: true,
    lat: pos.lat,
    lng: pos.lng,
    distanceMeters,
    accuracy: pos.accuracy,
  };
}
