# EvidenceOS
### Financial Fraud Intelligence Network
**Detect the pattern. Trace the money. Reveal the network.**

EvidenceOS is an investigation workspace for financial institutions. It combines transaction-level analysis, account and merchant intelligence, graph-based relationship analysis, explainable risk indicators, and an AI-assisted investigation workflow to help analysts examine suspicious financial activity.

> **Prototype notice:** This repository contains a working fraud-intelligence demo alongside an earlier document-evidence / MSME investigation module. The fraud branch uses a synthetic demonstration dataset. Do not interpret demo alerts, scores, or sample identities as real-world findings.

---

## Why EvidenceOS?

Traditional transaction monitoring often surfaces individual suspicious events. Investigators then need to manually connect accounts, beneficiaries, merchants, devices, and transfers to understand the wider pattern.

EvidenceOS is designed to make that investigation more connected:

- **Branch-level visibility** — monitor accounts, transactions, merchants, alerts, and suspicious clusters.
- **Network investigation** — move from an overview to a focused account, cluster, or transaction path.
- **Risk indicators** — combine deterministic detection logic and behavioural signals into reviewable risk scores.
- **Evidence-led alerts** — inspect the transactions and relationships behind an alert rather than relying on a score alone.
- **Investigation workflow** — create cases, record notes, update alert status, and examine remediation scenarios.
- **AI investigation copilot** — ask questions about a case and receive assistance grounded in the available investigation context.

## Core capabilities

| Module | What it does |
|---|---|
| Branch overview | Presents branch-level KPIs, activity summaries, risk distribution, alerts, and simulation state |
| Transaction network | Builds filtered graph views for branch, account, cluster, and transaction-path investigation |
| Account investigation | Shows account details and connected financial activity |
| Merchant intelligence | Surfaces merchant profiles, settlement relationships, and risk indicators |
| Fraud alerts | Lists alerts and supports investigator status updates |
| Investigation cases | Creates cases, links relevant entities, tracks status, and stores analyst notes |
| Fraud simulation lab | Runs isolated demo scenarios and allows the simulation state to be reset |
| Evaluation & metrics | Exposes the demo engine's evaluation report |
| Investigation copilot | Uses Google Gemini to assist with questions about an investigation |
| Evidence documents | Retains the earlier document-intake, classification, reconciliation, and evidence-graph workflows |

### Detection and investigation signals

The demo workflow is structured to help investigate patterns such as:

- Unusual transaction behaviour and sudden changes in account activity
- Potential mule-account relationships and connected account clusters
- Directed transaction cycles and circular-flow indicators
- Transaction splitting or movement across linked accounts
- Merchant and settlement-account relationships
- Device-linked activity where the demo dataset provides device attributes

These are **risk indicators, not proof of fraud**. A high score or graph pattern must be reviewed against the underlying records and relevant context.

## How the system works

```mermaid
flowchart TD
    A[Demo transaction and entity data] --> B[Data preparation and validation]
    B --> C[Feature and relationship analysis]
    C --> D[Fraud indicators and risk scoring]
    C --> E[Transaction network construction]
    D --> F[Alerts and investigation findings]
    E --> F
    F --> G[Investigator dashboard and case workflow]
    G --> H[Gemini investigation copilot]
    G --> I[Evaluation and simulation]
```

The current fraud demo is served by the Node.js / Express application. Its branch-intelligence services generate and analyse the demonstration dataset, while the React frontend presents the results. The server also exposes an optional proxy path for an external Python FastAPI service when configured.

## Technology stack

| Layer | Technologies | Responsibility |
|---|---|---|
| Frontend | React 19, TypeScript, Vite | Interactive investigator interface |
| Styling and interaction | Tailwind CSS, Motion, Lucide React | Layout, visual system, interaction |
| Graph visualisation | Cytoscape.js | Interactive transaction and relationship graphs |
| Charts | Recharts | KPI and evaluation visualisations |
| Application server | Node.js, Express, TypeScript | API routes and application orchestration |
| Data processing | Project-specific TypeScript services | Demo data generation, risk analysis, graph and case workflows |
| AI assistance | Google Gemini via `@google/genai` | Investigation question answering and reasoning assistance |
| Optional backend | Python FastAPI (external service) | Optional delegated processing through the configured proxy |

**Important implementation distinction:** Cytoscape.js renders graphs in the browser. The current repository also contains TypeScript graph and financial-analysis utilities. Do not assume that NetworkX, LightGBM, Isolation Forest, SHAP, Neo4j, or Adaption Labs are active runtime dependencies merely because they may be part of a future architecture plan.

