# CarbonAxis — Enterprise GHG & Carbon Accounting Engine

**Live App:** [https://carbonaxis.onrender.com](https://carbonaxis.onrender.com)

CarbonAxis is an enterprise-grade Greenhouse Gas (GHG) accounting and carbon footprint management platform. Built to support dual Scope 2 accounting, 15 Scope 3 categories, BRSR (SEBI), CSRD (ESRS E1), GHG Protocol, and CDP reporting standards.

> **Built for Big 4 Clients:** Designed specifically for Big 4 advisory and assurance engagements—featuring auditor-traceable emission factors, maker-checker review queues, period locking, and compliance-ready disclosures.

## Features

- **Scope 1, 2, & 3 Carbon Inventory**: Full lifecycle emissions calculation using IPCC AR6 GWP, US EPA 2025, CEA v21.0, and DESNZ factors.
- **Interactive 3D Visualizations**: Immersive carbon landscapes, flow diagrams, and site emissions exploration.
- **Carbon Copilot (AI Engine)**: Context-aware AI assistant to query footprint drivers, identify anomalies, and model decarbonization levers.
- **Natural Language Quick-Add**: Automated activity parsing from plain-text notes (e.g. *"1,200 L diesel at Pune for May"*).
- **Bill Reader**: Automated document intake for electricity, fuel, and natural gas bills.
- **Reduction Lab**: Multi-scenario modeling (Scenario A/B/C) with interactive abatement levers and Marginal Abatement Cost Curve (MACC) insights.
- **Multi-Framework Reports**: Export compliance-ready disclosures for BRSR Core, CSRD, GHG Protocol, and CDP.
- **Enterprise Review Workflows & Audit Trail**: Multi-stage review queues, role-based authorization, and timestamped audit logs.
- **Real-Time Live Synchronization**: Fast Node.js / Express backend with Server-Sent Events (SSE) and persistent JSON storage.

## Getting Started

### Installation & Run

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the server:
   ```bash
   npm start
   ```

3. Open your browser and navigate to:
   ```
   http://localhost:3030/
   ```

## Deploy on Render

This repository includes a [`render.yaml`](render.yaml) Blueprint for one-click deployment on [Render](https://render.com):

1. Go to the [Render Dashboard](https://dashboard.render.com/) and click **New +** → **Blueprint** (or **Web Service**).
2. Connect your GitHub repository: `Shree999751/CarbonAxis`.
3. Render automatically detects `render.yaml` (`npm install` / `npm start` / `/api/health`).
4. Click **Apply** — the live app is hosted at **[https://carbonaxis.onrender.com](https://carbonaxis.onrender.com)**.

> **Note:** On Render's free tier, local disk writes reset when the service spins down. For permanent server-side persistence of `data/` and `uploads/`, attach a Render Persistent Disk on a paid instance.

### Project Structure

```
├── data/               # Workspace state and backup snapshots
├── uploads/            # Evidence attachments (invoices, receipts)
├── index.html          # Main application frontend
├── server.js           # Express REST API & SSE backend server
├── test_api.js         # Automated backend integration test suite
├── package.json        # Dependencies and scripts
└── README.md           # Project documentation
```
