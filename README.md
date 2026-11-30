# AngebotsPilot

AI agent that turns a customer email and a technical drawing into a checked quote for turned and milled parts.
Every value has evidence, prices are computed without a language model, and a human approves before anything is booked.

**Live demo:** https://angebotspilot-295866952622.europe-west1.run.app (no signup, six ready examples; runs on rules and OCR, LLM switched off)

## How it works

```mermaid
flowchart LR
  A[Email + drawing] --> G[guard] --> E[read_email] --> D[read_drawing] --> R[reconcile]
  R -->|contradiction or gap| C{{clarify: human}} --> R
  R -->|wrong process| X[refuse]
  R --> ERP[erp_check via MCP] --> P[price] --> AP{{approve: human}}
  AP -->|change margin| P
  AP -->|approve| B[book in ERP + PDF]
```

| Part | Choice | Why |
|---|---|---|
| Workflow | LangGraph, Postgres checkpointer | Both human pauses survive a restart (tested) |
| Drawing | PDF text layer, RapidOCR, OpenCV | Stated dimensions are checked against the drawn geometry |
| ERP | FastMCP server, read only version at `/mcp/` | Another ERP means replacing `backend/app/erp.py` |
| LLM | Any OpenAI compatible endpoint, optional | May only fill gaps, must quote its source, never sees prices |
| Price | Plain Python | Every line shows its formula and lines add up to the cent |
| Frontend | React, Motion, Three.js | Evidence boxes, live run, 3D part from extracted dimensions |

## Results: 100 synthetic cases, rules and OCR, no LLM

| Metric | Value |
|---|---|
| Silent errors (wrong quote that looks right) | 0 |
| Traps detected (41 cases) | 100 % |
| Solvable cases quoted without asking (59 cases) | 76.3 % |
| All cases exactly as expected | 86 % |

**Limits.** The drawings, the emails and the reader have the same author, which favours high scores. The system has not
been tested on real customer drawings or with real shops. 12 of 14 failures are unusual phrasings such as "ein Dutzend",
which the optional LLM is meant to read; that has only been tested against a stub, not scored with a real model.
Prices, customers and the ERP are fictional.

## Run it

```bash
docker compose up --build        # http://localhost:8088
```

Tests and quality gate:

```bash
cd backend && uv sync && uv run pytest -q && uv run python -X utf8 -m eval.run --gate
```

Deployment: see [DEPLOY.md](DEPLOY.md).
