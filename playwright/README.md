# Playwright tests for curiosity-frontend

This directory contains Playwright tests for the Curiosity RHEL usage view against the Red Hat Stage environment.

The suite uses real Stage authentication and can either mock the RHSM APIs or call the Stage APIs.

## What the suite covers

- RHEL navigation and page-object usage
- RHSM inventory, tally, capacity, billing account, and subscription route mocking
- Chart rendering, axes, tooltips, empty states, errors, loading, and visual snapshots
- Toolbar filters and filter reset across the Subscriptions product destinations
- A small set of live Stage integration checks

The mocked tests control RHSM responses, but the browser, application assets, authentication, and any unmocked requests still use Stage.

## Layout

```text
playwright/
├── global-setup.ts                 # Authenticates once and writes storage state
├── specs/
│   ├── basic-navigation.spec.ts    # Basic RHEL page checks
│   ├── rhel-usage.spec.ts          # Controlled RHSM feature tests
│   ├── rhel-usage-live.spec.ts     # Live Stage integration checks
│   ├── rhel-usage-visual.spec.ts   # Chart visual regression
│   └── toolbar-filter-reset.spec.ts # Filter reset across product destinations
├── pages/
│   ├── product-page.ts             # Shared product view object and destination list
│   └── rhel-page.ts                # RHEL page object and shared locators
├── helpers/
│   ├── chart-utils.ts              # Chart and tooltip helpers
│   ├── rhsm-mocks.ts               # RHSM route mocking helpers
│   ├── test-fixtures.ts            # chartUtils, mocker, productPage, and rhelPage fixtures
│   └── types.ts                    # RHSM response types
├── fixtures/
│   ├── instances.json
│   ├── tally.json
│   └── capacity.json
└── README.md
```

The Playwright configuration is at the repository root in `playwright.config.ts`. Authentication state is written to `playwright/.auth/user.json`; this path is ignored by Git.

## Prerequisites

Use a Node.js version supported by the repository (`>=22.23.2`), install dependencies, and install the Chromium browser:

```bash
npm ci
npx playwright install chromium
```

The suite targets `https://console.stage.redhat.com` by default. Override that with `PLAYWRIGHT_BASE_URL`. No proxy is used unless `PLAYWRIGHT_PROXY_SERVER` is set. On the Red Hat corporate network, set it to `http://squid.corp.redhat.com:3128`.

## Authentication

Set both Stage credentials before running tests:

```bash
export E2E_USER="your-stage-username"
export E2E_PASSWORD="your-stage-password"
```

`globalSetup` launches Chromium, disables the cookie prompt, signs in once, and saves the reusable storage state. Test contexts reuse that state; test files should not perform a fresh login. Each spec disables the cookie prompt before navigation because routes from the global setup page are not carried into test pages.

Do not commit credentials or `playwright/.auth/user.json`.

## Running tests

Run the complete suite:

```bash
npm run test:e2e
npm run test:e2e:typecheck
```

The complete suite includes live Stage tests and requires Stage data. For a readable console report, override the configured HTML reporter:

```bash
npx playwright test --reporter=list
```

Run only the controlled checks:

```bash
npm run test:e2e:mocked
```

Run the controlled feature specs:

```bash
npx playwright test specs/basic-navigation.spec.ts specs/rhel-usage.spec.ts
```

Run the live Stage specs explicitly:

```bash
npx playwright test specs/rhel-usage-live.spec.ts --grep @live
```

Run the live Stage checks explicitly:

```bash
npm run test:e2e:live
```

Useful development modes:

```bash
# Browser visible
npx playwright test specs/rhel-usage.spec.ts --headed

# Playwright UI mode
npx playwright test specs/rhel-usage.spec.ts --ui

# Inspector
npx playwright test specs/rhel-usage.spec.ts --debug

# One test by title
npx playwright test specs/rhel-usage.spec.ts -g "chart renders with default mock data"
```

The current configuration runs with one worker by default. Increase workers only when the Stage environment and the tests being run can safely handle parallel requests.

## Reports and traces

Normal runs use the HTML reporter:

```bash
npx playwright test specs/rhel-usage.spec.ts
npx playwright show-report
```

Tracing is retained for failed tests by default. Enable the same behavior explicitly for a diagnostic run with `retain-on-failure`:

```bash
npx playwright test specs/rhel-usage-live.spec.ts --trace retain-on-failure
TRACE_PATH=$(find test-results -name trace.zip -print -quit)
npx playwright show-trace "$TRACE_PATH"
```

Screenshots and reports are runtime artifacts and are ignored by Git. Visual baselines are stored beside their specs under `*-snapshots/`.

## Authentication and test boundaries

There are three useful test boundaries in this suite:

