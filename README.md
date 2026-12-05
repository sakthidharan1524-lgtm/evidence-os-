# EvidenceOS
### Intelligent Financial Fraud & Risk Detection Network

**Detect the pattern. Trace the money. Reveal the network.**

EvidenceOS is a hackathon prototype for financial institutions that helps investigators identify suspicious transaction behaviour, trace relationships across connected accounts and entities, prioritise alerts, and examine the evidence behind a potential fraud pattern.

It addresses a central limitation of transaction-by-transaction monitoring: **a single payment may appear ordinary while the wider network of accounts, beneficiaries, merchants, devices, and transfers reveals a suspicious pattern.**

> **Implementation status:** The current committed fraud detector is a deterministic, explainable TypeScript rule engine operating on synthetic banking data. The application also provides relationship-based investigation, heuristic risk prioritisation, alert and case workflows, scenario simulation, evaluation against synthetic ground truth, and a multi-stage Gemini investigation assistant. A trained Isolation Forest or LightGBM model is not yet a completed, validated part of the main detection pipeline. We do not claim production deployment, live-bank integration, or autonomous fraud decisions.

---

## 1. Problem statement

Modern financial systems process transactions across banks, wallets, payment platforms, and merchants. Fraud may involve identity misuse, account takeover, coordinated accounts, fake merchants, money-mule networks, transaction splitting, and movement of funds through multiple accounts.

Traditional systems that assess transactions independently can miss relationships and coordinated behaviour spread across multiple entities. Investigators also need to understand why an alert was raised, which connected records matter, and which cases should be reviewed first.

The challenge is to build an intelligent fraud and risk detection network that can:

- Analyse transaction behaviour and identify unusual activity.
- Discover suspicious relationships and coordinated activity across accounts and entities.
- Trace suspicious transaction paths and connected networks.
- Assign risk indicators and prioritise alerts for investigation.
- Explain the evidence supporting an alert.
- Help investigators explore suspicious networks and record their findings.
- Reduce unnecessary flags against legitimate activity through evaluation and negative controls.
- Support improvement through measurable model and detection experiments.

## 2. EvidenceOS solution

EvidenceOS combines a transaction-monitoring baseline, relationship-oriented graph investigation, risk prioritisation, evaluation, and AI-assisted investigation in one investigator workflow.

The prototype follows this investigation sequence:

1. **Ingest demo transaction records** — load synthetic accounts, transactions, merchants, beneficiaries, and device records.
2. **Detect suspicious patterns** — apply deterministic rules to identify configured transaction and relationship patterns.
3. **Prioritise for review** — calculate heuristic risk indicators from predefined feature contributions.
4. **Explore the network** — inspect connected accounts, transfers, merchants, beneficiaries, and devices in an interactive graph.
5. **Investigate with evidence** — use the Gemini-assisted workflow to analyse retrieved context and propose investigative next steps.
6. **Record and evaluate** — manage alerts and cases, add notes, run isolated scenarios, and compare detector outputs with synthetic ground-truth labels.

The system is designed as an **investigator decision-support prototype**. An alert is an investigation signal, not proof of wrongdoing. It does not automatically freeze accounts, reverse transactions, or accuse customers.

## 3. Problem-statement alignment

| Problem-statement requirement | EvidenceOS implementation / status |
|---|---|
| Detect unusual transaction behaviour | Implemented deterministic rules for configured suspicious patterns |
| Identify coordinated activity across accounts | Transaction and entity relationships are exposed through the investigation graph |
| Trace suspicious transaction chains | Directed transaction relationships and cycle-oriented investigation support |
| Analyse accounts, merchants, beneficiaries, and devices | Synthetic records and relationship views are available in the demo dataset |
| Generate risk scores and prioritise alerts | Implemented heuristic risk scores; these are not calibrated fraud probabilities |
| Visualise suspicious connections | Interactive Cytoscape.js graph views |
| Explain why activity is suspicious | Rule flag reasons plus Gemini-assisted investigation summaries grounded in retrieved context |
| Support investigators | Alert review, case creation, case status updates, and investigation notes |
| Evaluate false positives | Synthetic negative-control checks and comparison with a simple amount-threshold baseline |
| Adapt to changing fraud patterns | Future work: controlled model experiments and temporal evaluation; automatic online adaptation is not currently implemented |

