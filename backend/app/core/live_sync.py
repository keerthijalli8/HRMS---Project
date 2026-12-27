"""In-process monotonic revision broker and SSE broadcaster for live dashboard updates."""

from __future__ import annotations

import asyncio
import json
import threading
from datetime import datetime, timezone
from typing import Iterable


def infer_topics_from_path(path: str) -> list[str]:
    """Map an API request path to affected frontend dashboard sync topics."""
    p = str(path or "").lower()
    topics: set[str] = {"all", "dashboard"}

    if "/leave" in p:
        topics.update({"leaves", "notifications", "attendance"})
    if "/attendance" in p:
        topics.update({"attendance", "notifications", "shifts"})
    if "/shift" in p:
        topics.update({"shifts", "attendance"})
    if "/employee" in p or "/hrms/" in p or "/access" in p or "/suspensions" in p or "/approval-requests" in p:
        topics.update({"employees", "users", "departments", "notifications"})
    if "/department" in p:
        topics.update({"departments", "employees"})
    if "/task" in p:
        topics.update({"tasks", "notifications"})
    if "/announcement" in p:
        topics.update({"announcements", "notifications"})
    if "/holiday" in p:
        topics.update({"holidays", "attendance"})
    if "/notification" in p:
        topics.update({"notifications"})
    if "/it/" in p or "/asset" in p or "/software" in p:
        topics.update({"it_assets", "audit", "notifications"})
    if "/support" in p or "/ticket" in p:
        topics.update({"tickets", "audit", "notifications"})
    if "/branch" in p:
        topics.update({"branches", "tenants", "organization"})
    if "/audit" in p:
        topics.update({"audit"})
    if "/payroll" in p or "/benefit" in p:
        topics.update({"payroll", "billing"})
    if "/license" in p:
        topics.update({"licensing", "licenses", "tenants", "platform", "billing"})
    if "/billing" in p or "/plan" in p or "/subscription" in p:
        topics.update({"billing", "tenants", "organization", "platform"})
    if "/performance" in p:
        topics.update({"performance"})
    if "/recruitment" in p or "/careers" in p:
        topics.update({"recruitment", "employees"})
    if "/document" in p or "/onboarding" in p or "/offboarding" in p:
        topics.update({"documents", "employees"})
    if "/integration" in p or "/workflow" in p:
        topics.update({"integrations", "workflows", "admin", "it_assets"})
    if "/project" in p or "/meeting" in p or "/timesheet" in p:
        topics.update({"projects", "meetings", "timesheets", "workspace"})
    if "/restriction" in p:
        topics.update({"employees", "restrictions", "attendance"})
    if "/organization" in p or "/platform" in p or "/tenant" in p:
        topics.update({"tenants", "organization", "platform", "users"})
    if "/permission" in p:
        topics.update({"permissions", "settings", "admin"})
    if "/setting" in p or "/admin" in p:
        topics.update({"settings", "admin"})
    if "/state" in p:
        topics.update({"state"})

    return sorted(topics)


class LiveSyncBroker:
    """Thread-safe revision tracker with fan-out to async SSE subscribers."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._revision = 1
        self._topic_revisions: dict[str, int] = {"all": 1}
        self._last_topics: list[str] = []
        self._updated_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        self._subscribers: set[tuple[asyncio.AbstractEventLoop, asyncio.Queue[str]]] = set()

    def snapshot(self) -> dict:
        with self._lock:
            return {
                "revision": self._revision,
                "topics": dict(self._topic_revisions),
                "lastTopics": list(self._last_topics),
                "updatedAt": self._updated_at,
            }

    def bump(self, topics: Iterable[str], path: str = "", method: str = "") -> dict:
        normalized = sorted({str(t).strip().lower() for t in topics if str(t).strip()} | {"all"})
        now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        with self._lock:
            self._revision += 1
            for topic in normalized:
                self._topic_revisions[topic] = self._revision
            self._last_topics = normalized
            self._updated_at = now_iso
            payload = {
                "revision": self._revision,
                "topics": dict(self._topic_revisions),
                "changedTopics": normalized,
                "path": path,
                "method": method,
                "updatedAt": now_iso,
            }
            subscribers = list(self._subscribers)

        encoded = json.dumps(payload)
        for loop, queue in subscribers:
            if loop.is_closed():
                continue
            try:
                loop.call_soon_threadsafe(self._enqueue_latest, queue, encoded)
            except RuntimeError:
                pass
        return payload

    @staticmethod
    def _enqueue_latest(queue: asyncio.Queue[str], encoded: str) -> None:
        if queue.full():
            try:
                queue.get_nowait()
            except asyncio.QueueEmpty:
                pass
        try:
            queue.put_nowait(encoded)
        except asyncio.QueueFull:
            pass

    def subscribe(self, loop: asyncio.AbstractEventLoop) -> asyncio.Queue[str]:
        queue: asyncio.Queue[str] = asyncio.Queue(maxsize=32)
        with self._lock:
            self._subscribers.add((loop, queue))
        return queue

    def unsubscribe(self, loop: asyncio.AbstractEventLoop, queue: asyncio.Queue[str]) -> None:
        with self._lock:
            self._subscribers.discard((loop, queue))


live_sync_broker = LiveSyncBroker()

