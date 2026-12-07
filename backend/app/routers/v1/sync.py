"""Live synchronization revision and SSE endpoints for real-time cross-dashboard updates."""

from __future__ import annotations

import asyncio
import json

from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse

from app.core.live_sync import live_sync_broker

router = APIRouter(prefix="/sync", tags=["Live Sync"])


@router.get("/revision")
def get_sync_revision():
    """Return current monotonic revision counters per domain topic."""
    return {"success": True, **live_sync_broker.snapshot()}


@router.get("/events")
async def stream_sync_events(request: Request):
    """Server-Sent Events stream emitting lightweight topic revision notices."""
    loop = asyncio.get_running_loop()
    queue = live_sync_broker.subscribe(loop)

    async def event_generator():
        try:
            initial = json.dumps(live_sync_broker.snapshot())
            yield f"event: sync\ndata: {initial}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    data = await asyncio.wait_for(queue.get(), timeout=20.0)
                    yield f"event: sync\ndata: {data}\n\n"
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            live_sync_broker.unsubscribe(loop, queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )

