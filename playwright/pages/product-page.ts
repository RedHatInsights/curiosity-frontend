import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Toolbar filter fields a Subscriptions product view can expose.
 */
export type ToolbarFilterId = 'sla' | 'usage' | 'category' | 'billing_provider' | 'billing_account_id';

const PRODUCT_BASE_PATH = '/subscriptions/usage';
const INSTANCES_TABLE_NAME = 'Subscriptions systems inventory table.';
const SKELETON_TABLE_CLASS = 'curiosity-skeleton-table';
const SELECT_OPTION = '.curiosity-select-pf__option';
const RESET_FILTERS_NAME = 'Reset filters';
const GROUP_VARIANT_TEST_ID = 'toolbarFieldGroupVariant';
const SELECT_CATEGORY_TEST_ID = 'toolbarFieldSelectCategory';

/**
 * Click the option whose title matches, reporting the rendered titles when it is missing.
 *
 * @param options - Options of the expanded select.
 * @param label - Option title to select.
 */
const chooseOption = async (options: Locator, label: string): Promise<void> => {
  const titles = (await options.allInnerTexts()).map(title => title.trim());
  const index = titles.indexOf(label);

  expect(index, `Expected option "${label}" among [${titles.join(', ')}]`).toBeGreaterThanOrEqual(0);
  await options.nth(index).click();
};

/**
 * Toolbar field identifiers paired with the category title that reveals them.
 *
 * A product view renders its filter fields either side by side, or behind the category select. The
 * category title is only needed for the second layout, and only for fields the category select
 * offers. The billing account field has none: it is rendered by the billing provider field, so it
 * is displayed whenever that field is.
 */
const FILTER_FIELDS: Record<ToolbarFilterId, { testId: string; categoryTitle?: string }> = {
  sla: { testId: 'toolbarFieldSla', categoryTitle: 'SLA' },
  usage: { testId: 'toolbarFieldUsage', categoryTitle: 'Usage' },
  category: { testId: 'toolbarFieldCategory', categoryTitle: 'Type' },
  billing_provider: { testId: 'toolbarFieldBillingProvider', categoryTitle: 'Purchased through' },
  billing_account_id: { testId: 'toolbarFieldBillingAccount' }
};

export interface ProductDestination {
  /** Product group segment of the application route. */
  productGroup: 'openshift' | 'rhel';
  /** RHSM product identifier, also the last segment of the application route. */
  productId: string;
  /** Label the variant dropdown shows once the view has resolved the route. */
  variantLabel: string;
  /** Metric identifiers the view requests, in instances measurement column order. */
  metrics: string[];
  /** Title of the tab that holds the instances table. */
  instancesTabName: string;
}

const INSTANCES_TAB = 'Current instances';
const MONTHLY_INSTANCES_TAB = 'Current monthly instances';

/**
 * Product views keyed by the `iqe-curiosity-plugin` destination they were migrated from.
 */
