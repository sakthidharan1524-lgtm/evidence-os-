# EvidenceOS
### Financial Fraud Intelligence Network

**Detect the pattern. Trace the money. Reveal the network.**

EvidenceOS is a hackathon prototype for investigating suspicious financial activity across accounts, transactions, merchants, and devices. It combines deterministic transaction-monitoring rules, relationship analysis, explainable heuristic risk scores, an interactive investigation interface, and a Gemini-assisted multi-stage investigation workflow.

> **Prototype and scope notice:** EvidenceOS currently uses a synthetic demonstration dataset. Its primary fraud-detection engine is a TypeScript rule-based engine, not a trained machine-learning fraud classifier. The repository also contains an earlier document-evidence / MSME investigation workflow and an optional Python backend. Features and limitations are described below as they exist in the code; this project does not claim production banking readiness.

---

## Problem

A suspicious transaction viewed in isolation may not reveal the wider pattern. Investigators may need to connect multiple transfers, accounts, merchants, devices, and related events to understand why activity deserves review.

EvidenceOS brings those records into one investigation workflow. It is intended to help an analyst move from a branch-level overview to a suspicious alert, inspect the related entities and transactions, and record an investigation.

## What is implemented

| Capability | Current implementation |
|---|---|
| Synthetic banking data | TypeScript dataset generator creates demo accounts, transactions, merchants, devices, beneficiaries, and planted scenarios. |
| Fraud detection | Deterministic TypeScript rules identify configured patterns such as rapid pass-through activity, circular transfers, transaction splitting, shared-device activity, and merchant settlement anomalies. |
| Risk scores | Heuristic scores are assembled from manually defined feature contributions. They are prioritisation indicators, not calibrated fraud probabilities. |
| Graph investigation | The fraud workflow exposes account and transaction relationships for investigation. Cytoscape.js renders interactive graph views in the frontend. |
| Alerts and cases | Investigators can inspect alerts, update review status, create cases, and add notes. |
| Simulation | Demo scenarios can be applied and reset within the prototype workflow. |
| Evaluation | The application exposes an evaluation report that compares rule-engine outputs with synthetic ground-truth labels. |
| AI-assisted investigation | A sequential multi-stage Gemini workflow analyses retrieved context and produces investigation assistance. |
| Evidence validation | A deterministic validator checks whether cited identifiers exist in the available EvidenceOS registry and strips invalid references. |

### Detection patterns in the synthetic demo

The rule engine contains logic for patterns including:

- Potential mule-account funnels and rapid pass-through transfers
- Directed circular transaction flows
- Repeated transfers near a configured threshold
- Account activity associated with device changes or shared devices
- High-value merchant settlement bursts and reversal patterns

These patterns are **investigation signals, not proof of fraud**. The thresholds and conditions are implementation choices in the demo and should not be interpreted as universal banking rules.

## AI and machine-learning status — read before evaluating

EvidenceOS uses AI assistance, but the fraud-detection engine and the investigation agents have different responsibilities.

### Fraud detection

The primary fraud engine in `shared/fraudDetectionEngine.ts` is deterministic TypeScript logic. It applies predefined conditions and manually assigned feature contributions to produce alerts and heuristic risk scores.

**The current repository does not implement a trained Isolation Forest or LightGBM fraud model.** It does not include a demonstrated model-training pipeline, an independently held-out temporal test set, or validated production model metrics. Do not describe the current detector as a trained ML classifier.

### Gemini investigation workflow

The repository contains a sequential multi-stage investigation orchestrator with these roles:

1. **Evidence Graph Analyst** — retrieves relevant nodes, relationships, and records from the available investigation context.
2. **Intelligence Analyst** — analyses patterns and observations from retrieved context.
3. **Investigation Reasoner** — develops investigation findings and supporting paths.
4. **Verification Validator** — checks cited identifiers against the registered EvidenceOS identifiers and rejects some unsupported or overstated claims.
5. **Recommendation Strategist** — produces suggested investigative next steps.

This is an AI-assisted investigation workflow, not five independently trained AI models. The validator's identifier checks establish that a referenced ID exists; they do not by themselves prove that the referenced source semantically supports every claim. Confidence values generated by the workflow should not be treated as statistically calibrated probabilities.

### Adaption Labs

Adaption Labs is not represented as an active runtime dependency or an implemented model-training component in the current codebase. Any future use for dataset or training experimentation must be integrated and evaluated before it is claimed as a project capability.

## Architecture

```mermaid
flowchart TD
    A[Synthetic demo dataset] --> B[TypeScript data and fraud services]
    B --> C[Deterministic detection rules]
    B --> D[Account and transaction relationships]
    C --> E[Alerts and heuristic risk indicators]
    D --> F[Interactive investigation views]
    E --> F
    F --> G[Gemini-assisted multi-stage investigation]
    G --> H[Identifier and claim safeguards]
    F --> I[Cases, notes, simulations and evaluation]
    J[React and TypeScript frontend] --> F
    K[Optional external Python FastAPI service] -. configured proxy only .-> L[Node / Express application server]
```

The primary fraud demo runs through the Node.js / Express application and TypeScript branch-intelligence services. The Python service is optional and is not the primary implementation of the 5,000-transaction fraud detector.

## Technology