## API surface

The fraud-intelligence API is grouped under `/api/v1/branch`.

| Endpoint | Purpose |
|---|---|
| `GET /api/v1/branch/overview` | Branch KPIs and dashboard data |
| `POST /api/v1/branch/seed` | Initialise or reset the synthetic branch dataset |
| `POST /api/v1/branch/rerun-detection` | Re-run the demo fraud analysis |
| `GET /api/v1/branch/firestore-payload` | Return a payload intended for client-side Firestore batch sync |
| `GET /api/v1/branch/graph` | Retrieve a graph view with filters |
| `GET /api/v1/branch/accounts` | Search and filter accounts |
| `GET /api/v1/branch/accounts/:accountId` | Retrieve account investigation detail |
| `GET /api/v1/branch/transactions/:transactionId` | Inspect a transaction and related entities |
| `GET /api/v1/branch/merchants` | Search merchant intelligence records |
| `GET /api/v1/branch/alerts` | Retrieve alerts and clusters |
| `PATCH /api/v1/branch/alerts/:alertId/status` | Update alert review status |
| `POST /api/v1/branch/cases` | Create an investigation case |
| `PATCH /api/v1/branch/cases/:caseId/status` | Update case status |
| `POST /api/v1/branch/cases/:caseId/notes` | Add an investigator note |
| `POST /api/v1/branch/simulate` | Run a demo simulation scenario |
| `POST /api/v1/branch/simulate/reset` | Reset simulation state |
| `GET /api/v1/branch/evaluation` | Retrieve the evaluation report |
| `POST /api/v1/branch/copilot` | Ask the Gemini-assisted investigation copilot |

Health check: `GET /health` or `GET /api/health`.

## Run locally

### Requirements

- Node.js (LTS recommended)
- npm
- A Google Gemini API key for Gemini-powered features

### 1. Clone the repository

```bash
git clone https://github.com/sakthidharan1524-lgtm/evidence-os-.git
cd evidence-os-
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Copy `.env.example` to `.env` and add your Gemini API key:

```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.1-flash-lite
GEMINI_REASONING_MODEL=gemini-4-hydrogen
DEMO_MODE=true
```

Keep secrets in environment variables. Never commit a real API key.

### 4. Start the application

```bash
npm run dev
```

The Express server starts on port `3000` and runs the Vite development middleware.

### Available scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the application server in development |
| `npm start` | Start the application server |
| `npm run build` | Build the frontend for production |
| `npm run preview` | Preview the Vite production build |
| `npm run lint` | Run the TypeScript no-emit check |

## Demo data and evaluation

The fraud-intelligence workflow includes a synthetic branch dataset and endpoints for seeding, re-running detection, graph inspection, simulation, and evaluation.

For a credible evaluation:

1. Keep synthetic ground-truth labels separate from detection inputs.
2. Report precision, recall, F1, false-positive rate, and PR-AUC where labels support those calculations.
3. Compare detection results against a clearly defined baseline.
4. Report dataset size, class balance, test split, and evaluation method.
5. Measure API and graph-query latency on a stated hardware/runtime configuration.
6. Never present synthetic-demo performance as evidence of production banking performance.

No production accuracy, fraud-loss reduction, or bank deployment claim is made by this repository README.

## Responsible use and security

- Use synthetic or appropriately authorised and anonymised data for development and demonstrations.
- Treat alerts, anomaly scores, and graph patterns as leads for human review—not automated findings of guilt.
- Keep investigator decisions and remediation actions auditable.
- Restrict access to sensitive financial records and protect API credentials.
- Apply data minimisation, retention controls, and role-based access before any real deployment.
- Do not connect this prototype to live payment rails or production banking systems without formal security, privacy, compliance, and operational review.

## Roadmap

- Strengthen reproducible data ingestion and schema validation.
- Document detection rules, feature definitions, and score calibration.
- Add repeatable benchmark datasets and baseline comparisons.
- Expand graph investigation with scalable aggregation and explainable path summaries.
- Harden authentication, authorisation, audit logging, and deployment configuration.
- Evaluate any external model-training optimisation workflow (including Adaption Labs, if integrated) through controlled experiments before claiming model improvements.

## Project status

EvidenceOS is a prototype / hackathon project. The repository includes a fraud-intelligence demo workflow and a separate legacy document-evidence workflow. Some integrations are optional or require environment configuration. Review the source and deployment configuration before treating any feature as production-ready.

---

**EvidenceOS — Detect the pattern. Trace the money. Reveal the network.**
