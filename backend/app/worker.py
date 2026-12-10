"""Background worker: `python -m app.worker`

Use with JOB_RUNNER=worker so the API only queues jobs. Run as many workers as you like; each job is claimed
atomically in the database. A job whose worker died is re-queued after JOB_TIMEOUT_MINUTES.
"""
from __future__ import annotations

import logging
import signal
import time

from app.core.db import init_db
from app.services import jobs

log = logging.getLogger("arch3d.worker")
_running = True


def _stop(*_):
    global _running
    _running = False
    log.info("Stopping after the current job…")


def main(poll_seconds: float = 2.0) -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    init_db()
    signal.signal(signal.SIGINT, _stop)
    signal.signal(signal.SIGTERM, _stop)
    log.info("Worker started")
    last_sweep = 0.0
    while _running:
        if time.monotonic() - last_sweep > 60:
            if n := jobs.requeue_stale():
                log.warning("Re-queued %s stale job(s)", n)
            last_sweep = time.monotonic()
        worked = False
        for pid in jobs.queued_ids():
            if not _running:
                break
            if action := jobs.claim(pid):
                log.info("Running %s for project %s", action, pid)
                jobs.run_generation(pid, action)
                worked = True
        if not worked:
            time.sleep(poll_seconds)


if __name__ == "__main__":
    main()
