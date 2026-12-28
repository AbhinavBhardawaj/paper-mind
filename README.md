# PaperMind

## Research Trend Intelligence Platform

PaperMind helps researchers quickly understand the evolution of a research field by automatically discovering topics, measuring their growth, forecasting future trends, and identifying emerging research opportunities from real-time arXiv data.

Instead of manually reading hundreds of papers or relying on generic AI summaries, PaperPulse provides data-driven insights into:

* Which topics are growing rapidly
* Which topics are losing momentum
* Which areas are gaining citation impact
* What research gaps may exist
* Which topics are likely to dominate in the future

---

## Problem Statement

Researchers entering a new domain often face information overload. Thousands of papers are published every month, making it difficult to identify:

* Emerging research directions
* Declining areas of interest
* High-impact topics
* Unexplored research opportunities

Existing tools primarily focus on paper search and summarization, but they rarely answer:

> Which ideas are gaining momentum and where should researchers focus next?

PaperPulse addresses this challenge through topic discovery, trend analysis, forecasting, and citation-aware momentum scoring.

---

## Features

### Real-Time Paper Collection

* Fetches latest papers directly from arXiv
* Supports custom research queries
* Processes titles, abstracts, authors, and publication dates

### Topic Discovery

* Uses BERTopic for unsupervised topic modeling
* Groups papers into meaningful research themes
* Generates topic-specific keywords

### Trend Analysis

* Computes topic growth using TF-IDF based scoring
* Measures publication velocity across time windows
* Classifies topics as:

  * Rising ↑
  * Stable →
  * Declining ↓

### Citation-Aware Momentum

* Retrieves citation statistics using Semantic Scholar
* Calculates citation velocity
* Combines publication growth and citation growth into a unified momentum score

### Forecasting

* Predicts future topic growth using regression-based forecasting
* Estimates topic performance over the next 12 months

### Research Gap Identification

* Highlights rapidly accelerating topics
* Provides structured inputs for LLM-powered research gap analysis

### Interactive Dashboard

* Dynamic frontend visualization
* Topic cards
* Trend graphs
* Forecast charts
* Momentum indicators
* Research insights

---

## System Architecture

```text
                 ┌──────────────────┐
                 │     User Query   │
                 └─────────┬────────┘
                           │
                           ▼
                 ┌──────────────────┐
                 │   arXiv API      │
                 └─────────┬────────┘
                           │
                           ▼
                 ┌──────────────────┐
                 │ Paper Collection │
                 └─────────┬────────┘
                           │
                           ▼
                 ┌──────────────────┐
                 │   BERTopic ML    │
                 └─────────┬────────┘
                           │
          ┌────────────────┼────────────────┐
          ▼                ▼                ▼
 ┌─────────────┐ ┌─────────────┐ ┌─────────────┐
 │ TF-IDF      │ │ Citations   │ │ Forecasting │
 │ Scoring     │ │ Analysis    │ │ Engine      │
 └──────┬──────┘ └──────┬──────┘ └──────┬──────┘
        ▼               ▼               ▼
 ┌─────────────────────────────────────────┐
 │ Velocity & Momentum Analysis            │
 └─────────────────────────────────────────┘
                      │
                      ▼
         ┌────────────────────────┐
         │ Interactive Dashboard  │
         └────────────────────────┘
```

---

## Tech Stack

### Backend

* Python
* FastAPI
* Pandas
* NumPy
* Scikit-Learn

### Machine Learning

* BERTopic
* Sentence Transformers
* UMAP
* HDBSCAN
* TF-IDF Vectorization
* Linear Regression

### Data Sources

* arXiv API
* Semantic Scholar API

### Frontend

* React
* Tailwind CSS
* Modern Dashboard UI

---

## Project Structure

```text
paperpulse/

├── backend/
│   ├── api.py
│   ├── data_fetch.py
│   ├── citation_fetch.py
│   ├── time_windows.py
│   ├── tfidf_scoring.py
│   ├── velocity.py
│   ├── citation_velocity.py
│   ├── momentum.py
│   ├── forecasting.py
│   ├── trend_analysis.py
│   └── pipeline.py
│
├── ml/
│   ├── topic_modeling.py
│   └── gap_analysis.py
│
├── frontend/
│   └── src/
│
├── tests/
│
├── requirements.txt
├── README.md
└── .env
```

---

## Installation

### Clone Repository

```bash
git clone https://github.com/your-username/paperpulse.git

cd paperpulse
```

### Create Virtual Environment

```bash
python -m venv .venv
```

### Activate Environment

Mac/Linux:

```bash
source .venv/bin/activate
```

Windows:

```bash
.venv\Scripts\activate
```

### Install Dependencies

```bash
pip install -r requirements.txt
```

---

## Environment Variables

Create a `.env` file:

```env
GEMINI_API_KEY=your_api_key
```

---

## Running Backend

```bash
uvicorn backend.api:app --reload --host 0.0.0.0 --port 8000
```