## 4. Core capabilities

### A. Multi-pattern transaction monitoring

The current TypeScript detection engine identifies configured patterns including:

- Potential mule-account funnels and rapid pass-through transfers.
- Directed circular transaction flows.
- Repeated transfers within a configured amount band.
- Activity associated with device changes or shared devices in the supplied demo records.
- High-value merchant settlement bursts and reversal patterns.

These are deterministic rules with explicit conditions. Their thresholds are prototype configuration choices, not universal banking standards. Device-related indicators depend on the availability and reliability of device data.

### B. Relationship-based investigation

EvidenceOS represents connected financial activity as an investigation network. Analysts can inspect relationships between accounts and transaction records, alongside relevant merchants, beneficiaries, and devices.

The frontend uses **Cytoscape.js to render the graph**. Project-specific TypeScript services prepare graph data and calculate basic relationship metrics such as incoming degree, outgoing degree, and degree centrality. This is graph-based investigation and visualisation; it is **not** a graph neural network, a graph database, or a claim of NetworkX running in the primary fraud pipeline.

### C. Risk prioritisation

The current engine combines predefined feature contributions into heuristic risk scores. These scores help order records for review.

- A risk score is not a calibrated probability of fraud.
- A high score is not proof that an account holder committed fraud.
- Thresholds require validation against representative, labelled data before operational use.

### D. AI-assisted investigation

EvidenceOS includes a sequential, five-stage Gemini investigation workflow:

1. **Evidence Graph Analyst** — retrieves relevant nodes, relationships, and records from the available investigation context.
2. **Intelligence Analyst** — analyses observations from the retrieved context.
3. **Investigation Reasoner** — develops findings and supporting paths.
4. **Verification Validator** — checks cited identifiers against the registered EvidenceOS identifiers and rejects some unsupported or overstated references.
5. **Recommendation Strategist** — suggests investigative next steps.

This workflow assists human investigators; it is not five independently trained models and it is not the primary fraud detector. Identifier validation confirms that an ID exists in the registry, not that every statement is semantically proven by that source. Generated findings and confidence values require human review.

### E. Scenario simulation and evaluation

The prototype supports isolated simulation scenarios so investigators can observe how injected activity changes detection results and graph output without treating the simulation as a real transaction.

The evaluation module compares detector outputs with synthetic ground-truth labels and a simple fixed-threshold baseline (transaction amount greater than or equal to ₹75,000). It also checks a legitimate recurring-trade negative control.

This is a reproducible prototype evaluation mechanism, not evidence of performance on real banking data or unseen fraud. Results must be reported with the dataset version, class balance, scenario definitions, baseline, thresholds, and metric definitions.

## 5. Architecture

```mermaid
flowchart TD
    A[Synthetic banking dataset] --> B[TypeScript data and intelligence services]
    B --> C[Deterministic fraud detection rules]
    B --> D[Account and transaction relationships]
    C --> E[Alerts and heuristic risk indicators]
    D --> F[Interactive graph investigation]
    E --> F
    F --> G[Gemini-assisted investigation workflow]
    G --> H[Identifier validation safeguards]
    F --> I[Cases, notes and simulations]
    I --> J[Evaluation against synthetic ground truth]
    K[React and TypeScript frontend] --> F
    L[Node.js and Express server] --> B
```

### Technology stack

