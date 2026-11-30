/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { createAlertZeroPreviewState, updateAlertZeroPreviewRule } from '@kbn/alertzero-common';
import type { AlertZeroPreviewState } from '@kbn/alertzero-common';
import { gapFillStatus } from '@kbn/alerting-plugin/common';
import {
  applyAlertZeroPreviewSelection,
  fetchAllMatchingRules,
  getMatchingRulesSearchArgs,
} from './use_alertzero_preview_bulk_actions';
import type {
  AlertZeroPreviewBulkRule,
  FetchMatchingRulesPage,
} from './use_alertzero_preview_bulk_actions';

const enabledRule = { id: 'rule-1', name: 'Encoded PowerShell Execution', enabled: true };
const otherRule = { id: 'rule-2', name: 'Rare Sign-In', enabled: true };
const disabledRule = { id: 'rule-3', name: 'Disabled Rule', enabled: false };

describe('applyAlertZeroPreviewSelection', () => {
  it('adds only the selected enabled rules and skips disabled rules that were never selected', () => {
    const { state, changed, skippedDisabled } = applyAlertZeroPreviewSelection(
      createAlertZeroPreviewState(),
      [enabledRule, otherRule, disabledRule],
      true
    );

    expect(state.scope.ruleIds).toEqual(['rule-1', 'rule-2']);
    expect(state.rules.map(({ id, source }) => ({ id, source }))).toEqual([
      { id: 'rule-1', source: 'detection_rules' },
      { id: 'rule-2', source: 'detection_rules' },
    ]);
    expect(changed).toBe(2);
    expect(skippedDisabled).toBe(1);
  });

  it('does not count rules that are already selected and keeps other selections', () => {
    const first = applyAlertZeroPreviewSelection(
      createAlertZeroPreviewState(),
      [enabledRule],
      true
    );
    const second = applyAlertZeroPreviewSelection(first.state, [enabledRule, otherRule], true);

    expect(second.changed).toBe(1);
    expect(second.state.scope.ruleIds).toEqual(['rule-1', 'rule-2']);
  });

  it('removes only the selected rules', () => {
    const added = applyAlertZeroPreviewSelection(
      createAlertZeroPreviewState(),
      [enabledRule, otherRule],
      true
    );
    const removed = applyAlertZeroPreviewSelection(added.state, [enabledRule, disabledRule], false);

    expect(removed.changed).toBe(1);
    expect(removed.skippedDisabled).toBe(0);
    expect(removed.state.scope.ruleIds).toEqual(['rule-2']);
  });

  it('leaves a never-selected state untouched when nothing can be added', () => {
    const previous = createAlertZeroPreviewState();
    const { state, changed } = applyAlertZeroPreviewSelection(previous, [disabledRule], true);

    expect(changed).toBe(0);
    expect(state).toBe(previous);
  });

  describe('with a large selection', () => {
    // The behaviour before the batch path: one shared-helper call per changed rule.
    const applyOneAtATime = (
      previous: AlertZeroPreviewState,
      rules: readonly AlertZeroPreviewBulkRule[],
      included: boolean
    ) =>
      rules.reduce(
        (result, { id, name, enabled }) => {
          const isIncluded = result.state.scope.ruleIds.includes(id);
          if (included && !enabled && !isIncluded) {
            return { ...result, skippedDisabled: result.skippedDisabled + 1 };
          }
          if (included === isIncluded) return result;
          return {
            ...result,
            changed: result.changed + 1,
            state: updateAlertZeroPreviewRule(
              result.state,
              { id, label: name, enabled, alertsLast24h: 0, category: 'Detection Rules' },
              included
            ),
          };
        },
        { state: previous, changed: 0, skippedDisabled: 0 }
      );
    const manyRules: AlertZeroPreviewBulkRule[] = Array.from({ length: 2000 }, (_, index) => ({
      id: `rule-${index}`,
      name: `Rule ${index}`,
      enabled: index % 7 !== 0,
    }));
    const withRepeats = [...manyRules, ...manyRules.slice(0, 50)];
    const started = applyAlertZeroPreviewSelection(
      {
        ...createAlertZeroPreviewState(),
        rules: [
          { id: 'sample', label: 'Sample rule', enabled: true, alertsLast24h: 12 },
          { id: 'rule-3', label: 'Old name', enabled: false, alertsLast24h: 0 },
        ],
        scope: { enabled: false, mode: 'selected', ruleIds: ['sample', 'rule-3'] },
      },
      [],
      true
    ).state;

    it('adds 2,000 rules with the same result as adding them one at a time', () => {
      const batch = applyAlertZeroPreviewSelection(started, withRepeats, true);

      expect(batch).toEqual(applyOneAtATime(started, withRepeats, true));
      expect(batch.changed).toBe(1713);
      expect(batch.skippedDisabled).toBe(294);
      expect(batch.state.scope.ruleIds.slice(0, 3)).toEqual(['sample', 'rule-3', 'rule-1']);
      expect(batch.state.scope.enabled).toBe(false);
    });

    it('removes 2,000 rules with the same result as removing them one at a time', () => {
      const added = applyAlertZeroPreviewSelection(started, manyRules, true).state;
      const batch = applyAlertZeroPreviewSelection(added, withRepeats, false);

      expect(batch).toEqual(applyOneAtATime(added, withRepeats, false));
      expect(batch.state.scope.ruleIds).toEqual(['sample']);
      expect(batch.state.rules).toHaveLength(added.rules.length);
    });

    it('converts legacy all-enabled state the way the shared helper does', () => {
      const legacy: AlertZeroPreviewState = {
        scope: { enabled: true, mode: 'all_enabled', ruleIds: [] },
        rules: [
          { id: 'rule-1', label: 'Rule 1', enabled: true, alertsLast24h: 0 },
          { id: 'legacy-off', label: 'Legacy off', enabled: false, alertsLast24h: 0 },
        ],
      };
      const firstRules = manyRules.slice(0, 5);

      expect(applyAlertZeroPreviewSelection(legacy, firstRules, true)).toEqual(
        applyOneAtATime(legacy, firstRules, true)
      );
    });
  });
});

