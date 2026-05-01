# Pi Dashboard

A Raspberry Pi-friendly dashboard app with a Flask backend and React (Vite) frontend.

## What it includes

- Habit tracking with optional Google Sheets sync
- Weather, market, and system health widgets
- Microsoft calendar integration (OAuth / Graph API)
- Canvas LMS assignments integration

## Project structure

- `backend/app.py` - Flask API and integration logic
- `backend/.env.example` - required environment variable template
- `frontend/` - React UI built with Vite

## Prerequisites

- Python 3.10+ (3.12 recommended)
- Node.js 18+ and npm

## 1) Backend setup

From repo root:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install flask flask-cors requests gspread yfinance msal psutil oauth2client
```

Create your local env file from the template (do not commit it):

```bash
cp backend/.env.example backend/.env
```

Set values in `backend/.env`:

- `MS_GRAPH_CLIENT_ID`
- `MS_GRAPH_CLIENT_SECRET`
- `MS_GRAPH_TOKEN_FILE`
- `CANVAS_API_URL`
- `CANVAS_API_TOKEN`
- `GOOGLE_CREDENTIALS_FILE`
- `FLASK_SECRET_KEY`
- `ALLOW_INSECURE_OAUTH` (`true` only for local HTTP OAuth testing)

Then export env vars before running, for example:

```bash
set -a
source backend/.env
set +a
```

Run backend:

```bash
python backend/app.py
```

Backend runs on `http://localhost:5000`.

## 2) Frontend setup

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Frontend runs on `http://localhost:5173` by default.

## Production build (frontend)

```bash
cd frontend
npm run build
```

## Security notes

- Never commit `.env`, credentials, tokens, or key files.
- Keep `ALLOW_INSECURE_OAUTH=false` outside local development.
- Rotate credentials immediately if they were ever exposed.
