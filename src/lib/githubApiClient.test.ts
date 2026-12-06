import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAiTrendingReposFromSearchPayloads,
  buildBackendApiUrl,
  fetchAiTrendingRepos,
  fetchGitHubMilestones,
  fetchGitHubRecentActivity,
  fetchGitHubRepoMetadata,
  fetchGitHubRepoPulse,
  fetchTopStarredRepos,
  GitHubApiClientError,
  mapGitHubCommitActivityToBuckets,
  readJsonResponseSafely,
  resetGitHubClientRateLimitForTesting,
  translateRepoDescriptionsSafely,
} from './githubApiClient';

test('buildBackendApiUrl joins base paths without double slashes', () => {
  assert.equal(buildBackendApiUrl('/api/github/top-starred?preset=all', '/'), '/api/github/top-starred?preset=all');
  assert.equal(
    buildBackendApiUrl('/api/github/top-starred?preset=all', '/vibeatlas'),
    '/vibeatlas/api/github/top-starred?preset=all'
  );
  assert.equal(
    buildBackendApiUrl('api/github/repo?repo=a/b', '/vibeatlas/'),
    '/vibeatlas/api/github/repo?repo=a/b'
  );
});

test('readJsonResponseSafely detects <!doctype html> without throwing SyntaxError', async () => {
  const htmlResp = new Response('<!doctype html><html><body>SPA</body></html>', {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
  const result = await readJsonResponseSafely<{ items: unknown[] }>(htmlResp);
  assert.equal(result.ok, false);
  assert.equal(result.isNonJsonHtml, true);
  assert.equal(result.data, null);

  // Even if content-type is missing or application/json, leading '<' HTML is caught safely
  const mislabeledHtmlResp = new Response('  <!DOCTYPE html><html></html>', {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
  const mislabeledResult = await readJsonResponseSafely<{ items: unknown[] }>(mislabeledHtmlResp);
  assert.equal(mislabeledResult.ok, false);
  assert.equal(mislabeledResult.isNonJsonHtml, true);
  assert.equal(mislabeledResult.data, null);
});

test('readJsonResponseSafely parses valid JSON cleanly', async () => {
  const jsonResp = new Response(JSON.stringify({ preset: 'all', items: [{ id: 1 }] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
  const result = await readJsonResponseSafely<{ preset: string; items: { id: number }[] }>(jsonResp);
  assert.equal(result.ok, true);
  assert.equal(result.isNonJsonHtml, false);
  assert.equal(result.data?.preset, 'all');
  assert.equal(result.data?.items[0]?.id, 1);
});

test('fetchTopStarredRepos falls back to direct GitHub API when /api returns <!doctype html>', async () => {
  const calledUrls: string[] = [];
  const mockFetch: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    calledUrls.push(url);

    if (url.includes('/api/github/top-starred')) {
      return new Response('<!doctype html><html><body>VibeAtlas SPA</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });
    }

    if (url.startsWith('https://api.github.com/search/repositories')) {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 101,
              full_name: 'openai/whisper',
              name: 'whisper',
              owner: { login: 'openai', avatar_url: 'https://avatars.githubusercontent.com/u/14957082' },
              description: 'Robust Speech Recognition',
              html_url: 'https://github.com/openai/whisper',
              homepage: '',
              stargazers_count: 80000,
              forks_count: 9500,
              open_issues_count: 120,
              language: 'Python',
              license: { spdx_id: 'MIT' },
              topics: ['ai', 'speech'],
              pushed_at: '2026-11-20T00:00:00Z',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    throw new Error(`Unexpected URL: ${url}`);
  };

  const result = await fetchTopStarredRepos('all', { fetchImpl: mockFetch });
  assert.equal(calledUrls.length, 2);
  assert.equal(result.source, 'github_direct');
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0]?.fullName, 'openai/whisper');
  assert.equal(result.items[0]?.stars, 80000);
  assert.equal(result.items[0]?.rank, 1);
});

test('fetchAiTrendingRepos falls back to direct GitHub Search when /api returns <!doctype html>', async () => {
  const mockFetch: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/api/github/ai-trending')) {
      return new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });
    }
    if (url.startsWith('https://api.github.com/search/repositories')) {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: 202,
              full_name: 'langchain-ai/langgraph',
              name: 'langgraph',
              owner: { login: 'langchain-ai', avatar_url: '' },
              description: 'Build resilient language agents as graphs',
              html_url: 'https://github.com/langchain-ai/langgraph',
              stargazers_count: 18000,
              forks_count: 2500,
              open_issues_count: 80,
              language: 'Python',
              license: { spdx_id: 'MIT' },
              topics: ['ai', 'agents'],
              created_at: new Date(Date.now() - 180 * 86_400_000).toISOString(),
              pushed_at: new Date().toISOString(),
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const result = await fetchAiTrendingRepos({ fetchImpl: mockFetch });
  assert.equal(result.source, 'github_direct');
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0]?.fullName, 'langchain-ai/langgraph');
  assert.ok(result.items[0]!.dailyStars >= 1);
});

test('buildAiTrendingReposFromSearchPayloads deduplicates and ranks by dailyStars', () => {
  const nowMs = Date.UTC(2026, 10, 27);
  const tenDaysAgo = new Date(nowMs - 10 * 86_400_000).toISOString();
  const hundredDaysAgo = new Date(nowMs - 100 * 86_400_000).toISOString();

  const { items } = buildAiTrendingReposFromSearchPayloads(
    [
      {
        id: 1,
        full_name: 'org/slow-giant',
        name: 'slow-giant',
        stargazers_count: 5000,
        created_at: hundredDaysAgo,
      },
      {
        id: 2,
        full_name: 'org/fast-rising',
        name: 'fast-rising',
        stargazers_count: 3000,
        created_at: tenDaysAgo,
      },
    ],
    [
      {
        id: 2,
        full_name: 'org/fast-rising',
        name: 'fast-rising',
        stargazers_count: 3000,
        created_at: tenDaysAgo,
      },
    ],
    {},
    nowMs
  );

  assert.equal(items.length, 2);
  assert.equal(items[0]?.fullName, 'org/fast-rising');
  assert.equal(items[0]?.dailyStars, 300);
  assert.equal(items[1]?.fullName, 'org/slow-giant');
  assert.equal(items[1]?.dailyStars, 50);
});

test('fetchGitHubRepoMetadata falls back on HTML and preserves structured 404 from backend', async () => {
  // 1. HTML fallback
  const fallbackFetch: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/api/github/repo')) {
      return new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });
    }
    return new Response(
      JSON.stringify({
        full_name: 'vercel/next.js',
        name: 'next.js',
        description: 'The React Framework',
        homepage: 'https://nextjs.org',
        html_url: 'https://github.com/vercel/next.js',
        stargazers_count: 130000,
        forks_count: 27000,
        license: { spdx_id: 'MIT' },
        language: 'JavaScript',
        topics: ['react', 'nextjs'],
        owner: { login: 'vercel' },
        pushed_at: '2026-11-26T00:00:00Z',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };
  const meta = await fetchGitHubRepoMetadata('vercel/next.js', { fetchImpl: fallbackFetch });
  assert.equal(meta.fullName, 'vercel/next.js');
  assert.equal(meta.stars, 130000);

  // 2. Structured backend 404 should not trigger redundant fallback
  let fallbackCalled = 0;
  const notFoundFetch: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/api/github/repo')) {
      return new Response(JSON.stringify({ error: 'GitHub repository "foo/bar" was not found.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    fallbackCalled += 1;
    return new Response('{}', { status: 404 });
  };
  await assert.rejects(
    () => fetchGitHubRepoMetadata('foo/bar', { fetchImpl: notFoundFetch }),
    (err: unknown) => err instanceof GitHubApiClientError && err.status === 404
  );
  assert.equal(fallbackCalled, 0);
});

test('fetchGitHubMilestones falls back to direct releases and commits on HTML response', async () => {
  const mockFetch: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/api/github/milestones')) {
      return new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });
    }
    if (url.endsWith('/releases?per_page=8')) {
      return new Response(
        JSON.stringify([
          {
            id: 11,
            tag_name: 'v1.2.0',
            name: 'Release 1.2.0',
            body: 'Added new MCP tools',
            html_url: 'https://github.com/acme/tool/releases/tag/v1.2.0',
            published_at: '2026-11-20T12:00:00Z',
            prerelease: false,
            draft: false,
            author: { login: 'alice' },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.endsWith('/commits?per_page=10')) {
      return new Response(
        JSON.stringify([
          {
            sha: 'abcdef1234567890',
            html_url: 'https://github.com/acme/tool/commit/abcdef1234567890',
            author: { login: 'bob' },
            commit: {
              message: 'fix: handle edge case\n\nmore details',
              author: { name: 'Bob', date: '2026-11-25T10:00:00Z' },
            },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const payload = await fetchGitHubMilestones('acme/tool', { fetchImpl: mockFetch });
  assert.equal(payload.repo, 'acme/tool');
  assert.equal(payload.releases.length, 1);
  assert.equal(payload.releases[0]?.tagName, 'v1.2.0');
  assert.equal(payload.commits.length, 1);
  assert.equal(payload.commits[0]?.shortSha, 'abcdef1');
});

test('translateRepoDescriptionsSafely handles HTML response gracefully without throwing', async () => {
  const mockFetch: typeof fetch = async () =>
    new Response('<!doctype html><html><body>404 SPA</body></html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' },
    });

  const outcome = await translateRepoDescriptionsSafely({
    targetLanguage: 'ko',
    items: [{ id: 1, text: 'Fast AI coding assistant' }],
    fetchImpl: mockFetch,
  });

  assert.equal(outcome.ok, false);
  assert.equal(outcome.errorCode, 'BACKEND_UNAVAILABLE');
  assert.deepEqual(outcome.translations, {});
});

test('fetchTopStarredRepos throws clean DATA_UNAVAILABLE error when APIs return 404 or 503 HTML maintenance pages', async () => {
  const html404Fetch: typeof fetch = async () =>
    new Response('<!doctype html><html><head><title>404 Not Found</title></head><body><h1>404</h1></body></html>', {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });

  await assert.rejects(
    () => fetchTopStarredRepos('all', { fetchImpl: html404Fetch }),
    (err: unknown) =>
      err instanceof GitHubApiClientError &&
      err.errorCode === 'DATA_UNAVAILABLE' &&
      err.message === 'Data unavailable' &&
      err.status === 404
  );

  // Also test HTTP 200 maintenance HTML page (e.g. proxy/captive portal/maintenance page returning 200 text/html)
  const html200MaintenanceFetch: typeof fetch = async () =>
    new Response('<html><body><h1>Service under maintenance</h1></body></html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' },
    });

  await assert.rejects(
    () => fetchTopStarredRepos('python', { fetchImpl: html200MaintenanceFetch }),
    (err: unknown) =>
      err instanceof GitHubApiClientError &&
      err.errorCode === 'DATA_UNAVAILABLE' &&
      err.message === 'Data unavailable'
  );
});

test('fetchAiTrendingRepos throws clean DATA_UNAVAILABLE error when direct API returns 200 or 404 HTML maintenance page', async () => {
  const htmlMaintenanceFetch: typeof fetch = async () =>
    new Response('<!doctype html><html><body>Maintenance</body></html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' },
    });

  await assert.rejects(
    () => fetchAiTrendingRepos({ fetchImpl: htmlMaintenanceFetch }),
    (err: unknown) =>
      err instanceof GitHubApiClientError &&
      err.errorCode === 'DATA_UNAVAILABLE' &&
      err.message === 'Data unavailable'
  );

  const html404Fetch: typeof fetch = async () =>
    new Response('<!doctype html><html><head><title>404 Not Found</title></head></html>', {
      status: 404,
      headers: { 'Content-Type': 'text/html' },
    });

  await assert.rejects(
    () => fetchAiTrendingRepos({ fetchImpl: html404Fetch }),
    (err: unknown) =>
      err instanceof GitHubApiClientError &&
      err.errorCode === 'DATA_UNAVAILABLE' &&
      err.message === 'Data unavailable' &&
      err.status === 404
  );
});

test('fetchGitHubRecentActivity falls back to direct GitHub commits and PRs when /api returns HTML', async () => {
  resetGitHubClientRateLimitForTesting();

  const mockFetch: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/api/github/recent-activity')) {
      return new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });
    }
    if (url.endsWith('/commits?per_page=8')) {
      return new Response(
        JSON.stringify([
          {
            sha: '1122334455667788',
            html_url: 'https://github.com/acme/agent/commit/1122334455667788',
            author: { login: 'alice' },
            commit: {
              message: 'feat: stream recent activity events',
              author: { name: 'Alice', date: '2026-11-28T06:00:00Z' },
            },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('/pulls?state=all')) {
      return new Response(
        JSON.stringify([
          {
            id: 501,
            number: 89,
            title: 'fix: handle GitHub rate limit gracefully',
            state: 'closed',
            merged_at: '2026-11-28T06:45:00Z',
            updated_at: '2026-11-28T06:45:00Z',
            created_at: '2026-11-28T05:00:00Z',
            draft: false,
            user: { login: 'bob' },
            html_url: 'https://github.com/acme/agent/pull/89',
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const payload = await fetchGitHubRecentActivity('acme/agent', { fetchImpl: mockFetch });
  assert.equal(payload.repo, 'acme/agent');
  assert.equal(payload.commits.length, 1);
  assert.equal(payload.commits[0]?.shortSha, '1122334');
  assert.equal(payload.pullRequests.length, 1);
  assert.equal(payload.pullRequests[0]?.number, 89);
  assert.equal(payload.pullRequests[0]?.state, 'merged');
});

test('fetchGitHubRecentActivity catches Rate exceeded 403/429, applies cooldown, and falls back cleanly', async () => {
  resetGitHubClientRateLimitForTesting();
  let directCalls = 0;

  const rateLimitedFetch: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/api/github/recent-activity')) {
      return new Response(
        JSON.stringify({
          error: 'Rate exceeded. GitHub API rate limit reached.',
          resetAtIso: new Date(Date.now() + 90_000).toISOString(),
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      );
    }
    directCalls += 1;
    return new Response(JSON.stringify({ message: 'API rate limit exceeded' }), {
      status: 403,
      headers: {
        'Content-Type': 'application/json',
        'x-ratelimit-remaining': '0',
      },
    });
  };

  await assert.rejects(
    () => fetchGitHubRecentActivity('acme/limited', { fetchImpl: rateLimitedFetch }),
    (err: unknown) =>
      err instanceof GitHubApiClientError &&
      err.errorCode === 'RATE_LIMITED' &&
      err.status === 429
  );
  // Backend already returned structured 429, so cooldown prevented direct spam calls
  assert.equal(directCalls, 0);

  resetGitHubClientRateLimitForTesting();
});

test('fetchGitHubRepoMetadata fetches contributorsCount via Link pagination without failing on 403 contributors error', async () => {
  const mockWithContributors: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/api/github/repo')) {
      return new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });
    }
    if (url.includes('/contributors')) {
      return new Response(JSON.stringify([{ login: 'alice' }]), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          Link: '<https://api.github.com/repositories/1/contributors?per_page=1&page=2>; rel="next", <https://api.github.com/repositories/1/contributors?per_page=1&page=193>; rel="last"',
        },
      });
    }
    return new Response(
      JSON.stringify({
        full_name: 'acme/awesome-ai',
        name: 'awesome-ai',
        description: 'Awesome AI',
        html_url: 'https://github.com/acme/awesome-ai',
        stargazers_count: 5400,
        forks_count: 420,
        open_issues_count: 19,
        subscribers_count: 88,
        default_branch: 'main',
        archived: false,
        license: { spdx_id: 'MIT' },
        owner: { login: 'acme' },
        pushed_at: '2026-11-28T00:00:00Z',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const withContributors = await fetchGitHubRepoMetadata('acme/awesome-ai', {
    fetchImpl: mockWithContributors,
  });
  assert.equal(withContributors.contributorsCount, 193);
  assert.equal(withContributors.openIssues, 19);

  const mockTooLargeContributors: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/api/github/repo')) {
      return new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });
    }
    if (url.includes('/contributors')) {
      return new Response(
        JSON.stringify({ message: 'The history or contributor list is too large to list contributors' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        full_name: 'torvalds/linux',
        name: 'linux',
        description: 'Linux kernel',
        html_url: 'https://github.com/torvalds/linux',
        stargazers_count: 180000,
        forks_count: 54000,
        open_issues_count: 410,
        subscribers_count: 8500,
        default_branch: 'master',
        archived: false,
        license: { spdx_id: 'GPL-2.0' },
        owner: { login: 'torvalds' },
        pushed_at: '2026-11-28T00:00:00Z',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const tooLarge = await fetchGitHubRepoMetadata('torvalds/linux', {
    fetchImpl: mockTooLargeContributors,
  });
  assert.equal(tooLarge.openIssues, 410);
  assert.equal(tooLarge.contributorsCount, null);
});

test('fetchGitHubRepoMetadata parses repository languages byte map and survives /languages failure', async () => {
  const mockWithLanguages: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/api/github/repo')) {
      return new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });
    }
    if (url.includes('/contributors')) {
      return new Response(JSON.stringify([{ login: 'bob' }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('/languages')) {
      return new Response(
        JSON.stringify({
          TypeScript: 245000,
          Python: 82000,
          Rust: 41000,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        full_name: 'acme/polyglot-ai',
        name: 'polyglot-ai',
        description: 'Polyglot toolkit',
        html_url: 'https://github.com/acme/polyglot-ai',
        stargazers_count: 1800,
        forks_count: 140,
        open_issues_count: 8,
        subscribers_count: 42,
        default_branch: 'main',
        archived: false,
        license: { spdx_id: 'MIT' },
        language: 'TypeScript',
        owner: { login: 'acme' },
        pushed_at: '2026-11-28T00:00:00Z',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const withLangs = await fetchGitHubRepoMetadata('acme/polyglot-ai', {
    fetchImpl: mockWithLanguages,
  });
  assert.deepEqual(withLangs.languages, {
    TypeScript: 245000,
    Python: 82000,
    Rust: 41000,
  });

  const mockFailedLanguages: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/api/github/repo')) {
      return new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });
    }
    if (url.includes('/contributors')) {
      return new Response(JSON.stringify([]), {
        status: 204,
      });
    }
    if (url.includes('/languages')) {
      return new Response(JSON.stringify({ message: 'Forbidden' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(
      JSON.stringify({
        full_name: 'acme/no-lang-endpoint',
        name: 'no-lang-endpoint',
        description: 'Repo',
        html_url: 'https://github.com/acme/no-lang-endpoint',
        stargazers_count: 90,
        forks_count: 5,
        open_issues_count: 2,
        subscribers_count: 10,
        default_branch: 'main',
        archived: false,
        license: { spdx_id: 'Apache-2.0' },
        language: 'Rust',
        owner: { login: 'acme' },
        pushed_at: '2026-11-28T00:00:00Z',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const failedLangs = await fetchGitHubRepoMetadata('acme/no-lang-endpoint', {
    fetchImpl: mockFailedLanguages,
  });
  assert.equal(failedLangs.language, 'Rust');
  assert.equal(failedLangs.languages, null);
});

test('mapGitHubCommitActivityToBuckets normalizes and sorts weekly commit activity buckets', () => {
  const buckets = mapGitHubCommitActivityToBuckets([
    { week: 1795910400, total: 9, days: [1, 2, 0, 3, 1, 2, 0] },
    { week: 1795305600, days: [2, 1, 0, 0, 1, 0, 0] },
    { week: -5, total: 10, days: [] },
    null,
  ]);

  assert.equal(buckets.length, 2);
  assert.equal(buckets[0]?.weekStartSec, 1795305600);
  assert.equal(buckets[0]?.total, 4);
  assert.deepEqual(buckets[0]?.days, [2, 1, 0, 0, 1, 0, 0]);
  assert.equal(buckets[1]?.weekStartSec, 1795910400);
  assert.equal(buckets[1]?.total, 9);
});

test('fetchGitHubRepoPulse falls back to direct GitHub /stats/commit_activity and handles 202 pending stats', async () => {
  resetGitHubClientRateLimitForTesting();

  // 1. Direct fallback with 200 /stats/commit_activity
  const calledStatsUrls: string[] = [];
  const stats200Fetch: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    calledStatsUrls.push(url);
    if (url.includes('/api/github/pulse')) {
      return new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });
    }
    if (url.endsWith('/stats/commit_activity')) {
      return new Response(
        JSON.stringify([
          { week: 1795305600, total: 7, days: [1, 1, 1, 1, 1, 1, 1] },
          { week: 1795910400, total: 12, days: [2, 2, 2, 2, 2, 1, 1] },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const okPulse = await fetchGitHubRepoPulse('acme/pulse-ok', { fetchImpl: stats200Fetch });
  assert.equal(calledStatsUrls.length, 2);
  assert.equal(okPulse.repo, 'acme/pulse-ok');
  assert.equal(okPulse.statsPending, false);
  assert.equal(okPulse.weeklyCommitActivity.length, 2);
  assert.equal(okPulse.weeklyCommitActivity[1]?.total, 12);

  // 2. Direct 202 Accepted on /stats/commit_activity triggers /commits?per_page=30 fallback
  const pendingFetch: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/api/github/pulse')) {
      return new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });
    }
    if (url.endsWith('/stats/commit_activity')) {
      return new Response(JSON.stringify({}), {
        status: 202,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.endsWith('/commits?per_page=30')) {
      return new Response(
        JSON.stringify([
          {
            sha: 'deadbeef12345678',
            html_url: 'https://github.com/acme/pulse-pending/commit/deadbeef12345678',
            author: { login: 'alice' },
            commit: {
              message: 'feat: initial pulse commit',
              author: { name: 'Alice', date: '2026-12-04T11:00:00Z' },
            },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const pendingPulse = await fetchGitHubRepoPulse('acme/pulse-pending', { fetchImpl: pendingFetch });
  assert.equal(pendingPulse.statsPending, true);
  assert.equal(pendingPulse.weeklyCommitActivity.length, 0);
  assert.equal(pendingPulse.recentCommits.length, 1);
  assert.equal(pendingPulse.pushedAt, '2026-12-04T11:00:00Z');

  // 3. Structured backend 429 rate-limit short-circuits cleanly
  let directHitAfter429 = 0;
  const rateLimitedPulseFetch: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/api/github/pulse')) {
      return new Response(
        JSON.stringify({
          error: 'GitHub API rate limit reached while loading repository pulse.',
          resetAtIso: new Date(Date.now() + 60_000).toISOString(),
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      );
    }
    directHitAfter429 += 1;
    return new Response('{}', { status: 403 });
  };

  await assert.rejects(
    () => fetchGitHubRepoPulse('acme/pulse-rate-limit', { fetchImpl: rateLimitedPulseFetch }),
    (err: unknown) =>
      err instanceof GitHubApiClientError &&
      err.errorCode === 'RATE_LIMITED' &&
      err.status === 429
  );
  assert.equal(directHitAfter429, 0);
  resetGitHubClientRateLimitForTesting();
});

