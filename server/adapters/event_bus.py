"""
Carry vizuallib's turn events from the worker thread to the SSE response.

`Orchestrator.process()` is synchronous and blocking, so a chat turn runs on a
worker thread via `asyncio.to_thread` while the event loop stays free to write
the response. That thread boundary is the whole problem this module solves.

vizuallib's own reference host used a ContextVar-scoped `asyncio.Queue`, which
works only while producer and consumer share a thread. Here they do not: an
`asyncio.Queue` is not thread-safe, and `put_nowait` from another thread can
drop a wakeup and hang the reader. So the sink hands every event back to the
loop with `call_soon_threadsafe`, which is the supported way across that line.

ContextVars themselves *do* cross `asyncio.to_thread` -- it copies the context
into the worker -- so binding the sink before the call is enough for the layers
running inside to find it.
"""

import asyncio
import logging
from typing import Any, AsyncIterator, Dict, List, Optional

logger = logging.getLogger(__name__)

#: Pushed by close() to tell the consumer no more events are coming. An object()
#: rather than None, so a genuine falsy payload could never be mistaken for it.
_SENTINEL = object()


class LogRecorder:
    """Keeps a trimmed copy of a turn's events so they can be replayed later.

    Token events are the reason this is not simply `list(events)`: a turn emits
    hundreds of them, one per chunk, and storing each separately would bloat the
    record for no benefit. Consecutive tokens from one agent are folded
    together, exactly as the browser folds them for display, so a replayed log
    renders identically to the live one.
    """

    #: Token runs are joined, but one agent monologuing forever should not
    #: produce an unbounded string.
    MAX_ENTRY_CHARS = 20_000

    def __init__(self) -> None:
        self.entries: List[Dict[str, Any]] = []

    def record(self, event: Dict[str, Any]) -> None:
        if event.get("type") == "token":
            last = self.entries[-1] if self.entries else None
            if (
                last is not None
                and last.get("type") == "token"
                and last.get("agent") == event.get("agent")
                and len(last.get("content", "")) < self.MAX_ENTRY_CHARS
            ):
                last["content"] = last.get("content", "") + event.get("content", "")
                return
        self.entries.append(dict(event))


class QueueSink:
    """A vizuallib EventSink that republishes onto the running event loop.

    Duck-typed against `vizuallib.events.EventSink` rather than subclassing it,
    so this module does not need to import vizuallib at all.
    """

    def __init__(self, loop: Optional[asyncio.AbstractEventLoop] = None):
        self._loop = loop or asyncio.get_running_loop()
        self._queue: asyncio.Queue = asyncio.Queue()
        self._closed = False
        # Recorded on the way in rather than by the consumer, so a browser that
        # closes the connection mid-turn does not also lose the turn's log. The
        # orchestrator thread is effectively the only writer and list.append is
        # atomic under the GIL, so no lock is warranted.
        self.recorder = LogRecorder()

    # -- producer side (worker thread) ---------------------------------

    def emit(self, event: Any) -> None:
        """Called from the orchestrator's thread. Must never raise, ever.

        An exception here would surface inside whichever agent happened to be
        running and could fail a turn that was otherwise about to succeed.
        """
        try:
            payload = event.to_dict() if hasattr(event, "to_dict") else dict(event)
            self.recorder.record(payload)
            self._loop.call_soon_threadsafe(self._queue.put_nowait, payload)
        except RuntimeError:
            # Loop already closed -- the client is gone and nobody is reading.
            # Dropping the event is the correct outcome.
            pass
        except Exception:
            logger.debug("Could not queue event", exc_info=True)

    def emit_raw(self, event_type: str, **fields: Any) -> None:
        """Publish an event the framework did not raise.

        For things only the host knows: waiting on the turn lock, the final
        conversation id, a failure caught above the framework.
        """
        payload = {"type": event_type, "agent": fields.pop("agent", "system")}
        payload.update(fields)
        try:
            self.recorder.record(payload)
            self._queue.put_nowait(payload)
        except Exception:
            logger.debug("Could not queue host event", exc_info=True)

    def close(self) -> None:
        """Signal the end of the turn. Safe to call more than once."""
        if self._closed:
            return
        self._closed = True
        try:
            self._loop.call_soon_threadsafe(self._queue.put_nowait, _SENTINEL)
        except RuntimeError:
            pass

    # -- consumer side (event loop) ------------------------------------

    @property
    def entries(self) -> List[Dict[str, Any]]:
        """Everything published this turn, ready to persist."""
        return self.recorder.entries

    async def drain(self) -> AsyncIterator[Dict[str, Any]]:
        """Yield events until close() is called."""
        while True:
            item = await self._queue.get()
            if item is _SENTINEL:
                return
            yield item
