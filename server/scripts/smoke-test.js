const baseUrl = (
  process.argv[2] ||
  process.env.SMOKE_BASE_URL ||
  'http://localhost:4000'
).replace(/\/+$/, '');

async function run() {
  const failures = [];

  try {
    // 1. Health check + pgvector + stripped X-Powered-By
    const healthRes = await fetch(`${baseUrl}/api/health`);
    const healthBody = await healthRes.json().catch(() => null);
    if (healthRes.status !== 200) {
      failures.push(`GET /api/health returned ${healthRes.status} (expected 200)`);
    }
    if (
      healthBody?.status !== 'ok' ||
      healthBody?.db !== 'up' ||
      healthBody?.pgvector !== true
    ) {
      failures.push(
        `GET /api/health unexpected payload: ${JSON.stringify(healthBody)}`
      );
    }
    if (healthRes.headers.get('x-powered-by')) {
      failures.push('GET /api/health exposed X-Powered-By header');
    }

    // 2. Public items feed
    const itemsRes = await fetch(`${baseUrl}/api/items`);
    const itemsBody = await itemsRes.json().catch(() => null);
    if (itemsRes.status !== 200) {
      failures.push(`GET /api/items returned ${itemsRes.status} (expected 200)`);
    }
    if (!Array.isArray(itemsBody?.items)) {
      failures.push('GET /api/items did not return an items array');
    }

    // 3. Unauthenticated /api/auth/me must return 401
    const meRes = await fetch(`${baseUrl}/api/auth/me`);
    if (meRes.status !== 401) {
      failures.push(`GET /api/auth/me returned ${meRes.status} (expected 401)`);
    }
  } catch (err) {
    failures.push(`Network or runtime error hitting ${baseUrl}: ${err.message}`);
  }

  if (failures.length > 0) {
    console.error(`Smoke test FAILED for ${baseUrl}:`);
    for (const f of failures) {
      console.error(`  - ${f}`);
    }
    process.exit(1);
  }

  console.log(`Smoke test PASSED for ${baseUrl}`);
  console.log('  - GET /api/health: 200 (db up, pgvector true, no X-Powered-By)');
  console.log('  - GET /api/items: 200 (items array present)');
  console.log('  - GET /api/auth/me: 401 (auth enforced)');
}

run();