describe('getMatchingRulesSearchArgs', () => {
  const filterOptions = {
    filter: '',
    showCustomRules: false,
    showElasticRules: false,
    tags: [],
  };
  const sortingOptions = { field: 'enabled' as const, order: 'desc' as const };

  it('sends only the sorting when no filter is set', () => {
    expect(getMatchingRulesSearchArgs({ filterOptions, sortingOptions })).toEqual({
      sort_field: 'enabled',
      sort_order: 'desc',
    });
  });

  it('sends the trimmed search term as a legacy search and the rest as KQL', () => {
    const args = getMatchingRulesSearchArgs({
      filterOptions: {
        ...filterOptions,
        filter: '  powershell ',
        tags: ['windows'],
        enabled: true,
      },
      sortingOptions: { field: 'name', order: 'asc' },
    });

    expect(args.search).toEqual({ term: 'powershell', mode: 'legacy' });
    expect(args.filter?.mode).toBe('KQL');
    expect(args.filter?.term).toContain('windows');
    expect(args.filter?.term).toContain('enabled');
    expect(args.filter?.term).not.toContain('powershell');
    expect(args).toMatchObject({ sort_field: 'name', sort_order: 'asc' });
  });

  it('sends the gap range and the active scheduler with a gap filter', () => {
    const args = getMatchingRulesSearchArgs({
      filterOptions: { ...filterOptions, gapFillStatuses: [gapFillStatus.UNFILLED] },
      sortingOptions,
      activeSchedulerId: 'scheduler-1',
    });

    expect(args.gap_fill_statuses).toEqual([gapFillStatus.UNFILLED]);
    expect(args.gaps_range_start).toEqual(expect.any(String));
    expect(args.gaps_range_end).toEqual(expect.any(String));
    expect(args.gap_auto_fill_scheduler_id).toBe('scheduler-1');
  });

  it('never sends pagination, which the paging loop adds', () => {
    expect(getMatchingRulesSearchArgs({ filterOptions, sortingOptions })).not.toHaveProperty(
      'pagination'
    );
  });
});

