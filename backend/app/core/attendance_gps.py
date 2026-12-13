"""Shared attendance GPS normalization and persistence helpers."""

from __future__ import annotations

import json
from typing import Any


def _safe_float(val: Any) -> float | None:
    if val is None or isinstance(val, bool):
        return None
    try:
        num = float(val)
        return num if num == num else None  # reject NaN
    except Exception:
        return None


def _safe_int(val: Any) -> int | None:
    if val is None or isinstance(val, bool):
        return None
    try:
        return int(round(float(val)))
    except Exception:
        return None


def parse_json_dict(raw: Any) -> dict[str, Any]:
    if isinstance(raw, dict):
        return dict(raw)
    if not raw or not isinstance(raw, str):
        return {}
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return {}


def normalize_gps_payload(raw: Any) -> dict[str, Any]:
    """Normalize incoming GPS payload from any dashboard into one canonical structure."""
    if not isinstance(raw, dict) or not raw:
        return {}

    lat = _safe_float(raw.get("latitude") if raw.get("latitude") is not None else raw.get("lat"))
    lng = _safe_float(
        raw.get("longitude")
        if raw.get("longitude") is not None
        else (raw.get("lng") if raw.get("lng") is not None else raw.get("lon"))
    )

    label = raw.get("label") or raw.get("address") or raw.get("areaCity") or ""
    address = raw.get("address") or raw.get("label") or raw.get("areaCity") or ""
    if lat is not None and lng is not None and not label:
        label = f"{lat:.4f}, {lng:.4f}"
        address = address or label

    if lat is None and lng is None and not label and not address:
        return {}

    result: dict[str, Any] = dict(raw)
    # Strip container wrapper keys so individual punch snapshots stay clean
    for container_key in ("checkInLocation", "checkOutLocation", "punchInGps", "punchOutGps"):
        result.pop(container_key, None)

    if lat is not None and lng is not None:
        result["latitude"] = lat
        result["longitude"] = lng
        result["lat"] = lat
        result["lng"] = lng
        result["lon"] = lng

    if raw.get("accuracy") is not None:
        acc = _safe_int(raw.get("accuracy"))
        if acc is not None:
            result["accuracy"] = acc

    if label:
        result["label"] = str(label)
    if address:
        result["address"] = str(address)
    if raw.get("areaCity"):
        result["areaCity"] = str(raw["areaCity"])

    geofence = raw.get("geofence") if isinstance(raw.get("geofence"), dict) else None
    in_geofence = raw.get("inGeofence")
    if in_geofence is None and geofence is not None and "isInside" in geofence:
        in_geofence = bool(geofence["isInside"])
    if in_geofence is not None:
        result["inGeofence"] = bool(in_geofence)

    dist = raw.get("distanceMeters")
    if dist is None and geofence is not None:
        dist = geofence.get("distanceMeters")
    if dist is not None:
        d_int = _safe_int(dist)
        if d_int is not None:
            result["distanceMeters"] = d_int

    if raw.get("capturedAt") or raw.get("timestamp"):
        ts = str(raw.get("capturedAt") or raw.get("timestamp"))
        result["capturedAt"] = ts
        result["timestamp"] = ts

    result["shared"] = bool(raw.get("shared", lat is not None and lng is not None))
    result["isSimulated"] = bool(raw.get("isSimulated", False))
    result["source"] = str(
        raw.get("source") or ("simulated_gps" if result["isSimulated"] else "device_gps")
    )
    return result


def resolve_record_locations(record: Any) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    """Extract normalized (check_in_loc, check_out_loc, unified_location) from an AttendanceRecord."""
    legacy_loc = parse_json_dict(getattr(record, "location_json", "{}"))
    stored_in = parse_json_dict(getattr(record, "check_in_location_json", "{}"))
    stored_out = parse_json_dict(getattr(record, "check_out_location_json", "{}"))

    check_in_loc = normalize_gps_payload(
        stored_in or legacy_loc.get("checkInLocation") or legacy_loc.get("punchInGps") or legacy_loc
    )
    check_out_loc = normalize_gps_payload(
        stored_out or legacy_loc.get("checkOutLocation") or legacy_loc.get("punchOutGps")
    )

    unified: dict[str, Any] = {}
    primary = check_in_loc or check_out_loc
    if primary:
        unified.update(primary)
    if check_in_loc:
        unified["checkInLocation"] = check_in_loc
    if check_out_loc:
        unified["checkOutLocation"] = check_out_loc
    return check_in_loc, check_out_loc, unified


def apply_punch_locations(
    record: Any,
    incoming_loc: Any = None,
    *,
    explicit_check_in: Any = None,
    explicit_check_out: Any = None,
    is_check_in: bool = False,
    is_check_out: bool = False,
) -> None:
    """Persist Check-In GPS and Check-Out GPS into dedicated columns while keeping location_json synced."""
    cur_in, cur_out, _ = resolve_record_locations(record)

    loc_dict = incoming_loc if isinstance(incoming_loc, dict) else {}
    nested_in = normalize_gps_payload(
        explicit_check_in or loc_dict.get("checkInLocation") or loc_dict.get("punchInGps")
    )
    nested_out = normalize_gps_payload(
        explicit_check_out or loc_dict.get("checkOutLocation") or loc_dict.get("punchOutGps")
    )
    flat_loc = normalize_gps_payload(loc_dict)

    if nested_in:
        cur_in = nested_in
    elif flat_loc and (is_check_in or (not is_check_out and not cur_in)):
        cur_in = flat_loc

    if nested_out:
        cur_out = nested_out
    elif flat_loc and is_check_out:
        cur_out = flat_loc

    record.check_in_location_json = json.dumps(cur_in) if cur_in else "{}"
    record.check_out_location_json = json.dumps(cur_out) if cur_out else "{}"

    unified: dict[str, Any] = {}
    primary = cur_in or cur_out
    if primary:
        unified.update(primary)
    if cur_in:
        unified["checkInLocation"] = cur_in
    if cur_out:
        unified["checkOutLocation"] = cur_out
    record.location_json = json.dumps(unified)