export const DESTINATIONS = {
  RhelAll: {
    productGroup: 'rhel',
    productId: 'RHEL for x86',
    variantLabel: 'RHEL for x86',
    metrics: ['Sockets'],
    instancesTabName: INSTANCES_TAB
  },
  RedHatOpenShift: {
    productGroup: 'openshift',
    productId: 'OpenShift Container Platform',
    variantLabel: 'Container Platform (Annual)',
    metrics: ['Cores', 'Sockets'],
    instancesTabName: INSTANCES_TAB
  },
  Satellite: {
    productGroup: 'rhel',
    productId: 'Satellite Server',
    variantLabel: 'Satellite Server',
    metrics: ['Sockets'],
    instancesTabName: INSTANCES_TAB
  },
  RhelSAP: {
    productGroup: 'rhel',
    productId: 'rhel-for-sap-x86',
    variantLabel: 'RHEL for SAP x86',
    metrics: ['Sockets'],
    instancesTabName: INSTANCES_TAB
  },
  RhelEUS: {
    productGroup: 'rhel',
    productId: 'rhel-for-x86-eus',
    variantLabel: 'RHEL for x86 EUS',
    metrics: ['Sockets'],
    instancesTabName: INSTANCES_TAB
  },
  RhelHA: {
    productGroup: 'rhel',
    productId: 'rhel-for-x86-ha',
    variantLabel: 'RHEL for x86 HA',
    metrics: ['Sockets'],
    instancesTabName: INSTANCES_TAB
  },
  RhelRS: {
    productGroup: 'rhel',
    productId: 'rhel-for-x86-rs',
    variantLabel: 'RHEL for x86 Resilient Storage',
    metrics: ['Sockets'],
    instancesTabName: INSTANCES_TAB
  },
  RhelELSOnDemand: {
    productGroup: 'rhel',
    productId: 'rhel-for-x86-els-payg-addon',
    variantLabel: 'RHEL for x86 ELS On-Demand',
    metrics: ['vCPUs'],
    instancesTabName: MONTHLY_INSTANCES_TAB
  },
  RhelELSAnnual: {
    productGroup: 'rhel',
    productId: 'rhel-for-x86-els-unconverted',
    variantLabel: 'RHEL for x86 ELS Annual',
    metrics: ['Sockets'],
    instancesTabName: INSTANCES_TAB
  },
  RedHatAdvancedClusterSecurity: {
    productGroup: 'openshift',
    productId: 'rhacs',
    variantLabel: 'Advanced Cluster Security',
    metrics: ['Cores'],
    instancesTabName: MONTHLY_INSTANCES_TAB
  },
  RedHatOpenShiftAI: {
    productGroup: 'openshift',
    productId: 'rhods',
    variantLabel: 'Red Hat OpenShift AI',
    metrics: ['Cores'],
    instancesTabName: MONTHLY_INSTANCES_TAB
  }
} as const satisfies Record<string, ProductDestination>;

export type DestinationName = keyof typeof DESTINATIONS;

/**
 * Page object for any Subscriptions product view.
 *
 * `RHELPage` stays the entry point for RHEL specific coverage. This object covers the toolbar
 * filters and the instances table that every product view shares, for cases that run across a list
 * of product destinations.
 */
export class ProductPage {
  constructor(
    private readonly page: Page,
    private readonly destination: ProductDestination
  ) {}

  /**
   * RHSM product identifier the view reads, also the identifier the mocker keys on.
   */
  get productId(): string {
    return this.destination.productId;
  }

  /**
   * Application route for the product view.
   */
  get path(): string {
    const { productGroup, productId } = this.destination;
    return `${PRODUCT_BASE_PATH}/${productGroup}/${encodeURIComponent(productId)}`;
  }

  /**
   * The variant dropdown, used to confirm the route resolved to the expected product.
   */
  get variantSelect(): Locator {
    return this.selectToggle(GROUP_VARIANT_TEST_ID);
  }

  /**
   * Button that clears every applied toolbar filter.
   */
  get resetFiltersButton(): Locator {
    return this.page
      .locator('#curiosity-toolbar')
      .getByRole('button', { name: RESET_FILTERS_NAME })
      .filter({ visible: true })
      .first();
  }

  /**
   * The tab that displays the instances table.
   */
  get instancesTab(): Locator {
    return this.page.getByRole('tab', { name: this.destination.instancesTabName });
  }

  /**
   * The instances table.
   *
   * The loading skeleton renders the same component, with the same accessible name. Exclude it so a
   * row count is a settled count, and not a skeleton that happens to have the expected length.
   */
  get instancesTable(): Locator {
    return this.page
      .getByRole('grid', { name: INSTANCES_TABLE_NAME })
      .and(this.page.locator(`:not(.${SKELETON_TABLE_CLASS})`));
  }

  /**
   * Rows in the instances table.
   */
  get instanceRows(): Locator {
    return this.instancesTable.locator('tbody').getByRole('row');
  }

  /**
   * Navigate to the product view and wait for the variant dropdown to resolve.
   *
   * @param timeout - Maximum wait time in milliseconds.
   */
  async goto(timeout: number = 30000): Promise<void> {
    await this.page.goto(this.path);
    await expect(this.variantSelect).toHaveText(this.destination.variantLabel, { timeout });
  }