describe('fetchAllMatchingRules', () => {
  const makeRules = (from: number, count: number): AlertZeroPreviewBulkRule[] =>
    Array.from({ length: count }, (_, index) => ({
      id: `rule-${from + index}`,
      name: `Rule ${from + index}`,
      enabled: true,
    }));
  // Serves `all` the way the rule search does: a page of results and the total match count.
  const pagesOf = (all: AlertZeroPreviewBulkRule[], total = all.length) =>
    jest.fn<ReturnType<FetchMatchingRulesPage>, Parameters<FetchMatchingRulesPage>>(
      async ({ page, perPage }) => ({
        data: all.slice((page - 1) * perPage, page * perPage),
        total,
      })
    );

  it('returns a single page with one request', async () => {
    const fetchPage = pagesOf(makeRules(0, 3));

    await expect(fetchAllMatchingRules(fetchPage)).resolves.toEqual({
      rules: makeRules(0, 3),
      isOverLimit: false,
    });
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(fetchPage).toHaveBeenCalledWith({ page: 1, perPage: 500 });
  });

  it('keeps only the fields the preview stores', async () => {
    const fetchPage: FetchMatchingRulesPage = async () => ({
      data: [{ ...makeRules(0, 1)[0], ...{ description: 'Not stored' } }],
      total: 1,
    });

    expect((await fetchAllMatchingRules(fetchPage)).rules).toEqual(makeRules(0, 1));
  });

  it('reads several pages in order until every match is listed', async () => {
    const fetchPage = pagesOf(makeRules(0, 1200));

    const { rules, isOverLimit } = await fetchAllMatchingRules(fetchPage);

    expect(isOverLimit).toBe(false);
    expect(rules).toEqual(makeRules(0, 1200));
    expect(fetchPage.mock.calls.map(([pagination]) => pagination)).toEqual([
      { page: 1, perPage: 500 },
      { page: 2, perPage: 500 },
      { page: 3, perPage: 500 },
    ]);
  });

  it('does not request a page past an exact multiple of the page size', async () => {
    const fetchPage = pagesOf(makeRules(0, 1000));

    expect((await fetchAllMatchingRules(fetchPage)).rules).toHaveLength(1000);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it('lists a rule once when it appears on two pages', async () => {
    const firstPage = makeRules(0, 500);
    const secondPage = [...makeRules(498, 2), ...makeRules(500, 100)];
    const fetchPage: FetchMatchingRulesPage = async ({ page }) => ({
      data: page === 1 ? firstPage : secondPage,
      total: 600,
    });

    const { rules } = await fetchAllMatchingRules(fetchPage);

    expect(rules).toHaveLength(600);
    expect(new Set(rules.map(({ id }) => id)).size).toBe(600);
  });

  it('refuses a list that came back short of the total, so a partial selection is never applied', async () => {
    const firstPage = makeRules(0, 500);
    const secondPage = [...makeRules(498, 2), ...makeRules(500, 100)];
    const fetchPage: FetchMatchingRulesPage = async ({ page }) => ({
      data: page === 1 ? firstPage : secondPage,
      total: 602,
    });

    await expect(fetchAllMatchingRules(fetchPage)).rejects.toThrow(
      'The list of matching rules is incomplete'
    );
  });

  it('accepts exactly 2,000 matching rules', async () => {
    const fetchPage = pagesOf(makeRules(0, 2000));

    const { rules, isOverLimit } = await fetchAllMatchingRules(fetchPage);

    expect(isOverLimit).toBe(false);
    expect(rules).toHaveLength(2000);
    expect(fetchPage).toHaveBeenCalledTimes(4);
  });

  it('returns no rules and stops after one request when more than 2,000 match', async () => {
    const fetchPage = pagesOf(makeRules(0, 2001));

    await expect(fetchAllMatchingRules(fetchPage)).resolves.toEqual({
      rules: [],
      isOverLimit: true,
    });
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it('never reads past 2,000 rules when rules are added while paging', async () => {
    const all = makeRules(0, 3000);
    const fetchPage = jest.fn<
      ReturnType<FetchMatchingRulesPage>,
      Parameters<FetchMatchingRulesPage>
    >(async ({ page, perPage }) => ({
      data: all.slice((page - 1) * perPage, page * perPage),
      // The count grows with each request and passes the limit only after the last allowed page.
      total: page < 4 ? 2000 : 2001,
    }));

    await expect(fetchAllMatchingRules(fetchPage)).resolves.toEqual({
      rules: [],
      isOverLimit: true,
    });
    expect(fetchPage).toHaveBeenCalledTimes(4);
  });

  it('rejects when a request fails, so the caller changes nothing', async () => {
    const fetchPage = jest
      .fn<ReturnType<FetchMatchingRulesPage>, Parameters<FetchMatchingRulesPage>>()
      .mockResolvedValueOnce({ data: makeRules(0, 500), total: 900 })
      .mockRejectedValueOnce(new Error('search failed'));

    await expect(fetchAllMatchingRules(fetchPage)).rejects.toThrow('search failed');
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });
});