| Layer | Technology | Responsibility |
|---|---|---|
| Frontend | React 19, TypeScript, Vite | Investigator dashboard and workflows |
| UI | Tailwind CSS, Motion, Lucide React | Interface styling and interactions |
| Graph visualisation | Cytoscape.js | Interactive relationship graph |
| Charts | Recharts | Dashboard and evaluation charts |
| Application server | Node.js, Express, TypeScript | API routes and orchestration |
| Detection | Project-specific TypeScript rule engine | Pattern detection and heuristic risk scoring |
| AI assistance | Google Gemini via `@google/genai` | Investigation analysis and question answering |
| Data and evaluation | Synthetic dataset generator and evaluation module | Demo records, planted scenarios, metrics and negative controls |
| Optional service | Python FastAPI | Separate optional service; not the primary fraud detector |

**Machine-learning roadmap:** Isolation Forest and LightGBM are candidate approaches for future experimentation, subject to data quality and label availability. They are not presented as trained, validated, production-connected models in the current main detection pipeline. Adaption Labs is not an active runtime dependency in the current codebase.

## 6. What makes EvidenceOS distinctive

- **Network-first investigation:** focuses on connected transaction behaviour rather than treating each alert as an isolated event.
- **Multiple suspicious-pattern rules:** covers several configured patterns, including pass-through flows, circular transfers, splitting, and merchant settlement anomalies.
- **Human-readable investigation workflow:** brings alerts, graph exploration, cases, notes, simulation, and evaluation into one prototype.
- **AI assistance with explicit safeguards:** separates deterministic detection from Gemini-assisted reasoning and includes identifier validation.
- **False-positive awareness:** includes a legitimate recurring-trade negative control instead of evaluating only planted suspicious activity.
- **Transparent evaluation:** compares the detector with a simple fixed-amount baseline and keeps synthetic ground truth separate from the detection engine.
- **Synthetic and reproducible demonstration:** enables controlled demonstrations without using private customer banking records.

## 7. Repository structure

| Path | Purpose |
|---|---|
| `shared/branchDatasetGenerator.ts` | Generates synthetic branch data and ground-truth scenarios |
| `shared/fraudDetectionEngine.ts` | Deterministic fraud-pattern rules and heuristic risk scoring |
| `shared/fraudEvaluationEngine.ts` | Evaluation against synthetic labels and a fixed-threshold baseline |
| `server/services/branchIntelligenceStore.ts` | Branch state, dashboard, alerts, graph, and investigation operations |
| `server/services/multiAgent/` | Multi-stage Gemini investigation workflow and validation |
| `server/routes/` | Express API routes |
| `src/` | React frontend, UI components, graph views, and supporting services |
| `python-backend/` | Separate Python service and earlier document/financial-analysis functionality |

## 8. API surface

The fraud-intelligence API is grouped under `/api/v1/branch`.

| Endpoint | Purpose |
|---|---|
| `GET /api/v1/branch/overview` | Branch KPIs and dashboard data |
| `POST /api/v1/branch/seed` | Initialise or reset the synthetic branch dataset |
| `POST /api/v1/branch/rerun-detection` | Re-run demo fraud analysis |
| `GET /api/v1/branch/graph` | Retrieve graph data with filters |
| `GET /api/v1/branch/accounts` | Search and filter accounts |
| `GET /api/v1/branch/accounts/:accountId` | Retrieve account investigation details |
| `GET /api/v1/branch/transactions/:transactionId` | Inspect a transaction and related entities |
| `GET /api/v1/branch/merchants` | Search merchant records |
| `GET /api/v1/branch/alerts` | Retrieve alerts and clusters |
| `PATCH /api/v1/branch/alerts/:alertId/status` | Update alert review status |
| `POST /api/v1/branch/cases` | Create an investigation case |
| `PATCH /api/v1/branch/cases/:caseId/status` | Update case status |
| `POST /api/v1/branch/cases/:caseId/notes` | Add an investigator note |
| `POST /api/v1/branch/simulate` | Run an isolated demo scenario |
| `POST /api/v1/branch/simulate/reset` | Reset simulation state |
| `GET /api/v1/branch/evaluation` | Retrieve the synthetic evaluation report |
| `POST /api/v1/branch/copilot` | Ask the Gemini-assisted investigation copilot |