Health Check:

```bash
curl http://localhost:8000/health
```

Expected Response:

```json
{
  "status": "ok"
}
```

---

## Running Frontend

```bash
cd frontend

npm install

npm run dev
```

---

## API Endpoint

### Generate Research Insights

```http
POST /api/pipeline
```

Request:

```json
{
  "query": "federated learning"
}
```

Response:

```json
{
  "papers": [],
  "topic_map": {},
  "velocity": [],
  "citation_velocity": [],
  "momentum": [],
  "forecast": [],
  "top_accelerating": []
}
```

---

## Example Use Cases

### Researchers

* Explore new research domains
* Track emerging trends
* Identify research opportunities

### Students

* Understand rapidly evolving fields
* Select project ideas
* Discover research directions

### Research Labs

* Monitor field evolution
* Detect high-impact topics
* Analyze community momentum

### Industry R&D Teams

* Track technological shifts
* Discover promising research areas
* Guide innovation strategy

---

## Future Improvements

* Multi-year trend forecasting
* Citation network visualization
* Interactive topic evolution graphs
* Personalized research recommendations
* Cross-domain topic comparison
* Automated literature reviews
* Research gap scoring engine

---

## Team

Built with the goal of transforming raw research papers into actionable research intelligence.

PaperPulse helps researchers move from:

**"What papers exist?"**

to

**"Where is the field heading next?"**

## Accounts and setup

People sign in with an email and password, with Google, or both. Accounts are stored in PostgreSQL when `DATABASE_URL` is set, and otherwise in a local file at `data/papermind.db`. Tables are created automatically on first start. Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env.local`, then restart both servers.

Google sign-in is optional. In Google Cloud Console, create an OAuth client ID of type **Web application** and add each website address to **Authorized JavaScript origins** (for local development, both `http://localhost:5173` and `http://localhost`). Put the same client ID in `GOOGLE_CLIENT_ID` (backend) and `VITE_GOOGLE_CLIENT_ID` (frontend). If someone uses Google with an email that already has a password account, the accounts are joined and the old password is removed, because that email was never verified. They can add a new password in Settings.

Password reset emails are not set up. To reset a password, run `python -m backend.reset_password EMAIL` on the server.

From the repository root, install and run the backend with `backend\venv\Scripts\python.exe -m pip install -r requirements.txt` and `backend\venv\Scripts\python.exe -m uvicorn backend.api:app --reload --port 8000`. If you have not created `backend\venv` yet, make it with `py -m venv backend\venv` first. In a second terminal, run `cd frontend`, `npm install`, then `npm run dev -- --force` after dependency changes.

Passwords are stored as salted scrypt hashes, and sessions last seven days. `/health` is public and `/api/pipeline` requires sign-in. CORS controls which browser origins may read responses; CORS is not authentication. New uncached analyses are limited to 10 per user per UTC day, counted in the database. Research gaps use Gemini tokens, so they are generated only when someone selects **Find research gaps** (`POST /api/research-gaps`), up to 10 times per user per day.

To run the account tests on PostgreSQL as well, set `TEST_DATABASE_URL` to an empty throwaway database. Its tables are dropped.

## Deploying

The database runs on Neon, the API on Google Cloud Run and the website on Render. All three have free allowances. Push the code to GitHub first.

**1. Database (Neon).** Create a project in the Singapore region and copy its connection string (`postgresql://...`). The API creates its tables on first start.

**2. API (Cloud Run).** Set a budget alert under Billing first, because use beyond the free allowance is charged. On the Cloud Run page:

1. Select **Connect repository**, choose this GitHub repository and branch, set **Build Type** to **Dockerfile** and leave the location as `/Dockerfile`.
2. Region: `asia-south1` (Mumbai). Authentication: allow public access. The API checks sign-in itself.
3. Billing: request-based. Memory: **2 GiB**. CPU: 1. Minimum instances: 0. Maximum instances: **1**, because running searches are tracked in memory. Turn on startup CPU boost. Keep the 300 second request timeout.
4. Add the variables `DATABASE_URL`, `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID` and `ALLOWED_ORIGINS`. `ALLOWED_ORIGINS` is the website's address from step 3; correct it once you know it.

Opening `/health` on the new address should show `{"status":"ok"}`.

**3. Website (Render).** Choose **New > Blueprint** and select the repository. Set `VITE_API_URL` to the Cloud Run address and `VITE_GOOGLE_CLIENT_ID` to your client ID. Rebuild the site whenever a `VITE_` variable changes.

**4. Connect them.** Put the website's address in `ALLOWED_ORIGINS` on Cloud Run, and in **Authorized JavaScript origins** in Google Cloud Console. Addresses start with `https://` and have no trailing slash.

To reset a user's password, run `backend.reset_password` on your own computer with `DATABASE_URL` set to the Neon connection string.

To try the container locally: `podman build --format docker -t papermind-api .` and then `podman run --env-file backend/.env -p 8080:8080 papermind-api`.
