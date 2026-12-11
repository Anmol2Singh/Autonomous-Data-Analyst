"""FastAPI application entrypoint for Autonomous Data Analyst (ADA)."""

import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.endpoints import DATA_DIR, UPLOADS_DIR, router as v1_router
from app.core.research_lab import ensure_demo_datasets
from app.core.workflows import watch_scheduler_loop


@asynccontextmanager
async def lifespan(app: FastAPI):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    ensure_demo_datasets()
    scheduler_task = asyncio.create_task(watch_scheduler_loop([UPLOADS_DIR, DATA_DIR]))
    try:
        yield
    finally:
        scheduler_task.cancel()
        try:
            await scheduler_task
        except asyncio.CancelledError:
            pass


app = FastAPI(
    title="Autonomous Data Analyst (ADA)",
    description="Multi-Agent Enterprise Intelligence Engine with AST & Sandbox Isolation",
    version="1.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(v1_router)


@app.get("/")
async def root() -> dict[str, str]:
    return {"service": "Autonomous Data Analyst", "docs": "/docs"}
