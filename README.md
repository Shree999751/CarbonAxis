# GreenLedger — Enterprise GHG & Carbon Accounting Engine

GreenLedger is an enterprise-grade Greenhouse Gas (GHG) accounting and carbon footprint management platform. Built to support dual Scope 2 accounting, 15 Scope 3 categories, BRSR (SEBI), CSRD (ESRS E1), GHG Protocol, and CDP reporting standards.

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

### Prerequisites

- [Node.js](https://nodejs.org/) (v18 or higher recommended)
- npm

### Installation & Run

1. Clone the repository:
   ```bash
   git clone https://github.com/Shree999751/GHG-Calculator-Big-4-.git
   cd GHG-Calculator-Big-4-
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the server:
   ```bash
   npm start
   ```

4. Open your browser and navigate to:
   ```
   http://localhost:3030/
   ```

### Project Structure

```
├── data/                  # Workspace state and backup snapshots
├── uploads/               # Evidence attachments (invoices, receipts)
├── greenledger-redesign-v3.html  # Main application frontend
├── index.html             # Application entry point
├── server.js              # Express REST API & SSE backend server
├── test_api.js            # Automated backend integration test suite
├── package.json           # Dependencies and scripts
└── README.md              # Project documentation
```