1. RHSM-mocked tests exercise Curiosity UI behavior with controlled responses. They still use the authenticated Stage page.
2. Hybrid tests use Stage authentication and selected mocked RHSM responses for edge cases.
3. Live Stage tests validate the current Stage backend and are inherently data- and environment-dependent.

Keep live tests separate from deterministic UI checks. A live test should not be used to prove a fixed value, row count, or pagination state unless the Stage data is provisioned and controlled for that test.

## RHSM mocking

Register routes before navigating:

```typescript
import { test, expect } from './helpers/test-fixtures';
import { RHEL_METRIC, RHEL_PRODUCT } from './pages/rhel-page';

test('renders controlled chart data', async ({ rhelPage, mocker, chartUtils }) => {
  await mocker.mockInstances(RHEL_PRODUCT);
  await mocker.mockTally(RHEL_PRODUCT, RHEL_METRIC);
  await mocker.mockCapacity(RHEL_PRODUCT);

  await rhelPage.goto();
  await chartUtils.waitForChart();
  await chartUtils.assertHasData();

  await expect(rhelPage.chartArea).toBeVisible();
});
```

Available core methods:

```typescript
await mocker.mockInstances(productId, options?);
await mocker.mockTally(productId, metricId?, options?);
await mocker.mockCapacity(productId, options?);
await mocker.mockSubscriptions(productId, options?);
await mocker.mockBillingAccounts(productId, ids);
await mocker.failUnmockedInstances(productId);
```

`mockInstances` accepts a `query` option that restricts the mock to requests carrying those query
parameters. A `null` value requires the parameter to be absent, so an unfiltered response and a
filtered response can be registered side by side:

```typescript
await mocker.failUnmockedInstances(RHEL_PRODUCT);
await mocker.mockInstances(RHEL_PRODUCT, { data: allRows, query: { sla: null } });
await mocker.mockInstances(RHEL_PRODUCT, { data: premiumRows, query: { sla: 'Premium' } });
```

A mock registered with `query` answers only that combination, so a request carrying any other
combination reaches the real environment and fills the table with live rows. `failUnmockedInstances`
closes that gap: register it **before** the `mockInstances` calls, and anything they do not answer
fails with a `MOCK_MISSING` response that names the URL in the test output. It is scoped to the
instances endpoint on purpose — `opt-in`, `version`, and the guests endpoint are left to pass
through.

`mockBillingAccounts` answers both the instances and the subscriptions billing-account endpoints
with the same identifiers. Products that load billing accounts on page load, such as ROSA, ELS
On-Demand, Advanced Cluster Security, and OpenShift AI, do not render their view until that
response arrives.

Common scenario helpers:

```typescript
await mocker.mockEmptyInstances(productId);
await mocker.mockEmptyTally(productId, metricId?);
await mocker.mockError(pattern, statusCode?, message?);
await mocker.mockSlowApi(pattern, delay?, data?);
await mocker.mockLargeInstancesDataset(productId, count?);
await mocker.mockTallyWithSpike(productId, metricId?, options?);
await mocker.mockTallyWithGaps(productId, metricId?, options?);
await mocker.mockCompleteScenario(productId, 'populated' | 'empty' | 'error');
```

Example custom response:

```typescript
await mocker.mockTally(RHEL_PRODUCT, RHEL_METRIC, {
  data: {
    data: [
      { date: '2026-04-01T00:00:00Z', value: 100, has_data: true },
      { date: '2026-04-02T00:00:00Z', value: 150, has_data: true }
    ],
    meta: {
      count: 2,
      product: RHEL_PRODUCT,
      granularity: 'daily',
      metric_id: RHEL_METRIC
    }
  }
});
```

`category` and `granularity` options restrict which request is matched; they do not filter the response body. If either option is supplied, the request must contain the same query parameter. Set the corresponding UI filter before navigation or provide a mock without that restriction.

Mocks are page-scoped. Register a fresh set of routes in each test and use a fresh test page when switching between mocked and live behavior.

## Page objects and fixtures

Use the shared fixtures instead of constructing helpers manually:

```typescript
import { test } from './helpers/test-fixtures';
import { RHEL_METRIC, RHEL_PRODUCT } from './pages/rhel-page';

test('shows a mocked instance', async ({ rhelPage, mocker }) => {
  await mocker.mockInstances(RHEL_PRODUCT);
  await mocker.mockTally(RHEL_PRODUCT, RHEL_METRIC);
  await mocker.mockCapacity(RHEL_PRODUCT);

  await rhelPage.goto();
  await rhelPage.navigateToInstances();
  await rhelPage.expectInstanceVisible('virtual_host.example.com');
});
```

`RHELPage` owns navigation and RHEL-specific locators. `ChartUtils` is scoped to the RHEL chart fixture and provides chart waits, axis access, tooltip access, and visual-stability helpers.

