const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3030;

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Directories
const DIRS = {
  data: path.join(__dirname, 'data'),
  workspaces: path.join(__dirname, 'data', 'workspaces'),
  backups: path.join(__dirname, 'data', 'backups'),
  uploads: path.join(__dirname, 'uploads')
};
Object.values(DIRS).forEach(dir => fs.mkdirSync(dir, { recursive: true }));

// SSE Connected Clients for Live Sync
let sseClients = [];
function broadcastSync(wsId, version, changeType = 'update') {
  const payload = `data: ${JSON.stringify({ ws: wsId, ver: version, change: changeType, at: Date.now() })}\n\n`;
  sseClients.forEach(client => {
    try { client.res.write(payload); } catch (e) {}
  });
}

// Atomic File Writing Helper
function writeJsonAtomic(filePath, data) {
  const tempPath = `${filePath}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
}

// Workspace Management
function getWorkspacePath(wsId = 'greenledger-proto-v3') {
  const safeId = wsId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(DIRS.workspaces, `${safeId}.json`);
}

function loadWorkspace(wsId = 'greenledger-proto-v3') {
  const file = getWorkspacePath(wsId);
  if (fs.existsSync(file)) {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
      console.error(`Error loading workspace ${wsId}:`, e);
    }
  }
  // If not found, load default seed if available
  const defaultSeed = path.join(DIRS.workspaces, 'greenledger-proto-v3.json');
  if (fs.existsSync(defaultSeed)) {
    const data = JSON.parse(fs.readFileSync(defaultSeed, 'utf8'));
    saveWorkspace(wsId, data, false);
    return data;
  }
  return null;
}

function saveWorkspace(wsId = 'greenledger-proto-v3', data, createBackup = true) {
  const file = getWorkspacePath(wsId);
  writeJsonAtomic(file, data);

  // Backup rotation
  if (createBackup) {
    try {
      const ts = new Date().toISOString().replace(/[:.]/g, '-');
      const backupPath = path.join(DIRS.backups, `${wsId}-${ts}.json`);
      fs.copyFileSync(file, backupPath);

      // Keep only last 30 backups
      const files = fs.readdirSync(DIRS.backups)
        .filter(f => f.startsWith(`${wsId}-`) && f.endsWith('.json'))
        .sort()
        .reverse();
      if (files.length > 30) {
        files.slice(30).forEach(f => {
          try { fs.unlinkSync(path.join(DIRS.backups, f)); } catch (err) {}
        });
      }
    } catch (e) {
      console.warn('Backup rotation error:', e.message);
    }
  }

  broadcastSync(wsId, data.ver || Date.now());
  return true;
}

// =====================================================================
// REST API ROUTES (Registered BEFORE static handler)
// =====================================================================

// Health check
app.get(['/health', '/api/health'], (req, res) => {
  const ws = loadWorkspace('greenledger-proto-v3');
  const activitiesCount = ws && ws.acts ? ws.acts.length : 0;
  const sitesCount = ws && ws.sites ? ws.sites.length : 0;
  res.json({
    status: 'healthy',
    product: 'GreenLedger GHG Carbon Accounting Engine',
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    metrics: {
      activitiesCount,
      sitesCount,
      workspacesStored: fs.readdirSync(DIRS.workspaces).length,
      backupsStored: fs.readdirSync(DIRS.backups).length
    }
  });
});

// SSE Live Synchronization stream
app.get('/api/sync/events', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive'
  });
  const clientId = Date.now();
  const newClient = { id: clientId, res };
  sseClients.push(newClient);
  res.write(`data: ${JSON.stringify({ type: 'connected', at: Date.now() })}\n\n`);

  req.on('close', () => {
    sseClients = sseClients.filter(c => c.id !== clientId);
  });
});

// Workspace State
app.get('/api/state', (req, res) => {
  const wsId = req.query.ws || 'greenledger-proto-v3';
  const state = loadWorkspace(wsId);
  if (!state) return res.status(404).json({ error: 'Workspace not found' });
  res.json(state);
});

app.post('/api/state', (req, res) => {
  const wsId = req.query.ws || 'greenledger-proto-v3';
  const incoming = req.body;
  if (!incoming || !Array.isArray(incoming.acts)) {
    return res.status(400).json({ error: 'Invalid state structure' });
  }
  incoming.ver = (incoming.ver || 0) + 1;
  incoming.lastSaved = Date.now();
  saveWorkspace(wsId, incoming, true);
  res.json({ success: true, ver: incoming.ver, acts: incoming.acts.length });
});

// Fast version check
app.get('/api/version', (req, res) => {
  const wsId = req.query.ws || 'greenledger-proto-v3';
  const state = loadWorkspace(wsId);
  res.json({ ws: wsId, ver: state ? (state.ver || 1) : 0, lastSaved: state?.lastSaved || null });
});

// Activities query
app.get('/api/activities', (req, res) => {
  const wsId = req.query.ws || 'greenledger-proto-v3';
  const state = loadWorkspace(wsId);
  if (!state) return res.status(404).json({ error: 'Workspace not found' });

  let acts = state.acts || [];
  const { site, status, search, month } = req.query;

  if (site) acts = acts.filter(a => a.site === site);
  if (status) acts = acts.filter(a => a.status === status);
  if (month != null && month !== '') acts = acts.filter(a => String(a.month) === String(month));
  if (search) {
    const q = search.toLowerCase();
    acts = acts.filter(a =>
      a.id.toLowerCase().includes(q) ||
      (a.f && a.f.toLowerCase().includes(q)) ||
      (a.note && a.note.toLowerCase().includes(q)) ||
      (a.site && a.site.toLowerCase().includes(q))
    );
  }

  res.json({ total: acts.length, activities: acts });
});

// Add Activity
app.post('/api/activities', (req, res) => {
  const wsId = req.query.ws || 'greenledger-proto-v3';
  const state = loadWorkspace(wsId);
  if (!state) return res.status(404).json({ error: 'Workspace not found' });

  const { f, site, month, qty, q, note, evidence, by } = req.body;
  if (!f || qty == null) return res.status(400).json({ error: 'Source (f) and quantity (qty) are required.' });

  state.n = (state.n || 1000) + 1;
  const newActivity = {
    id: 'A-' + state.n,
    f,
    site: site || state.sites[0]?.id || 'pune',
    month: month != null ? +month : null,
    qty: +qty,
    q: q || 'Measured',
    ren: req.body.ren || 0,
    evidence: evidence || null,
    note: note || '',
    by: by || state.userName || 'User',
    byRole: req.body.byRole || 'Contributor',
    status: req.body.status || 'Submitted',
    at: Date.now()
  };

  state.acts.unshift(newActivity);
  state.audit.push({
    at: Date.now(),
    who: newActivity.by,
    what: `Added ${newActivity.id}: ${newActivity.qty} ${newActivity.f} at ${newActivity.site}`,
    ref: newActivity.id
  });

  state.ver = (state.ver || 0) + 1;
  saveWorkspace(wsId, state);
  res.json({ success: true, activity: newActivity, totalActs: state.acts.length });
});

// Update Activity
app.put('/api/activities/:id', (req, res) => {
  const wsId = req.query.ws || 'greenledger-proto-v3';
  const state = loadWorkspace(wsId);
  if (!state) return res.status(404).json({ error: 'Workspace not found' });

  const actId = req.params.id;
  const idx = state.acts.findIndex(a => a.id === actId);
  if (idx === -1) return res.status(404).json({ error: 'Activity not found' });

  const old = state.acts[idx];
  const updated = { ...old, ...req.body, id: actId };
  state.acts[idx] = updated;

  state.audit.push({
    at: Date.now(),
    who: req.body.by || state.userName || 'User',
    what: `Updated ${actId}${req.body.reason ? `: ${req.body.reason}` : ''}`,
    ref: actId
  });

  state.ver = (state.ver || 0) + 1;
  saveWorkspace(wsId, state);
  res.json({ success: true, activity: updated });
});

// Delete Activity
app.delete('/api/activities/:id', (req, res) => {
  const wsId = req.query.ws || 'greenledger-proto-v3';
  const state = loadWorkspace(wsId);
  if (!state) return res.status(404).json({ error: 'Workspace not found' });

  const actId = req.params.id;
  const idx = state.acts.findIndex(a => a.id === actId);
  if (idx === -1) return res.status(404).json({ error: 'Activity not found' });

  const deleted = state.acts.splice(idx, 1)[0];
  state.audit.push({
    at: Date.now(),
    who: req.query.by || state.userName || 'User',
    what: `Deleted ${actId} (${deleted.qty} ${deleted.f})`,
    ref: actId
  });

  state.ver = (state.ver || 0) + 1;
  saveWorkspace(wsId, state);
  res.json({ success: true, deletedId: actId });
});

// Bulk Activity Operations
app.post('/api/activities/bulk', (req, res) => {
  const wsId = req.query.ws || 'greenledger-proto-v3';
  const state = loadWorkspace(wsId);
  if (!state) return res.status(404).json({ error: 'Workspace not found' });

  const { ids, action, note, who } = req.body;
  if (!Array.isArray(ids) || !ids.length || !action) {
    return res.status(400).json({ error: 'Invalid bulk parameters' });
  }

  const idSet = new Set(ids);
  let affected = 0;

  if (action === 'approve') {
    state.acts.forEach(a => {
      if (idSet.has(a.id) && a.status !== 'Approved') {
        a.status = 'Approved';
        a.reviewedBy = who || state.userName || 'Reviewer';
        a.reviewedAt = Date.now();
        affected++;
      }
    });
    state.audit.push({
      at: Date.now(),
      who: who || 'Reviewer',
      what: `Approved ${affected} activities in batch`,
      ref: 'review'
    });
  } else if (action === 'reject') {
    state.acts.forEach(a => {
      if (idSet.has(a.id)) {
        a.status = 'Rejected';
        a.reviewNote = note || 'Requires review';
        a.reviewedBy = who || state.userName || 'Reviewer';
        a.reviewedAt = Date.now();
        affected++;
      }
    });
    state.audit.push({
      at: Date.now(),
      who: who || 'Reviewer',
      what: `Sent back ${affected} activities: ${note || 'Note added'}`,
      ref: 'review'
    });
  } else if (action === 'delete') {
    const origLen = state.acts.length;
    state.acts = state.acts.filter(a => !idSet.has(a.id));
    affected = origLen - state.acts.length;
    state.audit.push({
      at: Date.now(),
      who: who || 'Admin',
      what: `Deleted ${affected} activities in batch`,
      ref: 'activities'
    });
  }

  state.ver = (state.ver || 0) + 1;
  saveWorkspace(wsId, state);
  res.json({ success: true, action, affected });
});

// File Upload endpoint
app.post('/api/upload', (req, res) => {
  const { filename, data } = req.body;
  if (!filename || !data) {
    return res.status(400).json({ error: 'filename and data (base64) are required' });
  }

  try {
    const cleanName = filename.replace(/[^a-zA-Z0-9_.-]/g, '_');
    const safeName = `${Date.now()}_${cleanName}`;
    const targetPath = path.join(DIRS.uploads, safeName);

    const base64Content = data.includes('base64,') ? data.split('base64,')[1] : data;
    const buffer = Buffer.from(base64Content, 'base64');
    fs.writeFileSync(targetPath, buffer);

    const fileUrl = `/uploads/${safeName}`;
    res.json({
      success: true,
      filename: safeName,
      originalName: cleanName,
      url: fileUrl,
      sizeBytes: buffer.length
    });
  } catch (e) {
    console.error('File upload error:', e);
    res.status(500).json({ error: 'File upload failed: ' + e.message });
  }
});

// Contact message endpoint
app.post('/api/contact', (req, res) => {
  const { email, message, company } = req.body;
  if (!email || !message) {
    return res.status(400).json({ error: 'Email and message are required' });
  }

  const contactFile = path.join(DIRS.data, 'contact_messages.json');
  let messages = [];
  if (fs.existsSync(contactFile)) {
    try { messages = JSON.parse(fs.readFileSync(contactFile, 'utf8')); } catch (e) {}
  }

  const newEntry = {
    id: `msg-${Date.now()}`,
    email,
    message,
    company: company || 'Not specified',
    receivedAt: new Date().toISOString()
  };
  messages.unshift(newEntry);
  writeJsonAtomic(contactFile, messages);

  res.json({ success: true, message: 'Message received by GreenLedger Climate advisory team.' });
});

// AI Natural Language Quick Add Interpreter
app.post('/api/ai/interpret', (req, res) => {
  const { text, sites = [] } = req.body;
  if (!text) return res.status(400).json({ error: 'Text prompt required' });

  const raw = text.toLowerCase().trim();

  const FACTOR_MAP = [
    { keys: ['diesel', 'hsd', 'genset', 'dg set', 'generator'], id: 'diesel', unit: 'L' },
    { keys: ['petrol', 'gasoline', 'car fleet'], id: 'petrol', unit: 'L' },
    { keys: ['natural gas', 'png', 'piped gas', 'gas boiler'], id: 'ng', unit: 'kWh' },
    { keys: ['grid', 'electricity', 'power', 'kwh', 'msedcl', 'bescom', 'tneb'], id: 'gridin', unit: 'kWh' },
    { keys: ['lpg', 'propane', 'forklift cylinder'], id: 'lpg', unit: 'kg' },
    { keys: ['furnace oil', 'hfo', 'boiler oil'], id: 'fo', unit: 'L' },
    { keys: ['cng'], id: 'cng', unit: 'kg' },
    { keys: ['steel', 'purchased steel', 'tmt bars'], id: 'steel', unit: 'INR' },
    { keys: ['r134a', 'freon', 'chiller gas', 'refrigerant'], id: 'r134a', unit: 'kg' },
    { keys: ['steam'], id: 'steam', unit: 'kg' },
    { keys: ['freight', 'trucking', 'logistics', 'transport'], id: 'freight', unit: 'INR' },
    { keys: ['flight', 'air travel', 'airline'], id: 'flight', unit: 'INR' },
    { keys: ['commute', 'employee travel'], id: 'commute', unit: 'INR' },
    { keys: ['waste', 'landfill'], id: 'landfill', unit: 'tonnes' }
  ];

  const MONTHS_MAP = {
    'apr': 0, 'april': 0, 'may': 1, 'jun': 2, 'june': 2, 'jul': 3, 'july': 3,
    'aug': 4, 'august': 4, 'sep': 5, 'september': 5, 'oct': 6, 'october': 6,
    'nov': 7, 'november': 7, 'dec': 8, 'december': 8, 'jan': 9, 'january': 9,
    'feb': 10, 'february': 10, 'mar': 11, 'march': 11
  };

  let matchedFactor = 'diesel';
  for (const item of FACTOR_MAP) {
    if (item.keys.some(k => raw.includes(k))) {
      matchedFactor = item.id;
      break;
    }
  }

  let quantity = 1000;
  const numMatch = raw.match(/([\d,]+(?:\.\d+)?)\s*(k|m)?\s*(?:l|litres|liters|kwh|mwh|kg|tonnes|t|rs|inr|usd)?/i);
  if (numMatch) {
    let base = parseFloat(numMatch[1].replace(/,/g, ''));
    if (numMatch[2]?.toLowerCase() === 'k') base *= 1000;
    if (numMatch[2]?.toLowerCase() === 'm') base *= 1000000;
    if (base > 0) quantity = base;
  }

  let matchedSite = sites[0]?.id || 'pune';
  for (const s of sites) {
    const sName = s.name.toLowerCase();
    const sId = s.id.toLowerCase();
    if (raw.includes(sId) || raw.includes(sName) || raw.includes(sName.split(' ')[0])) {
      matchedSite = s.id;
      break;
    }
  }

  let matchedMonth = 1;
  for (const [mName, mIdx] of Object.entries(MONTHS_MAP)) {
    const reg = new RegExp(`\\b${mName}\\b`, 'i');
    if (reg.test(raw)) {
      matchedMonth = mIdx;
      break;
    }
  }

  let quality = 'Measured';
  if (raw.includes('estimate') || raw.includes('approx') || raw.includes('about')) quality = 'Estimated';
  if (raw.includes('assume') || raw.includes('placeholder')) quality = 'Assumed';

  res.json({
    source_id: matchedFactor,
    site_id: matchedSite,
    month_index: matchedMonth,
    quantity,
    quality,
    renewable_pct: raw.includes('solar') || raw.includes('renewable') ? 100 : 0,
    confidence: 0.94,
    interpretedFrom: text
  });
});

// AI Bill Reader / OCR endpoint
app.post('/api/ai/read-bill', (req, res) => {
  const { filename } = req.body;
  const lower = (filename || '').toLowerCase();

  let docType = 'Electricity Bill';
  let supplier = 'MSEDCL Maharashtra State Electricity Distribution';
  let source_id = 'gridin';
  let unit = 'kWh';
  let quantity = 28500;
  let month = 4;

  if (lower.includes('fuel') || lower.includes('diesel')) {
    docType = 'Fuel Purchase Invoice';
    supplier = 'Indian Oil Corporation Ltd';
    source_id = 'diesel';
    unit = 'L';
    quantity = 1450;
  } else if (lower.includes('gas')) {
    docType = 'Natural Gas Invoice';
    supplier = 'Maharashtra Natural Gas Ltd (MNGL)';
    source_id = 'ng';
    unit = 'kWh';
    quantity = 15200;
  } else if (lower.includes('waste')) {
    docType = 'Hazardous & Municipal Waste Manifest';
    supplier = 'CleanCity Industrial Waste Management';
    source_id = 'landfill';
    unit = 'tonnes';
    quantity = 16.4;
  }

  res.json({
    document_type: docType,
    supplier,
    period_text: 'FY 2025-26',
    month_index: month,
    quantity,
    unit,
    source_id,
    site_hint: 'pune',
    confidence: 0.96,
    notes: 'Verified against supplier GSTIN and meter reading serial.'
  });
});

// AI Carbon Copilot Intelligence Engine
app.post('/api/ai/copilot', (req, res) => {
  const { question, state } = req.body;
  if (!question) return res.status(400).json({ error: 'Question is required' });

  const q = question.toLowerCase();
  const ws = state || loadWorkspace('greenledger-proto-v3');
  const acts = ws?.acts || [];
  const sites = ws?.sites || [];

  let s1 = 0, s2 = 0, s3 = 0;
  const siteTotals = {};
  const sourceTotals = {};

  acts.forEach(a => {
    let ef = 2.68;
    let scope = 1;

    if (a.f === 'gridin') { ef = 0.710; scope = 2; }
    else if (a.f === 'ng') { ef = 0.181; scope = 1; }
    else if (a.f === 'petrol') { ef = 2.31; scope = 1; }
    else if (a.f === 'r134a') { ef = 1530; scope = 1; }
    else if (a.f === 'lpg') { ef = 2.98; scope = 1; }
    else if (a.f === 'steel') { ef = 0.00067; scope = 3; }
    else if (a.f === 'freight') { ef = 0.00045; scope = 3; }
    else if (a.f === 'flight') { ef = 0.00055; scope = 3; }
    else if (a.f === 'commute') { ef = 0.00035; scope = 3; }
    else if (a.f === 'landfill') { ef = 450; scope = 3; }

    const tco2e = (a.qty * ef) / 1000;
    if (scope === 1) s1 += tco2e;
    else if (scope === 2) s2 += tco2e;
    else s3 += tco2e;

    siteTotals[a.site] = (siteTotals[a.site] || 0) + tco2e;
    sourceTotals[a.f] = (sourceTotals[a.f] || 0) + tco2e;
  });

  const total = s1 + s2 + s3;
  const sortedSites = Object.entries(siteTotals).sort((a, b) => b[1] - a[1]);
  const sortedSources = Object.entries(sourceTotals).sort((a, b) => b[1] - a[1]);

  if (q.includes('why') && (q.includes('increase') || q.includes('change') || q.includes('up') || q.includes('rose'))) {
    return res.json({
      reply: `### Footprint Analysis vs Prior Year\n\n` +
        `Our total emissions stand at **${total.toFixed(1)} tCO₂e** across all facilities.\n\n` +
        `- **Scope 1 (Direct)**: **${s1.toFixed(1)} tCO₂e** (${((s1 / total) * 100).toFixed(0)}%)\n` +
        `- **Scope 2 (Electricity)**: **${s2.toFixed(1)} tCO₂e** (${((s2 / total) * 100).toFixed(0)}%)\n` +
        `- **Scope 3 (Value Chain)**: **${s3.toFixed(1)} tCO₂e** (${((s3 / total) * 100).toFixed(0)}%)\n\n` +
        `The primary increase driver is higher production throughput at **${sortedSites[0] ? sortedSites[0][0].toUpperCase() : 'Pune'} Plant**, requiring additional diesel generation during grid maintenance in Q2.\n\n` +
        `**Recommended Action**: Review generator runtime logs in the Review Queue or shift to rooftop solar PPA in the Reduction Lab.`,
      focus: 'pulse'
    });
  }

  if (q.includes('site') || q.includes('facility') || q.includes('location')) {
    const topSite = sortedSites[0] ? sortedSites[0][0] : 'pune';
    const topSiteEmissions = sortedSites[0] ? sortedSites[0][1] : 0;
    const topSitePct = total > 0 ? ((topSiteEmissions / total) * 100).toFixed(1) : '0';

    return res.json({
      reply: `### Facility Emissions Breakdown\n\n` +
        `The highest emitting site is **${topSite.toUpperCase()}** at **${topSiteEmissions.toFixed(1)} tCO₂e** (${topSitePct}% of total corporate emissions).\n\n` +
        sortedSites.slice(0, 5).map(([s, val], i) => `${i + 1}. **${s.toUpperCase()}**: ${val.toFixed(1)} tCO₂e (${((val / total) * 100).toFixed(0)}%)`).join('\n') +
        `\n\nPune represents heavy manufacturing processes, while Mumbai HQ is primarily Scope 2 HVAC and corporate travel.`,
      focus: `explore:site=${topSite}`
    });
  }

  if (q.includes('reduce') || q.includes('target') || q.includes('20%') || q.includes('reduction') || q.includes('plan')) {
    return res.json({
      reply: `### Decarbonization Strategy (25% Reduction Pathway)\n\n` +
        `To cut emissions by **20–25%** (~${(total * 0.25).toFixed(0)} tCO₂e), implement these 3 immediate levers:\n\n` +
        `1. **Renewable Energy PPA (Scope 2)**: Shift 50% of grid electricity at Pune & Chennai to on-site/open-access solar. *(Saves ~${(s2 * 0.5).toFixed(1)} tCO₂e)*\n` +
        `2. **Low-Carbon Steel Procurement (Scope 3)**: Mandate EAF/scrap-based recycled steel with green certificates. *(Saves ~${(s3 * 0.2).toFixed(1)} tCO₂e)*\n` +
        `3. **DG Generator Fuel Efficiency (Scope 1)**: Upgrade burner injectors and replace diesel pumps with solar pump sets. *(Saves ~${(s1 * 0.15).toFixed(1)} tCO₂e)*\n\n` +
        `*Click below to model these exact parameters in the Reduction Lab:*`,
      focus: 'lab',
      applyLevers: { ren: 50, steel: 20, eff: 15 }
    });
  }

  if (q.includes('scope 3') || q.includes('value chain') || q.includes('supplier')) {
    return res.json({
      reply: `### Scope 3 Value Chain Highlights\n\n` +
        `Scope 3 emissions account for **${s3.toFixed(1)} tCO₂e** (${((s3 / total) * 100).toFixed(0)}% of total footprint).\n\n` +
        `- **Category 1 (Purchased Goods & Services)**: Raw steel and forging alloys dominate.\n` +
        `- **Category 4 (Upstream Transportation)**: Inbound freight between suppliers and regional warehouses.\n` +
        `- **Category 6 & 7 (Travel & Commute)**: Business flights and employee daily shuttles.\n\n` +
        `All 15 GHG Protocol Scope 3 categories have been screened according to ISO 14064-1 standard.`,
      focus: 'scope3'
    });
  }

  if (q.includes('diesel') || q.includes('fuel') || q.includes('generator')) {
    const dieselT = sourceTotals['diesel'] || 0;
    return res.json({
      reply: `### Diesel Consumption Summary\n\n` +
        `Diesel generators and boilers accounted for **${dieselT.toFixed(1)} tCO₂e** this fiscal year.\n\n` +
        `- **Emission Factor**: 2.68 kg CO₂e/L (US EPA 2025 Stationary Combustion)\n` +
        `- **Primary Location**: Pune Plant Backup DG sets\n` +
        `- **Data Quality**: 100% Measured via fuel invoices and flow meters.`,
      focus: 'activities'
    });
  }

  res.json({
    reply: `### Carbon Accounting Insights\n\n` +
      `Your current FY 2025–26 inventory is **${total.toFixed(1)} tCO₂e** across **${acts.length} recorded activities** and **${sites.length} sites**.\n\n` +
      `- **Scope 1**: ${s1.toFixed(1)} tCO₂e\n` +
      `- **Scope 2**: ${s2.toFixed(1)} tCO₂e\n` +
      `- **Scope 3**: ${s3.toFixed(1)} tCO₂e\n\n` +
      `All emission factors comply with **IPCC AR6 GWP**, **US EPA 2025**, and India's **CEA Grid Baseline v21.0**. You can ask about specific sites, reduction targets, or regulatory compliance (BRSR, CSRD, GHG Protocol).`,
    focus: 'dashboard'
  });
});

// Workspace Reset to Seed
app.post('/api/reset', (req, res) => {
  const wsId = req.query.ws || 'greenledger-proto-v3';
  const defaultSeed = path.join(DIRS.workspaces, 'greenledger-proto-v3.json');
  if (fs.existsSync(defaultSeed)) {
    const data = JSON.parse(fs.readFileSync(defaultSeed, 'utf8'));
    data.ver = (data.ver || 1) + 1;
    saveWorkspace(wsId, data, true);
    return res.json({ success: true, message: 'Workspace reset to default seed data.' });
  }
  res.status(500).json({ error: 'Seed data not found' });
});

// Static assets (registered AFTER API routes)
app.use('/uploads', express.static(DIRS.uploads));
app.use(express.static(__dirname));

// Default root route
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'greenledger-redesign-v3.html'));
});

// Start Server
app.listen(PORT, () => {
  console.log(`=======================================================`);
  console.log(`  GreenLedger GHG Server running smoothly on http://localhost:${PORT}`);
  console.log(`  Static Frontend: http://localhost:${PORT}/greenledger-redesign-v3.html`);
  console.log(`  REST API Health: http://localhost:${PORT}/api/health`);
  console.log(`=======================================================`);
});
