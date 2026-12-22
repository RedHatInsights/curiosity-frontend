/**
 * toolbar-TC006 - Instances table returns to the same rows after filters are cleared.
 *
 * Migrated from the `iqe-curiosity-plugin` test `test_verify_data_integrity_filter_reset`. The
 * plugin test reads a shared live account, so it tolerates rows that appear between the two
 * reads. Here the Premium and Standard responses are controlled, the Premium response before and
 * after the reset is the same, and the comparison is exact.
 */

import { disableCookiePrompt } from '@redhat-cloud-services/playwright-test-auth';
import { test, expect } from '../helpers/test-fixtures';
import type { RhsmMocker } from '../helpers/rhsm-mocks';
import type { Instance, InstancesData } from '../helpers/types';
import { DESTINATIONS, type DestinationName, type ProductDestination } from '../pages/product-page';

const SLA_DESTINATIONS: DestinationName[] = [
  'RhelAll',
  'RedHatOpenShift',
  'Satellite',
  'RhelSAP',
  'RhelEUS',
  'RhelHA',
  'RhelRS',
  'RhelELSAnnual'
];

const BILLING_DESTINATIONS: DestinationName[] = [
  'RhelELSOnDemand',
  'RedHatAdvancedClusterSecurity',
  'RedHatOpenShiftAI'
];

const DEFAULT_SLA_LABEL = 'Premium';
const FILTERED_SLA_LABEL = 'Standard';
const AWS_PROVIDER = 'aws';
const AWS_PROVIDER_LABEL = 'Amazon Web Services';
const BILLING_PROVIDER_PLACEHOLDER = 'Filter by purchased through';
const BILLING_ACCOUNT_PLACEHOLDER = 'Select account';
const AWS_ACCOUNTS = ['aws-000000000001', 'aws-000000000002'];
const AZURE_ACCOUNT = 'azure-000000000001';

const buildInstance = (
  destination: ProductDestination,
  index: number,
  overrides: Partial<Instance> = {}
): Instance => ({
  id: `filter-reset-id-${index}`,
  instance_id: `filter-reset-instance-${index}`,
  display_name: `filter-reset-${index}.example.com`,
  inventory_id: `filter-reset-inventory-${index}`,
  subscription_manager_id: `filter-reset-sm-${index}`,
  last_seen: '2026-04-08T12:00:00.000Z',
  measurements: destination.metrics.map((_metric, metricIndex) => index + metricIndex + 1),
  number_of_guests: 0,
  category: 'physical',
  ...overrides
});

const buildInstancesResponse = (destination: ProductDestination, instances: Instance[]): InstancesData => ({
  data: instances,
  links: { first: '', last: '' },
  meta: {
    count: instances.length,
    product: destination.productId,
    measurements: [...destination.metrics]
  }
});

/**
 * Serve the graph and subscriptions responses so the view renders without reaching Stage.
 *
 * Call before registering the instances mocks. The guard it installs first answers any instances
 * request the test did not account for, so a missing mock fails here instead of quietly filling
 * the table with live rows.
 */
const mockProductView = async (mocker: RhsmMocker, destination: ProductDestination): Promise<void> => {
  await mocker.failUnmockedInstances(destination.productId);
  await Promise.all(destination.metrics.map(metric => mocker.mockTally(destination.productId, metric)));
  await mocker.mockCapacity(destination.productId);
  await mocker.mockSubscriptions(destination.productId);
};

test.beforeEach(async ({ page }) => {
  await disableCookiePrompt(page);
});

