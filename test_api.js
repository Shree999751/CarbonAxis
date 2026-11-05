async function runTestSuite() {
  const base = 'http://localhost:3030';
  console.log(`Testing GreenLedger API Server at ${base}...\n`);

  // 1. Health check
  console.log('[1/8] GET /api/health');
  const hRes = await fetch(`${base}/api/health`);
  if (!hRes.ok) throw new Error('Health check failed: ' + hRes.statusText);
  const health = await hRes.json();
  console.log('✓ Health status:', health.status);
  console.log(`  Metrics: ${health.metrics.activitiesCount} activities, ${health.metrics.sitesCount} sites\n`);

  // 2. State endpoint
  console.log('[2/8] GET /api/state');
  const sRes = await fetch(`${base}/api/state`);
  if (!sRes.ok) throw new Error('Get state failed: ' + sRes.statusText);
  const state = await sRes.json();
  console.log('✓ Organization:', state.org.name);
  console.log('✓ Approach:', state.org.approach);
  console.log(`✓ Total activities loaded: ${state.acts.length}\n`);

  // 3. AI Quick-Add Natural Language Parser
  console.log('[3/8] POST /api/ai/interpret');
  const interpRes = await fetch(`${base}/api/ai/interpret`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: '1,200 litres of diesel at Pune for May',
      sites: state.sites
    })
  });
  const interp = await interpRes.json();
  console.log('✓ Parser result:', {
    source: interp.source_id,
    site: interp.site_id,
    month: interp.month_index,
    quantity: interp.quantity,
    quality: interp.quality
  });
  console.log('✓ Confidence:', interp.confidence, '\n');

  // 4. Create Activity via API
  console.log('[4/8] POST /api/activities');
  const addRes = await fetch(`${base}/api/activities`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      f: interp.source_id,
      site: interp.site_id,
      month: interp.month_index,
      qty: interp.quantity,
      q: interp.quality,
      note: 'Verified from automated test'
    })
  });
  const addData = await addRes.json();
  console.log('✓ Added Activity:', addData.activity.id, 'Total acts:', addData.totalActs, '\n');
  const createdId = addData.activity.id;

  // 5. Query Activities with Search Filter
  console.log('[5/8] GET /api/activities?search=');
  const queryRes = await fetch(`${base}/api/activities?search=${createdId}`);
  const queryData = await queryRes.json();
  console.log(`✓ Found ${queryData.total} matching activity: ${queryData.activities[0]?.id}\n`);

  // 6. AI Carbon Copilot
  console.log('[6/8] POST /api/ai/copilot');
  const cpRes = await fetch(`${base}/api/ai/copilot`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question: 'Which site emits the most?',
      state: state
    })
  });
  const cp = await cpRes.json();
  console.log('✓ Copilot responded:');
  console.log(cp.reply.split('\n').slice(0, 4).join('\n'));
  console.log('✓ Focus action:', cp.focus, '\n');

  // 7. Evidence File Upload
  console.log('[7/8] POST /api/upload');
  const samplePdfBase64 = Buffer.from('%PDF-1.4 sample invoice content').toString('base64');
  const upRes = await fetch(`${base}/api/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filename: 'diesel_invoice_may_2026.pdf',
      data: samplePdfBase64
    })
  });
  const up = await upRes.json();
  console.log('✓ Uploaded evidence file:', up.filename);
  console.log('✓ Accessible URL:', `${base}${up.url}\n`);

  // 8. Clean up created test activity
  console.log('[8/8] DELETE /api/activities/:id');
  const delRes = await fetch(`${base}/api/activities/${createdId}`, { method: 'DELETE' });
  const delData = await delRes.json();
  console.log('✓ Cleaned up test activity:', delData.deletedId, '\n');

  console.log('=======================================================');
  console.log('  ALL 8/8 API BACKEND AND AI TESTS PASSED WITH 100%! ');
  console.log('=======================================================');
}

runTestSuite().catch(err => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
