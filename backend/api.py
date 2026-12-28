import asyncio
import hashlib
import json
import logging
import math
import os
import time
from collections import OrderedDict
from datetime import date, datetime, time as datetime_time, timedelta, timezone
from pathlib import Path
from typing import Annotated, Any

try:
    import resource
except ImportError:
    resource = None

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from dotenv import load_dotenv

# Load backend settings regardless of the directory used to launch Uvicorn.
load_dotenv(Path(__file__).resolve().parent / ".env")

from backend import db
from backend.auth import current_user_id, router as auth_router
from backend.data_fetch import ArxivUnavailableError
from backend.pipeline import run_pipeline
from contextlib import asynccontextmanager
from ml.gap_analysis import generate_research_gaps
from ml.topic_modeling import warmup

@asynccontextmanager
async def lifespan(app):
    db.init_db()
    asyncio.create_task(asyncio.to_thread(warmup))
    yield

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="PaperMind", lifespan=lifespan)

ALLOWED_ORIGINS = [
    o.strip()
    for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:3000").split(",")
    if o.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

CACHE_TTL = int(os.getenv("CACHE_TTL", 60 * 30))
CACHE_MAX = int(os.getenv("CACHE_MAX", 50))
CACHE: "OrderedDict[str, tuple[Any, float]]" = OrderedDict()
IN_FLIGHT: dict[str, asyncio.Task] = {}
PIPELINE_SLOTS = asyncio.Semaphore(int(os.getenv("MAX_CONCURRENT_PIPELINES", 1)))
DAILY_NEW_ANALYSIS_LIMIT = 10
DAILY_GAPS_LIMIT = 10
GAPS_CACHE_MAX = 200
GAPS_CACHE: "OrderedDict[str, list]" = OrderedDict()
app.include_router(auth_router)


class QueryRequest(BaseModel):
    query: str = Field(..., max_length=200)


Keyword = Annotated[str, Field(max_length=100)]


class GapTopic(BaseModel):
    topic_id: int
    velocity: float | None = None
    keywords: list[Keyword] = Field(..., max_length=10)


class GapPaper(BaseModel):
    topic_id: int | None = None
    title: str = Field(..., max_length=500)


class GapsRequest(QueryRequest):
    """Sent by the browser so that analyses reopened from the library work too."""
    topics: list[GapTopic] = Field(..., min_length=1, max_length=5)
    papers: list[GapPaper] = Field(..., max_length=500)


def _json_default(o: Any):
    """Handle numpy / pandas / datetime values that json can't serialize."""
    if isinstance(o, (datetime, date)):
        return o.isoformat()
    if hasattr(o, "tolist"):      # numpy arrays
        return o.tolist()
    if hasattr(o, "item"):        # numpy scalars
        return o.item()
    return str(o)


def _sanitize(obj: Any) -> Any:
    """Replace NaN/inf with None so the response is valid JSON."""
    if isinstance(obj, float) and not math.isfinite(obj):
        return None
    if isinstance(obj, dict):
        return {k: _sanitize(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_sanitize(v) for v in obj]
    return obj


def _cache_get(query: str):
    hit = CACHE.get(query)
    if hit and time.time() - hit[1] < CACHE_TTL:
        CACHE.move_to_end(query)
        return hit[0]
    CACHE.pop(query, None)
    return None


def _cache_set(query: str, data: Any):
    CACHE[query] = (data, time.time())
    CACHE.move_to_end(query)
    while len(CACHE) > CACHE_MAX:
        CACHE.popitem(last=False)


async def _compute(query: str):
    async with PIPELINE_SLOTS:  # one heavy job at a time
        start = time.time()
        raw = await asyncio.to_thread(run_pipeline, query)
        data = _sanitize(json.loads(json.dumps(raw, default=_json_default)))
        elapsed = time.time() - start
        peak_mb = (
            resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024
            if resource is not None
            else None
        )
        logger.info(
            "[PIPELINE] done query=%r in %.1fs papers=%d topics=%d peak_rss=%s",
            query,
            elapsed,
            len(data.get("papers", [])),
            len(data.get("topic_map", {})),
            f"{peak_mb:.0f}MB" if peak_mb is not None else "unavailable",
        )
        # only cache results where citation data was fetched successfully
        if "citation_data_unavailable" not in data.get("warnings", []):
            _cache_set(query, data)
        return data, elapsed


@app.get("/health")
def health():
    return {"status": "ok"}


def _next_reset(today: date) -> datetime:
    return datetime.combine(today + timedelta(days=1), datetime_time.min, tzinfo=timezone.utc)


async def _compute_counted(query: str, user_id: str, day: str):
    """Give the analysis back if our side failed. ValueError means the query itself was unusable."""
    try:
        return await _compute(query)
    except ValueError:
        raise
    except Exception:
        await asyncio.to_thread(db.release_analysis, user_id, day)
        raise
    finally:
        IN_FLIGHT.pop(query, None)


@app.get("/api/usage")
def usage(user_id: str = Depends(current_user_id)):
    today = datetime.now(timezone.utc).date()
    used = db.analyses_used(user_id, today.isoformat())
    return {
        "limit": DAILY_NEW_ANALYSIS_LIMIT,
        "used": used,
        "remaining": max(0, DAILY_NEW_ANALYSIS_LIMIT - used),
        "resets_at": _next_reset(today).isoformat(),
    }


@app.post("/api/pipeline")
async def pipeline(request: QueryRequest, user_id: str = Depends(current_user_id)):
    query = request.query.strip().lower()
    if not query:
        raise HTTPException(status_code=400, detail="query is required")

    cached = _cache_get(query)
    if cached is not None:
        return {"cached": True, "data": cached}

    task = IN_FLIGHT.get(query)
    if task is None:
        today = datetime.now(timezone.utc).date()
        day = today.isoformat()
        if not await asyncio.to_thread(db.claim_analysis, user_id, day, DAILY_NEW_ANALYSIS_LIMIT):
            reset_at = _next_reset(today)
            raise HTTPException(
                status_code=429,
                detail=f"Daily limit reached ({DAILY_NEW_ANALYSIS_LIMIT} new analyses). Try again after {reset_at.isoformat()} UTC.",
            )
        task = IN_FLIGHT.get(query)
        if task is None:
            task = asyncio.create_task(_compute_counted(query, user_id, day))
            IN_FLIGHT[query] = task
        else:  # someone started the same query while we were counting
            await asyncio.to_thread(db.release_analysis, user_id, day)

    try:
        data, elapsed = await asyncio.shield(task)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except ArxivUnavailableError:
        raise HTTPException(
            status_code=503,
            detail="arXiv is not responding right now. This did not use one of your daily analyses. Try again in a few minutes.",
        ) from None
    except Exception:
        logger.exception("[PIPELINE] failed query=%r", query)
        raise HTTPException(status_code=500, detail="Pipeline failed. Check server logs.")

    return {"cached": False, "data": data, "elapsed_seconds": elapsed}


@app.post("/api/research-gaps")
async def research_gaps(request: GapsRequest, user_id: str = Depends(current_user_id)):
    """Runs only when someone asks for it, because every new answer costs Gemini tokens."""
    if not os.getenv("GEMINI_API_KEY"):
        raise HTTPException(status_code=503, detail="Research gaps are not set up on this server.")

    key = hashlib.sha256(request.model_dump_json().encode()).hexdigest()
    if key in GAPS_CACHE:
        GAPS_CACHE.move_to_end(key)
        return {"research_gaps": GAPS_CACHE[key]}

    day = datetime.now(timezone.utc).date().isoformat()
    counter = f"gaps:{user_id}"  # counted apart from analyses
    if not await asyncio.to_thread(db.claim_analysis, counter, day, DAILY_GAPS_LIMIT):
        raise HTTPException(
            status_code=429,
            detail=f"You have used all {DAILY_GAPS_LIMIT} research gap requests for today. Try again tomorrow.",
        )
    body = request.model_dump()
    try:
        gaps = await asyncio.to_thread(
            generate_research_gaps, body["topics"], query=body["query"], papers=body["papers"]
        )
    except Exception:
        logger.exception("[GAPS] failed query=%r", request.query)
        await asyncio.to_thread(db.release_analysis, counter, day)
        raise HTTPException(
            status_code=502, detail="Research gaps could not be generated right now. Please try again."
        ) from None
    GAPS_CACHE[key] = gaps
    while len(GAPS_CACHE) > GAPS_CACHE_MAX:
        GAPS_CACHE.popitem(last=False)
    return {"research_gaps": gaps}