| Layer | Technologies | Actual role |
|---|---|---|
| Frontend | React 19, TypeScript, Vite | Investigator interface |
| Styling and interaction | Tailwind CSS, Motion, Lucide React | UI components and interaction |
| Graph display | Cytoscape.js | Browser-side graph visualisation |
| Charts | Recharts | Dashboard and evaluation charts |
| Application server | Node.js, Express, TypeScript | API routes and application orchestration |
| Fraud logic | Project-specific TypeScript services | Synthetic data generation, deterministic rules, heuristic scoring, alerts and evaluation |
| AI assistance | Google Gemini through `@google/genai` | Investigation analysis and question answering |
| Optional service | Python FastAPI | External delegated processing when configured |

**Not currently claimed as implemented in the main fraud detector:** trained Isolation Forest, LightGBM, SHAP explanations, Neo4j graph storage, or Adaption Labs model optimisation. Cytoscape.js is used for frontend graph rendering; it should not be confused with a backend graph database or a trained graph neural network.

## Repository structure

| Path | Purpose |
|---|---|
| `shared/branchDatasetGenerator.ts` | Generates the synthetic branch dataset and ground-truth scenarios |
| `shared/fraudDetectionEngine.ts` | Deterministic fraud-pattern rules and heuristic risk scoring |
| `shared/fraudEvaluationEngine.ts` | Evaluation of demo detection outputs against synthetic labels |
| `server/services/branchIntelligenceStore.ts` | Branch state, dashboard, alerts, graph and investigation operations |
| `server/services/multiAgent/` | Multi-stage Gemini investigation workflow and validation |
| `src/` | React frontend, UI components, graph views and supporting services |
| `python-backend/` | Separate Python service and earlier document/financial analysis functionality |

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
| `GET /api/v1/branch/evaluation` | Retrieve the demo evaluation report |
| `POST /api/v1/branch/copilot` | Ask the Gemini-assisted investigation copilot |

Health checks: `GET /health` and `GET /api/health`.

## Run locally

### Requirements

- Node.js (LTS recommended)
- npm
- Gemini API key for Gemini-powered features

### 1. Clone

```bash
git clone https://github.com/sakthidharan1524-lgtm/evidence-os-.git
cd evidence-os-
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment

Copy `.env.example` to `.env` and configure the required values. For Gemini-powered features, provide your API key:

```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.1-flash-lite
GEMINI_REASONING_MODEL=gemini-4-hydrogen
DEMO_MODE=true
```

Other optional variables are documented in `.env.example`. Keep credentials out of source control.

### 4. Start the application

```bash
npm run dev
```

The Express application uses port `3000` and Vite development middleware.

### Available scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the application in development |
| `npm start` | Start the application server |
| `npm run build` | Build the frontend |
| `npm run preview` | Preview the Vite production build |
| `npm run lint` | Run the configured TypeScript no-emit check |

## Evaluation: what the current results mean

The evaluation workflow uses synthetic ground-truth labels created alongside the demo dataset. This is useful for checking whether the implemented rules detect the planted scenarios. It does **not** establish generalisation to unseen fraud, performance on real bank data, or superiority over production fraud systems.

When reporting a run, disclose:

- Dataset version, number of accounts and transactions, and class balance
- Which synthetic scenarios were planted and which were used as negative controls
- Whether the result is measured on the same generated dataset used to develop the rules
- Precision, recall, F1 and false-positive rate, with their exact definitions
- The baseline and thresholds used
- Runtime environment and measurement method for latency

Do not report an accuracy or performance number unless it was produced by a reproducible run and its evaluation setup is stated. Do not present a heuristic risk score as a probability of fraud.

## Known limitations and security status

- The primary fraud detector is rule-based; no trained ML fraud model is currently implemented.
- Synthetic planted scenarios are not representative of the full diversity, noise, drift, and adversarial behaviour of real banking data.
- Some graph and risk indicators are heuristic. A manually assigned value is not a computed graph metric.
- Gemini-generated analysis can be incorrect. Identifier validation does not guarantee semantic entailment between a source and a claim; human review remains necessary.
- Account-takeover and shared-device signals are only as reliable as the device and session attributes supplied by the synthetic dataset.
- The Node / Express branch API currently does not establish authentication and authorisation middleware for those branch routes. It is not safe to expose as a public or production banking API.
- Process-level demo state is not a substitute for tenant-isolated, durable production storage.
- Firestore rules do not automatically secure requests handled directly by the Node / Express server.
- The repository includes a separate earlier document-evidence / MSME workflow. Do not assume its Python graph or financial analysis modules power the main fraud detector.

Use synthetic or appropriately authorised and anonymised data. Do not connect this prototype to live payment rails or production banking systems. Alerts and suggested actions are for human investigation; they must not automatically trigger account freezes, transaction reversals, or allegations of wrongdoing.

## Development priorities

1. Add reproducible feature extraction and data validation.
2. Implement a genuine ML baseline and document its training process, if labelled data supports it.
3. Use temporal and scenario-separated evaluation, including unseen test cases and realistic negative controls.
4. Calculate graph metrics from the actual graph rather than assigning illustrative values.
5. Evaluate claim-to-evidence support, source independence, contradictions, and confidence calibration.
6. Add authentication, authorisation, tenant isolation, audit logging, and secure deployment controls before any real-data use.
7. Only then evaluate additional models or training-optimisation tools through controlled experiments.

## Project status

EvidenceOS is a prototype / hackathon project. Its current strengths are a substantial synthetic investigation workflow, deterministic fraud-pattern detection, interactive relationship exploration, and Gemini-assisted investigation. Its current limitations—especially the absence of a trained fraud ML model, independent generalisation evaluation, and production-grade API security—are explicit and should be considered when assessing the project.

---

**EvidenceOS — Detect the pattern. Trace the money. Reveal the network.**