For a case that runs across several products, use the `productPage` factory fixture with a
destination from `pages/product-page.ts`. `ProductPage` owns the route, the toolbar filters, and
the instances table that every product view shares:

```typescript
test('clears the SLA filter', async ({ mocker, productPage }) => {
  const view = productPage('RhelSAP');

  await mocker.mockInstances(view.productId, { data: allRows, query: { sla: null } });
  await view.goto();
  await view.navigateToInstances();
  await view.selectFilterValue('sla', 'Premium');
  await view.resetFilters();
});
```

The destination keys match the `iqe-curiosity-plugin` destination names, so a migrated plugin test
keeps its product list readable. `selectFilterValue` works whether the view shows its filter fields
side by side or behind the category select, so a spec does not depend on the SLA/Usage/Type feature
flags.

Prefer page-object methods, accessible roles, and existing `data-test` attributes. The chart helpers currently inspect application-specific SVG structure, so chart markup changes may require helper updates.

## Chart helpers

```typescript
await chartUtils.waitForChart();
await chartUtils.assertHasData();
await chartUtils.assertIsEmpty();

const xLabels = await chartUtils.getXAxisLabels();
const yLabels = await chartUtils.getYAxisLabels();
const yValues = await chartUtils.getYAxisValues();
const yMax = await chartUtils.getYAxisMaxValue();

await chartUtils.hoverDataPoint(0);
const tooltip = await chartUtils.getTooltipData();
```

The tooltip sweep is an interaction helper. It relies on pixel movement and timing, and should be used for interaction coverage rather than as the sole source of exact API-value validation. Formatted values such as abbreviated thousands or decimal values require explicit parsing and should not be compared using integer parsing.

For exact API/UI comparisons, capture the relevant response before navigation and compare it with the rendered result:

```typescript
const responsePromise = page.waitForResponse(
  response => response.url().includes('/api/rhsm-subscriptions/v1/tally/') && response.ok()
);

await rhelPage.goto();
const response = await responsePromise;
const apiData = await response.json();
```

## Visual regression

Visual tests use fixed mocked data and Chromium. Playwright keeps baselines per operating system because text and pixel rendering can differ across platforms. From the repository root, run the test without updating baselines to check the current system:

```bash
npx playwright test specs/rhel-usage-visual.spec.ts
```

To deliberately regenerate the baseline for the OS where the command runs, use:

```bash
npm run test:e2e:visual:update
```

When the host OS is macOS and you need to regenerate the Linux baseline, run the npm script that launches Playwright in a Podman Linux container:

```bash
npm run test:e2e:visual:update:linux:container
```

The container uses the matching Playwright Linux image and a separate named volume for Linux `node_modules`; the updated PNG is written into `playwright/specs/rhel-usage-visual.spec.ts-snapshots/`. This requires Podman, Stage credentials (`E2E_USER` and `E2E_PASSWORD`), and access to the configured Stage URL. Set `PLAYWRIGHT_PROXY_SERVER` when the network requires a proxy. Generate Darwin baselines on macOS or a macOS runner; a Linux container cannot reproduce macOS rendering.

Review updated PNGs as part of the change and commit the baseline for each supported OS. Do not update snapshots merely to make a failing test pass.

## Troubleshooting

### Authentication fails

Confirm both variables are set and that the Stage URL is reachable. If `PLAYWRIGHT_PROXY_SERVER` is set, confirm that proxy is reachable too:

```bash
test -n "$E2E_USER" && echo "E2E_USER is set"
test -n "$E2E_PASSWORD" && echo "E2E_PASSWORD is set"
```

The authentication state is regenerated by `globalSetup` for each Playwright invocation.

### A mock is not being used

- Register the route before `rhelPage.goto()`.
- Confirm the product and metric match the request path.
- If `category` or `granularity` is specified, confirm the request query parameter matches exactly.
- Attach a `page.on('request')` listener while diagnosing to inspect outgoing requests.

### A chart assertion is unstable

Wait for the chart with `chartUtils.waitForChart()` before reading SVG content. Use `waitForChartStable()` for screenshots. Avoid adding arbitrary sleeps to tests; prefer a locator assertion or a response wait for the state being tested.

## Current limitations

- All tests require Stage authentication, including RHSM-mocked tests.
- Live Stage tests depend on external data and are not suitable as deterministic CI checks.
- Playwright is not currently invoked by `npm test` or the repository CI workflow.
- The suite does not yet provide a separate local app project.

These limitations should be addressed before treating this directory as the repository-wide E2E testing standard.

## Further reading

- [Playwright documentation](https://playwright.dev/docs)
- [Playwright best practices](https://playwright.dev/docs/best-practices)
- [Locators](https://playwright.dev/docs/locators)
- [Assertions](https://playwright.dev/docs/test-assertions)
- [Fixtures](https://playwright.dev/docs/test-fixtures)