Health checks: `GET /health` and `GET /api/health`.

## 9. Run locally

### Requirements
- Node.js (LTS recommended)
- npm
- Gemini API key for Gemini-powered features

### Clone and install

```bash
git clone https://github.com/sakthidharan1524-lgtm/evidence-os-.git
cd evidence-os-
npm install
```

### Configure environment

Copy `.env.example` to `.env` and configure the required values. For Gemini-powered features, provide your API key:

```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.1-flash-lite
GEMINI_REASONING_MODEL=gemini-4-hydrogen
DEMO_MODE=true
```

Keep credentials out of source control. Other optional variables are documented in `.env.example`.

### Start the application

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
| `npm run typecheck` | Run TypeScript type checking |
| `npm run lint:eslint` | Run ESLint |
| `npm test` | Run the automated test suite |
| `npm run test:coverage` | Run tests with coverage |

## 10. Evaluation methodology and limitations

The current evaluation workflow uses synthetic ground-truth labels generated with the demo dataset. It checks how well the configured rules identify planted scenarios and compares transaction-level predictions with a simple amount-only baseline.

For any reported result, disclose:

- Dataset version, transaction count, account count, and class balance.
- Planted scenarios and legitimate negative controls.
- Whether the same synthetic dataset was used to configure or develop the rules.
- Precision, recall, F1 score, and false-positive rate with exact definitions.
- Baseline and rule thresholds.
- Runtime environment and latency measurement method.

Do not report accuracy, detection rates, or performance claims unless they come from a reproducible run with its evaluation setup stated. Synthetic test performance does not establish generalisation to real-world fraud.

### Current limitations

- The main detector is deterministic and rule-based; a trained and validated ML model is not yet integrated into the primary pipeline.
- Evaluation uses synthetic data and planted scenarios, not a representative real-bank dataset or an untouched production-like test population.
- The fixed amount baseline is intentionally simple and is not a production fraud system.
- Risk scores are heuristic prioritisation signals, not calibrated probabilities.
- Cytoscape.js provides graph rendering; the current implementation does not claim a GNN or a graph database.
- Gemini outputs require human review; identifier checks do not prove full semantic support for every claim.
- Device and account-takeover signals depend on supplied device/session telemetry. Transaction records alone cannot establish account takeover or identity theft.
- The branch API does not yet have complete authentication, authorisation, and tenant-isolation controls. Do not expose it publicly or use it with production banking data.
- Process-level demo state is not production-grade persistent storage. Firestore security rules do not automatically protect requests handled directly by the Express server.
- Automatic online learning and continuous model adaptation are not currently implemented.

## 11. Responsible use

EvidenceOS is a hackathon prototype for human-led investigation. Use synthetic or appropriately authorised and anonymised data. Do not connect it to live payment rails or production banking systems.

A detected pattern should be treated as a lead for investigation, not a conclusion. Human reviewers must verify evidence before taking action. The prototype must not automatically freeze accounts, reverse transactions, or make allegations of wrongdoing.

## 12. Development roadmap

1. Complete and integrate a reproducible ML baseline if suitable labelled data is available.
2. Compare candidate models with the existing rule engine using temporal and scenario-separated test data.
3. Add stronger negative controls and evaluate false-positive behaviour across legitimate transaction patterns.
4. Calculate and validate graph metrics from the actual transaction network.
5. Strengthen claim-to-evidence validation for AI-generated investigation findings.
6. Add authentication, authorisation, tenant isolation, audit logging, and secure deployment controls.
7. Evaluate training-optimisation tools through controlled experiments; do not treat experimentation tooling as the fraud detector itself.

---

**EvidenceOS — Detect the pattern. Trace the money. Reveal the network.**