  /**
   * Open the instances tab.
   */
  async navigateToInstances(): Promise<void> {
    await this.instancesTab.click();
    await expect(this.instancesTab).toHaveAttribute('aria-selected', 'true');
  }

  /**
   * Return the toggle of a toolbar filter field.
   *
   * @param filterId - Toolbar filter to locate.
   */
  filterToggle(filterId: ToolbarFilterId): Locator {
    return this.selectToggle(FILTER_FIELDS[filterId].testId);
  }

  /**
   * Reveal a toolbar filter and return its toggle, selecting its category first when needed.
   *
   * @param filterId - Toolbar filter to reveal.
   */
  async revealFilter(filterId: ToolbarFilterId): Promise<Locator> {
    const toggle = this.filterToggle(filterId);
    const categorySelect = this.selectToggle(SELECT_CATEGORY_TEST_ID);

    /*
     * A view renders the filter fields side by side, or behind the category select. Wait for either
     * layout, so the branch below reads a rendered toolbar instead of racing it.
     */
    await expect(toggle.or(categorySelect).first()).toBeVisible();

    if (!(await toggle.isVisible())) {
      const { categoryTitle } = FILTER_FIELDS[filterId];

      if (!categoryTitle) {
        throw new Error(`The "${filterId}" filter field is not displayed, and no toolbar category reveals it.`);
      }

      const categoryOptions = await this.openSelect(categorySelect);
      await chooseOption(categoryOptions, categoryTitle);
    }

    await expect(toggle).toBeVisible();
    return toggle;
  }

  /**
   * Apply a toolbar filter value.
   *
   * @param filterId - Toolbar filter to change.
   * @param label - Option title to select.
   */
  async selectFilterValue(filterId: ToolbarFilterId, label: string): Promise<void> {
    const options = await this.openFilter(filterId);
    await chooseOption(options, label);
  }

  /**
   * Clear every applied toolbar filter.
   */
  async resetFilters(): Promise<void> {
    await this.resetFiltersButton.click();
  }

  /**
   * Wait for the instances table to settle on a row count.
   *
   * @param count - Expected number of rows.
   * @param timeout - Maximum wait time in milliseconds.
   */
  async expectInstanceRowCount(count: number, timeout: number = 10000): Promise<void> {
    await expect(this.instanceRows).toHaveCount(count, { timeout });
  }

  /**
   * Return the trimmed cell text of every instances row.
   */
  async readInstanceRows(): Promise<string[][]> {
    return this.instanceRows.evaluateAll(rows =>
      rows.map(row => Array.from(row.querySelectorAll('td')).map(cell => cell.textContent?.trim() ?? ''))
    );
  }

  /**
   * Open a toolbar filter, selecting its category first when the view hides fields behind the
   * category select.
   *
   * @param filterId - Toolbar filter to open.
   */
  private async openFilter(filterId: ToolbarFilterId): Promise<Locator> {
    const toggle = await this.revealFilter(filterId);
    return this.openSelect(toggle);
  }

  /**
   * Expand a select and return its rendered options.
   *
   * @param toggle - Menu toggle of the select.
   */
  private async openSelect(toggle: Locator): Promise<Locator> {
    const options = this.page.locator(SELECT_OPTION);

    /*
     * Options are page wide, and a select only renders them while it is expanded. Wait for a
     * previously opened menu to unmount, otherwise the list below would span two menus and an
     * option would be picked by an index into that union.
     */
    await expect(options).toHaveCount(0);
    await expect(toggle).toBeVisible();
    await expect(toggle).toBeEnabled();
    await toggle.click();
    await expect(options.first()).toBeVisible();

    return options;
  }

  /**
   * Return the menu toggle of a select field.
   *
   * The select wrapper copies its `data-test` attribute onto the PatternFly root, which is the
   * menu toggle itself. Also match a nested toggle so the locator survives a wrapper change.
   *
   * @param testId - Value of the field's `data-test` attribute.
   */
  private selectToggle(testId: string): Locator {
    return this.page
      .locator(`button[data-test="${testId}"], [data-test="${testId}"] button.curiosity-select-pf__toggle`)
      .first();
  }
}