test.describe('Toolbar filter reset', () => {
  SLA_DESTINATIONS.forEach(name => {
    const destination = DESTINATIONS[name];

    test(`restores the ${name} instances table after the SLA filter is reset to Premium`, async ({
      mocker,
      productPage
    }) => {
      const view = productPage(name);
      const premium = [0, 1, 2].map(index => buildInstance(destination, index));
      const standard = [premium[0]];

      await mockProductView(mocker, destination);
      await mocker.mockInstances(destination.productId, {
        data: buildInstancesResponse(destination, premium),
        query: { sla: DEFAULT_SLA_LABEL }
      });
      await mocker.mockInstances(destination.productId, {
        data: buildInstancesResponse(destination, standard),
        query: { sla: FILTERED_SLA_LABEL }
      });

      await view.goto();
      await view.navigateToInstances();
      // Only the permanent `sla=Premium` default returns this row count.
      await view.expectInstanceRowCount(premium.length);
      const slaToggle = await view.revealFilter('sla');
      await expect(slaToggle).toHaveText(DEFAULT_SLA_LABEL);
      const beforeFiltering = await view.readInstanceRows();

      // Only the mock registered for `sla=Standard` returns this row count.
      await view.selectFilterValue('sla', FILTERED_SLA_LABEL);
      await expect(view.filterToggle('sla')).toHaveText(FILTERED_SLA_LABEL);
      await view.expectInstanceRowCount(standard.length);

      await view.resetFilters();
      await expect(view.filterToggle('sla')).toHaveText(DEFAULT_SLA_LABEL);
      await view.expectInstanceRowCount(premium.length);
      await expect.poll(() => view.readInstanceRows()).toEqual(beforeFiltering);
    });
  });

  BILLING_DESTINATIONS.forEach(name => {
    const destination = DESTINATIONS[name];

    test(`restores the ${name} instances table after the billing filters are cleared`, async ({
      mocker,
      productPage
    }) => {
      const view = productPage(name);
      const [defaultAccount, selectedAccount] = AWS_ACCOUNTS;
      const billing = (billingAccountId: string, billingProvider: string) => ({
        billing_account_id: billingAccountId,
        billing_provider: billingProvider
      });
      const unfiltered = [
        buildInstance(destination, 0, billing(defaultAccount, AWS_PROVIDER)),
        buildInstance(destination, 1, billing(selectedAccount, AWS_PROVIDER)),
        buildInstance(destination, 2, billing(selectedAccount, AWS_PROVIDER)),
        buildInstance(destination, 3, billing(AZURE_ACCOUNT, 'azure'))
      ];
      const onDefaultAccount = [unfiltered[0]];
      const onSelectedAccount = [unfiltered[1], unfiltered[2]];

      await mockProductView(mocker, destination);
      await mocker.mockBillingAccounts(destination.productId, [
        billing(defaultAccount, AWS_PROVIDER),
        billing(selectedAccount, AWS_PROVIDER),
        billing(AZURE_ACCOUNT, 'azure')
      ]);
      await mocker.mockInstances(destination.productId, {
        data: buildInstancesResponse(destination, unfiltered),
        query: { billing_provider: null, billing_account_id: null }
      });
      await mocker.mockInstances(destination.productId, {
        data: buildInstancesResponse(destination, onDefaultAccount),
        query: { billing_provider: AWS_PROVIDER, billing_account_id: defaultAccount }
      });
      await mocker.mockInstances(destination.productId, {
        data: buildInstancesResponse(destination, onSelectedAccount),
        query: { billing_provider: AWS_PROVIDER, billing_account_id: selectedAccount }
      });

      await view.goto();
      await view.navigateToInstances();
      await view.expectInstanceRowCount(unfiltered.length);
      const beforeFiltering = await view.readInstanceRows();

      // Choosing a provider also applies that provider's first account.
      await view.selectFilterValue('billing_provider', AWS_PROVIDER_LABEL);
      await expect(view.filterToggle('billing_provider')).toHaveText(AWS_PROVIDER_LABEL);
      await expect(view.filterToggle('billing_account_id')).toHaveText(defaultAccount);
      await view.expectInstanceRowCount(onDefaultAccount.length);

      // Only the mock registered for this provider and account pair returns this row count.
      await view.selectFilterValue('billing_account_id', selectedAccount);
      await expect(view.filterToggle('billing_account_id')).toHaveText(selectedAccount);
      await view.expectInstanceRowCount(onSelectedAccount.length);

      await view.resetFilters();
      await expect(view.filterToggle('billing_provider')).toHaveText(BILLING_PROVIDER_PLACEHOLDER);
      await expect(view.filterToggle('billing_account_id')).toHaveText(BILLING_ACCOUNT_PLACEHOLDER);
      await view.expectInstanceRowCount(unfiltered.length);
      await expect.poll(() => view.readInstanceRows()).toEqual(beforeFiltering);
    });
  });
});
