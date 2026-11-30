/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { Route } from '@kbn/shared-ux-router';
import { EuiProvider } from '@elastic/eui';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nProvider } from '@kbn/i18n-react';
import {
  ALERTZERO_PREVIEW_CHANGE_EVENT,
  createAlertZeroPreviewState,
  getAlertZeroPreviewAdhocStorageKey,
  readAlertZeroPreviewAdhocAlerts,
  readAlertZeroPreviewState,
  registerAlertZeroPreviewRule,
  writeAlertZeroPreviewAdhocAlerts,
  writeAlertZeroPreviewState,
} from '@kbn/alertzero-common';
import type { AlertZeroPreviewAdhocAlert } from '@kbn/alertzero-common';
import { useUnsavedChangesPrompt } from '@kbn/unsaved-changes-prompt';
import { DemoPage } from './demo_page';
import { DEMO_DETECTION_RULES } from './demo_detection_rules';
import { readReviewedRuleIds } from './demo_reviewed_rules';
import {
  DEMO_OPEN_ALERTS,
  getLegacyAdhocAlertsStorageKey,
  toDemoAdhocAlertRecord,
} from './demo_adhoc_alerts';

const BASE_PATH = '/s/test';
const mockKibanaServices = {
  application: { navigateToUrl: jest.fn() },
  http: { basePath: { get: () => BASE_PATH, prepend: (path: string) => `${BASE_PATH}${path}` } },
  notifications: { toasts: { addDanger: jest.fn(), addInfo: jest.fn(), addSuccess: jest.fn() } },
  overlays: { openConfirm: jest.fn() },
  appParams: { history: {} },
};

jest.mock('@kbn/kibana-react-plugin/public', () => ({
  useKibana: () => ({ services: mockKibanaServices }),
}));
jest.mock('@kbn/unsaved-changes-prompt', () => ({ useUnsavedChangesPrompt: jest.fn() }));
jest.mock('../../components/app_chrome/app_heading_title', () => ({
  useAppHeadingTitle: jest.fn(),
}));
jest.mock('../../components/alertzero_page_header', () => ({
  AlertZeroPageHeader: ({ title, subtitle }: { title: string; subtitle: string }) => (
    <header>
      <h1>{title}</h1>
      <p data-test-subj="pageSubtitle">{subtitle}</p>
    </header>
  ),
}));
jest.mock('../../components/layout/alertzero_page_section', () => ({
  AlertZeroPageSection: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
jest.mock('../watches/components/feature_settings_link', () => ({
  FeatureSettingsLink: () => <a href="/settings">{'Feature settings'}</a>,
}));
jest.mock('./demo_configuration', () => ({
  DemoConfiguration: ({
    variant,
    onBack,
    focusRuleId,
    adhocRuns,
    onInvestigateLatest,
  }: {
    variant: string;
    onBack: () => void;
    focusRuleId?: string;
    adhocRuns?: Record<string, number>;
    onInvestigateLatest?: (ruleId: string) => void;
  }) => (
    <>
      <button
        type="button"
        data-test-subj={`configuration-${variant}`}
        data-focus-rule-id={focusRuleId}
        onClick={onBack}
      >
        {'Back to investigations'}
      </button>
      <span data-test-subj="configuration-adhoc-runs">{JSON.stringify(adhocRuns)}</span>
      {['endpoint', 'network', 'not-a-rule'].map((ruleId) => (
        <button
          key={ruleId}
          type="button"
          data-test-subj={`configuration-investigate-latest-${ruleId}`}
          onClick={() => onInvestigateLatest?.(ruleId)}
        >
          {ruleId}
        </button>
      ))}
    </>
  ),
}));

const mockUseUnsavedChangesPrompt = jest.mocked(useUnsavedChangesPrompt);
const hasLeavePrompt = () => mockUseUnsavedChangesPrompt.mock.lastCall?.[0].hasUnsavedChanges;
const savedRuleIds = () => readAlertZeroPreviewState(window.localStorage, BASE_PATH)?.scope.ruleIds;
const savedAdhocAlerts = () => readAlertZeroPreviewAdhocAlerts(window.localStorage, BASE_PATH);
const sampleRecord = (alertId: string): AlertZeroPreviewAdhocAlert => {
  const alert = DEMO_OPEN_ALERTS.find(({ id }) => id === alertId);
  if (!alert) throw new Error(`No sample alert ${alertId}`);
  return toDemoAdhocAlertRecord(alert, 'open_alerts');
};
const saveAdhocAlerts = (...records: AlertZeroPreviewAdhocAlert[]) =>
  writeAlertZeroPreviewAdhocAlerts(window.localStorage, BASE_PATH, records);
const saveSelection = (ruleIds: string[]) =>
  writeAlertZeroPreviewState(window.localStorage, BASE_PATH, {
    ...createAlertZeroPreviewState(),
    scope: { enabled: true, mode: 'selected', ruleIds, excludeBuildingBlocks: false },
    rules: [...DEMO_DETECTION_RULES],
  });

const renderPage = (path: string, state?: { view: 'home' }, search?: string) =>
  render(
    <EuiProvider>
      <I18nProvider>
        <MemoryRouter initialEntries={[{ pathname: path, state, search }]}>
          <Route path={['/poc', '/watches/:page']} component={DemoPage} />
          <Route
            path="*"
            render={({ location }) => (
              <span data-test-subj="location">{`${location.pathname}|${JSON.stringify(
                (location.state as { view?: string } | undefined)?.view ?? null
              )}`}</span>
            )}
          />
        </MemoryRouter>
      </I18nProvider>
    </EuiProvider>
  );
const goToSetup = () => userEvent.click(screen.getByTestId('alertZeroPocOpenAlertsChooseRules'));
const pageTitle = () => screen.getByRole('heading', { level: 1 });
const chooseRule = async (label: string) => {
  await userEvent.click(screen.getByText(/^(Choose|Manage) rules$/));
  const manager = screen.getByTestId('alertZeroPocNextRulesManager');
  const row = within(manager)
    .getAllByRole('row')
    .find(({ textContent }) => textContent?.includes(label));
  if (!row) throw new Error(`No rule row for ${label}`);
  await userEvent.click(within(row).getByRole('checkbox'));
  await userEvent.click(screen.getByTestId('alertZeroPocNextRulesApply'));
};

describe('DemoPage setup flows', () => {
  beforeEach(() => {
    window.localStorage.clear();
    jest.clearAllMocks();
  });

  it('opens first run on open alerts, with nothing investigated, selected or saved', () => {
    renderPage('/poc');

    expect(pageTitle()).toHaveTextContent('Try AlertZero on an open alert');
    expect(screen.getByTestId('pageSubtitle')).toHaveTextContent('It asks before getting data');
    expect(screen.getAllByRole('button', { name: /^Investigate with AlertZero/ })).toHaveLength(6);
    expect(screen.queryByTestId('alertZeroPocNextSetupStart')).not.toBeInTheDocument();
    expect(savedRuleIds()).toEqual([]);
    expect(savedAdhocAlerts()).toEqual([]);
    expect(hasLeavePrompt()).toBe(false);
  });

  it('opens setup from there with no rules, nothing saved and none of the old fields', async () => {
    renderPage('/poc');
    await goToSetup();

    expect(pageTitle()).toHaveTextContent('Choose which rules send alerts to AlertZero');
    expect(screen.getByTestId('pageSubtitle')).toHaveTextContent('It asks before getting data');
    expect(screen.getByTestId('alertZeroPocNextSetupStart')).toBeDisabled();
    expect(screen.queryByText('Minimum severity')).not.toBeInTheDocument();
    expect(screen.queryByText('Sample detection rules')).not.toBeInTheDocument();
    expect(screen.queryByText('Approved AI model')).not.toBeInTheDocument();
    expect(screen.queryByText(/Organization context/)).not.toBeInTheDocument();
    expect(screen.queryByText('Configuration preview')).not.toBeInTheDocument();
    expect(screen.queryByText('Compare with current design')).not.toBeInTheDocument();
    expect(savedRuleIds()).toEqual([]);
    expect(hasLeavePrompt()).toBe(false);
  });

  it('saves only on Start, then shows investigations and marks the rules as reviewed', async () => {
    renderPage('/poc');
    await goToSetup();

    await chooseRule('Suspicious PowerShell activity');

    expect(savedRuleIds()).toEqual([]);
    expect(hasLeavePrompt()).toBe(true);

    await userEvent.click(screen.getByTestId('alertZeroPocNextSetupStart'));

    expect(savedRuleIds()).toEqual(['endpoint']);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Your investigations');
    expect(screen.getByText('Suspicious PowerShell on ws-014')).toBeInTheDocument();
    expect(hasLeavePrompt()).toBe(false);
    expect(readReviewedRuleIds(window.localStorage, BASE_PATH)).toHaveLength(
      DEMO_DETECTION_RULES.length
    );
  });

  it('keeps a rule that was switched on elsewhere and has not reached the page yet', async () => {
    renderPage('/poc');
    await goToSetup();

    await chooseRule('Suspicious PowerShell activity');
    // Same-window writes fire no storage event, so the page has not seen this selection.
    saveSelection(['cloud']);
    await userEvent.click(screen.getByTestId('alertZeroPocNextSetupStart'));

    expect(savedRuleIds()).toEqual(['endpoint', 'cloud']);
  });

  it('skips first run when rules are already selected, and returns to it on Reset', async () => {
    saveSelection(['identity']);
    renderPage('/poc');

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Your investigations');
    expect(screen.getByText('Service sign-in matches an expected job')).toBeInTheDocument();

    await userEvent.click(screen.getByText('Manage investigation'));
    expect(screen.getByTestId('location')).toHaveTextContent('/watches/configuration-preview-next');
    await userEvent.click(screen.getByTestId('configuration-next'));
    expect(screen.getByTestId('location')).toHaveTextContent('/poc|"home"');

    await userEvent.click(screen.getByText('Reset demo'));

    expect(pageTitle()).toHaveTextContent('Try AlertZero on an open alert');
    expect(savedRuleIds()).toEqual([]);
    expect(screen.getByTestId('location')).toHaveTextContent('/poc|null');
    await goToSetup();
    expect(screen.getByTestId('alertZeroPocNextSetupStart')).toBeDisabled();
    expect(screen.getByTestId('alertZeroPocNextNoRules')).toBeInTheDocument();
  });

  it('hands the rule in the URL to the redesigned Configuration only', () => {
    const { unmount } = renderPage(
      '/watches/configuration-preview-next',
      undefined,
      '?ruleId=rule%201'
    );
    expect(screen.getByTestId('configuration-next')).toHaveAttribute(
      'data-focus-rule-id',
      'rule 1'
    );
    unmount();

    renderPage('/watches/configuration-preview', undefined, '?ruleId=rule%201');
    expect(screen.getByTestId('configuration-current')).not.toHaveAttribute('data-focus-rule-id');
  });

  it('returns from the current Configuration preview to the investigations', async () => {
    saveSelection(['identity']);
    renderPage('/watches/configuration-preview');

    await userEvent.click(screen.getByTestId('configuration-current'));

    expect(screen.getByTestId('location')).toHaveTextContent('/poc|"home"');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Your investigations');
  });

  it('shows no investigations when asked for them before any rule is selected', () => {
    renderPage('/poc', { view: 'home' });

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Your investigations');
    expect(screen.getByTestId('alertZeroPocNoInvestigations')).toHaveTextContent(
      'No rules included'
    );
    expect(screen.queryByText('Suspicious PowerShell on ws-014')).not.toBeInTheDocument();
    expect(screen.queryByText(/Medium and above/)).not.toBeInTheDocument();
  });

  it('clears unsaved picks on Reset', async () => {
    renderPage('/poc');
    await goToSetup();

    await chooseRule('Suspicious PowerShell activity');
    await userEvent.click(screen.getByText('Reset demo'));
    await goToSetup();

    expect(screen.getByTestId('alertZeroPocNextNoRules')).toBeInTheDocument();
    expect(hasLeavePrompt()).toBe(false);
  });
});

describe('DemoPage open alerts', () => {
  const investigate = (alertId: string) =>
    userEvent.click(screen.getByTestId(`alertZeroPocInvestigateAlert-${alertId}`));
  const viewInvestigation = (alertId: string) =>
    userEvent.click(screen.getByTestId(`alertZeroPocViewAlertInvestigation-${alertId}`));

  beforeEach(() => {
    window.localStorage.clear();
    jest.clearAllMocks();
  });

  it('goes straight to the investigation, investigating only the alert picked and no rule', async () => {
    renderPage('/poc');

    await investigate('alert-1');

    expect(pageTitle()).toHaveTextContent('Suspicious PowerShell on ws-014');
    expect(savedAdhocAlerts()).toEqual([sampleRecord('alert-1')]);
    expect(savedRuleIds()).toEqual([]);

    await userEvent.click(screen.getByText('All investigations'));
    await userEvent.click(screen.getByTestId('alertZeroPocInvestigateOpenAlert'));
    expect(screen.getByTestId('alertZeroPocOpenAlertStatus-alert-1')).toHaveTextContent(
      'Needs your review'
    );
    expect(screen.getAllByRole('button', { name: /^Investigate with AlertZero/ })).toHaveLength(5);
    await viewInvestigation('alert-1');
    expect(pageTitle()).toHaveTextContent('Suspicious PowerShell on ws-014');
  });

  it('opens the investigation, then lists it as started by the customer with rules still to choose', async () => {
    renderPage('/poc');

    await investigate('alert-1');
    expect(pageTitle()).toHaveTextContent('Suspicious PowerShell on ws-014');

    await userEvent.click(screen.getByText('All investigations'));
    expect(pageTitle()).toHaveTextContent('Your investigations');
    expect(screen.getByText('1 sample investigation · Started by you')).toBeInTheDocument();
    expect(screen.queryByText(/Selected rules/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('alertZeroPocNoInvestigations')).not.toBeInTheDocument();
    expect(screen.getByTestId('alertZeroPocAdhocOnly')).toHaveTextContent(
      'AlertZero investigates only the alerts you pick.'
    );

    await userEvent.click(
      within(screen.getByTestId('alertZeroPocAdhocOnly')).getByRole('button', {
        name: 'Choose rules',
      })
    );
    expect(pageTitle()).toHaveTextContent('Choose which rules send alerts to AlertZero');
  });

  it('keeps an alert without a prepared sample in progress, with no result to reveal', async () => {
    renderPage('/poc');

    await investigate('alert-4');

    expect(pageTitle()).toHaveTextContent('Encoded PowerShell Command on ws-022');
    expect(screen.getByText(/This preview has no prepared result for it\./)).toBeInTheDocument();
    expect(screen.queryByText('Show sample analysis results')).not.toBeInTheDocument();

    await userEvent.click(screen.getByText('All investigations'));
    await userEvent.click(screen.getByTestId('alertZeroPocInvestigateOpenAlert'));
    expect(screen.getByTestId('alertZeroPocOpenAlertStatus-alert-4')).toHaveTextContent(
      'In progress'
    );
  });

  describe('offering the rule after a one-off investigation', () => {
    const acceptOffer = () => userEvent.click(screen.getByTestId('alertZeroPocRuleOfferAccept'));
    const openFromList = (title: string) => userEvent.click(screen.getByText(title));

    it('offers automatic investigation for that alert\u2019s rule, and adds only that rule', async () => {
      renderPage('/poc');
      await investigate('alert-1');

      expect(screen.getByTestId('alertZeroPocRuleOffer')).toHaveTextContent(
        'AlertZero would investigate each new alert from "Suspicious PowerShell activity" as it arrives.'
      );
      expect(savedRuleIds()).toEqual([]);

      await acceptOffer();

      expect(savedRuleIds()).toEqual(['endpoint']);
      expect(readAlertZeroPreviewState(window.localStorage, BASE_PATH)?.scope.enabled).toBe(true);
      expect(screen.queryByTestId('alertZeroPocRuleOffer')).not.toBeInTheDocument();
      expect(screen.getByTestId('alertZeroPocRuleOfferAccepted')).toHaveTextContent(
        'AlertZero now investigates new alerts from this rule'
      );
      // A first selection ends first run, so today's rules are not reported as new.
      expect(readReviewedRuleIds(window.localStorage, BASE_PATH)).toHaveLength(
        DEMO_DETECTION_RULES.length
      );
    });

    it('leads from the confirmation to Configuration', async () => {
      renderPage('/poc');
      await investigate('alert-2');
      await acceptOffer();

      await userEvent.click(
        within(screen.getByTestId('alertZeroPocRuleOfferAccepted')).getByRole('button', {
          name: 'Manage in Configuration',
        })
      );

      expect(screen.getByTestId('location')).toHaveTextContent(
        '/watches/configuration-preview-next'
      );
    });

    it('keeps other selected rules and does not resume a paused selection', async () => {
      writeAlertZeroPreviewState(window.localStorage, BASE_PATH, {
        ...createAlertZeroPreviewState(),
        scope: {
          enabled: false,
          mode: 'selected',
          ruleIds: ['cloud'],
          excludeBuildingBlocks: false,
        },
        rules: [...DEMO_DETECTION_RULES],
      });
      saveAdhocAlerts(sampleRecord('alert-1'));
      renderPage('/poc');
      await openFromList('Suspicious PowerShell on ws-014');

      await acceptOffer();

      expect(savedRuleIds()).toEqual(['cloud', 'endpoint']);
      expect(readAlertZeroPreviewState(window.localStorage, BASE_PATH)?.scope.enabled).toBe(false);
      expect(screen.getByTestId('alertZeroPocRuleOfferAccepted')).toHaveTextContent(
        'This rule is selected, but AlertZero is paused'
      );
    });

    it('keeps AlertZero paused when it was paused with no rules selected', async () => {
      writeAlertZeroPreviewState(window.localStorage, BASE_PATH, {
        ...createAlertZeroPreviewState(),
        scope: { enabled: false, mode: 'selected', ruleIds: [], excludeBuildingBlocks: false },
        rules: [...DEMO_DETECTION_RULES],
      });
      renderPage('/poc');
      await investigate('alert-1');

      expect(screen.getByTestId('alertZeroPocRuleOffer')).toHaveTextContent('AlertZero is paused.');
      await acceptOffer();

      expect(savedRuleIds()).toEqual(['endpoint']);
      expect(readAlertZeroPreviewState(window.localStorage, BASE_PATH)?.scope.enabled).toBe(false);
      expect(screen.getByTestId('alertZeroPocRuleOfferAccepted')).toHaveTextContent(
        'This rule is selected, but AlertZero is paused'
      );
    });

    it('offers the rule behind an alert that has no prepared sample', async () => {
      renderPage('/poc');
      await investigate('alert-4');

      await acceptOffer();

      expect(savedRuleIds()).toEqual(['sample-windows-1']);
    });

    it('makes no offer when the rule is already selected', async () => {
      saveSelection(['endpoint']);
      saveAdhocAlerts(sampleRecord('alert-1'));
      renderPage('/poc');

      await openFromList('Suspicious PowerShell on ws-014');

      expect(pageTitle()).toHaveTextContent('Suspicious PowerShell on ws-014');
      expect(screen.queryByTestId('alertZeroPocRuleOffer')).not.toBeInTheDocument();
      expect(screen.queryByTestId('alertZeroPocRuleOfferAccepted')).not.toBeInTheDocument();
    });

    it('makes no offer on an investigation the customer did not start', async () => {
      saveSelection(['identity']);
      renderPage('/poc');

      await openFromList('Service sign-in matches an expected job');

      expect(screen.getByText('All investigations')).toBeInTheDocument();
      expect(screen.queryByTestId('alertZeroPocRuleOffer')).not.toBeInTheDocument();
    });
  });

  it('returns to the started investigations on the next visit, and clears them on Reset', async () => {
    saveAdhocAlerts(sampleRecord('alert-2'));
    renderPage('/poc');

    expect(pageTitle()).toHaveTextContent('Your investigations');
    expect(screen.getByText('Unusual cloud access by deploy-service')).toBeInTheDocument();

    await userEvent.click(screen.getByText('Reset demo'));

    expect(pageTitle()).toHaveTextContent('Try AlertZero on an open alert');
    expect(screen.getAllByRole('button', { name: /^Investigate with AlertZero/ })).toHaveLength(6);
    expect(savedAdhocAlerts()).toEqual([]);
  });

  it('lists an investigation once when its rule is also selected', async () => {
    saveSelection(['endpoint', 'cloud']);
    saveAdhocAlerts(sampleRecord('alert-1'));
    renderPage('/poc');

    expect(screen.getAllByText('Suspicious PowerShell on ws-014')).toHaveLength(1);
    expect(screen.getByText('Unusual cloud access by deploy-service')).toBeInTheDocument();
    expect(screen.getAllByText('Started by you')).toHaveLength(1);
    expect(screen.queryByTestId('alertZeroPocAdhocOnly')).not.toBeInTheDocument();
  });

  it('stays reachable after setup, without offering rule selection again, and leads back', async () => {
    saveSelection(['identity']);
    renderPage('/poc');

    await userEvent.click(screen.getByTestId('alertZeroPocInvestigateOpenAlert'));

    expect(pageTitle()).toHaveTextContent('Try AlertZero on an open alert');
    expect(screen.queryByTestId('alertZeroPocOpenAlertsChooseRules')).not.toBeInTheDocument();

    await userEvent.click(screen.getByTestId('alertZeroPocBackToInvestigations'));
    expect(pageTitle()).toHaveTextContent('Your investigations');
  });

  it('offers no way to investigations on first run, when there are none', () => {
    renderPage('/poc');

    expect(screen.queryByTestId('alertZeroPocBackToInvestigations')).not.toBeInTheDocument();
  });

  it('names no single source when picked and rule-driven investigations are listed together', () => {
    saveSelection(['cloud']);
    saveAdhocAlerts(sampleRecord('alert-4'));
    renderPage('/poc');

    expect(screen.getByText('2 sample investigations')).toBeInTheDocument();
    expect(screen.queryByText(/Selected rules/)).not.toBeInTheDocument();
    expect(screen.getAllByText('Started by you')).toHaveLength(1);
  });

  it('returns from Configuration to open alerts while there is nothing to investigate', async () => {
    renderPage('/watches/configuration-preview-next');

    await userEvent.click(screen.getByTestId('configuration-next'));

    expect(screen.getByTestId('location')).toHaveTextContent('/poc|"try"');
    expect(pageTitle()).toHaveTextContent('Try AlertZero on an open alert');
  });

  it('asks before going back to open alerts with unsaved setup choices', async () => {
    renderPage('/poc');
    await goToSetup();
    await chooseRule('Suspicious PowerShell activity');

    mockKibanaServices.overlays.openConfirm.mockResolvedValueOnce(false);
    await userEvent.click(screen.getByTestId('alertZeroPocBackToOpenAlerts'));
    expect(pageTitle()).toHaveTextContent('Choose which rules send alerts to AlertZero');

    mockKibanaServices.overlays.openConfirm.mockResolvedValueOnce(true);
    await userEvent.click(screen.getByTestId('alertZeroPocBackToOpenAlerts'));
    expect(await screen.findByText('Latest open alerts')).toBeInTheDocument();
    expect(savedRuleIds()).toEqual([]);
  });

  it('goes back to open alerts without asking when nothing was chosen', async () => {
    renderPage('/poc');
    await goToSetup();

    await userEvent.click(screen.getByTestId('alertZeroPocBackToOpenAlerts'));

    expect(await screen.findByText('Latest open alerts')).toBeInTheDocument();
    expect(mockKibanaServices.overlays.openConfirm).not.toHaveBeenCalled();
  });

  it('clears the earlier id-only list on Reset as well', async () => {
    window.localStorage.setItem(getLegacyAdhocAlertsStorageKey(BASE_PATH), '["alert-2"]');
    saveAdhocAlerts(sampleRecord('alert-2'));
    renderPage('/poc');

    await userEvent.click(screen.getByText('Reset demo'));

    expect(window.localStorage.getItem(getLegacyAdhocAlertsStorageKey(BASE_PATH))).toBeNull();
    expect(window.localStorage.getItem(getAlertZeroPreviewAdhocStorageKey(BASE_PATH))).toBeNull();
  });

  it('keeps a started investigation on screen when this browser cannot save it', async () => {
    renderPage('/poc');
    const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage full');
    });
    try {
      await investigate('alert-4');
    } finally {
      setItem.mockRestore();
    }

    expect(mockKibanaServices.notifications.toasts.addDanger).toHaveBeenCalledTimes(1);
    expect(savedAdhocAlerts()).toEqual([]);
    // Returning to the window does not read the empty storage back over the list.
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await userEvent.click(screen.getByText('All investigations'));
    expect(screen.getByText('Encoded PowerShell Command on ws-022')).toBeInTheDocument();
  });
});

describe('DemoPage one-off investigations from outside the samples', () => {
  const realAlert: AlertZeroPreviewAdhocAlert = {
    id: 'a1b2c3',
    ruleId: 'rule-uuid-1',
    ruleName: 'Malware Prevention Alert',
    entity: 'host-7',
    severity: 'high',
    origin: 'alerts_page',
  };
  const registerRule = (enabled = true) =>
    writeAlertZeroPreviewState(
      window.localStorage,
      BASE_PATH,
      registerAlertZeroPreviewRule(
        { ...createAlertZeroPreviewState(), rules: [...DEMO_DETECTION_RULES] },
        {
          id: realAlert.ruleId,
          label: realAlert.ruleName,
          enabled,
          alertsLast24h: 0,
          category: 'Detection Rules',
        }
      )
    );

  beforeEach(() => {
    window.localStorage.clear();
    jest.clearAllMocks();
  });

  it('lists an alert picked on the Alerts page as started by the customer, and keeps it in progress', async () => {
    registerRule();
    saveAdhocAlerts(realAlert);
    renderPage('/poc');

    expect(pageTitle()).toHaveTextContent('Your investigations');
    expect(screen.getAllByText('Started by you')).toHaveLength(1);
    await userEvent.click(screen.getByText('Malware Prevention Alert on host-7'));

    expect(pageTitle()).toHaveTextContent('Malware Prevention Alert on host-7');
    expect(screen.getByTestId('pageSubtitle')).toHaveTextContent('Malware Prevention Alert');
    expect(screen.getByText('In progress')).toBeInTheDocument();
    expect(screen.getByText(/This preview has no prepared result for it\./)).toBeInTheDocument();
    expect(screen.queryByText('Show sample analysis results')).not.toBeInTheDocument();
  });

  it('names an investigation by its rule alone when the alert has no entity', () => {
    saveAdhocAlerts(
      { ...realAlert, entity: undefined },
      { id: 'latest-network', ruleId: 'network', ruleName: 'Rule B', origin: 'configuration' }
    );
    renderPage('/poc');

    expect(screen.getByRole('button', { name: 'Malware Prevention Alert' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Latest alert from Rule B' })).toBeInTheDocument();
  });

  it('opens the investigation named in the URL', () => {
    registerRule();
    saveAdhocAlerts(sampleRecord('alert-2'), realAlert);

    const { unmount } = renderPage('/poc', undefined, '?investigation=a1b2c3');
    expect(pageTitle()).toHaveTextContent('Malware Prevention Alert on host-7');
    unmount();

    renderPage('/poc', undefined, '?investigation=alert-2');
    expect(pageTitle()).toHaveTextContent('Unusual cloud access by deploy-service');
  });

  it('ignores an alert in the URL that was never picked, and keeps the requested view', () => {
    saveAdhocAlerts(realAlert);

    const { unmount } = renderPage('/poc', undefined, '?investigation=missing');
    expect(pageTitle()).toHaveTextContent('Your investigations');
    unmount();

    window.localStorage.clear();
    renderPage('/poc', { view: 'home' }, '?investigation=missing');
    expect(pageTitle()).toHaveTextContent('Your investigations');
    expect(screen.getByTestId('alertZeroPocNoInvestigations')).toBeInTheDocument();
  });

  it('offers the real rule behind the alert, and adds only that rule', async () => {
    registerRule();
    saveAdhocAlerts(realAlert);
    renderPage('/poc', undefined, '?investigation=a1b2c3');

    expect(screen.getByTestId('alertZeroPocRuleOffer')).toHaveTextContent(
      'AlertZero would investigate each new alert from "Malware Prevention Alert" as it arrives.'
    );
    await userEvent.click(screen.getByTestId('alertZeroPocRuleOfferAccept'));

    expect(savedRuleIds()).toEqual(['rule-uuid-1']);
    expect(screen.getByTestId('alertZeroPocRuleOfferAccepted')).toBeInTheDocument();
  });

  it('makes no offer for a rule the preview does not know, or one that is disabled', () => {
    saveAdhocAlerts(realAlert);
    const { unmount } = renderPage('/poc', undefined, '?investigation=a1b2c3');
    expect(pageTitle()).toHaveTextContent('Malware Prevention Alert on host-7');
    expect(screen.queryByTestId('alertZeroPocRuleOffer')).not.toBeInTheDocument();
    unmount();

    registerRule(false);
    renderPage('/poc', undefined, '?investigation=a1b2c3');
    expect(pageTitle()).toHaveTextContent('Malware Prevention Alert on host-7');
    expect(screen.queryByTestId('alertZeroPocRuleOffer')).not.toBeInTheDocument();
  });

  it('makes no offer when the real rule is already selected', () => {
    registerRule();
    const state = readAlertZeroPreviewState(window.localStorage, BASE_PATH);
    if (!state) throw new Error('No preview state');
    writeAlertZeroPreviewState(window.localStorage, BASE_PATH, {
      ...state,
      scope: { ...state.scope, ruleIds: ['rule-uuid-1'] },
    });
    saveAdhocAlerts(realAlert);
    renderPage('/poc', undefined, '?investigation=a1b2c3');

    expect(pageTitle()).toHaveTextContent('Malware Prevention Alert on host-7');
    expect(screen.queryByTestId('alertZeroPocRuleOffer')).not.toBeInTheDocument();
  });

  it('shows an alert picked elsewhere after a write in this tab, another tab or a return to the window', () => {
    saveSelection(['identity']);
    renderPage('/poc');
    expect(screen.queryByText('Malware Prevention Alert on host-7')).not.toBeInTheDocument();

    // A write through the shared helper announces itself in this tab.
    act(() => saveAdhocAlerts(realAlert));
    expect(screen.getByText('Malware Prevention Alert on host-7')).toBeInTheDocument();

    const key = getAlertZeroPreviewAdhocStorageKey(BASE_PATH);
    const second = { ...realAlert, id: 'd4e5f6', entity: 'host-8' };
    // Another tab's write reaches this tab only as a storage event.
    window.localStorage.setItem(key, JSON.stringify([realAlert, second]));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated' }));
    });
    expect(screen.queryByText('Malware Prevention Alert on host-8')).not.toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key }));
    });
    expect(screen.getByText('Malware Prevention Alert on host-8')).toBeInTheDocument();

    window.localStorage.setItem(key, JSON.stringify([second]));
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(screen.queryByText('Malware Prevention Alert on host-7')).not.toBeInTheDocument();
    expect(screen.getByText('Malware Prevention Alert on host-8')).toBeInTheDocument();
  });

  it('follows the shared change event only while mounted', () => {
    const { unmount } = renderPage('/poc');
    const removed = jest.spyOn(window, 'removeEventListener');

    unmount();

    expect(removed).toHaveBeenCalledWith(ALERTZERO_PREVIEW_CHANGE_EVENT, expect.any(Function));
    removed.mockRestore();
  });
});

describe('DemoPage one-off investigations from Configuration', () => {
  const investigateLatest = (ruleId: string) =>
    userEvent.click(screen.getByTestId(`configuration-investigate-latest-${ruleId}`));
  const runs = () => screen.getByTestId('configuration-adhoc-runs').textContent;
  const { addInfo, addSuccess } = mockKibanaServices.notifications.toasts;

  beforeEach(() => {
    window.localStorage.clear();
    jest.clearAllMocks();
  });

  it('investigates the newest sample alert of the rule, says so, and stays on Configuration', async () => {
    saveSelection(['endpoint']);
    renderPage('/watches/configuration-preview-next');
    expect(runs()).toBe('{}');

    await investigateLatest('endpoint');

    expect(savedAdhocAlerts()).toEqual([{ ...sampleRecord('alert-1'), origin: 'configuration' }]);
    expect(addSuccess).toHaveBeenCalledWith(
      'AlertZero is investigating the latest alert from Suspicious PowerShell activity'
    );
    expect(runs()).toBe('{"endpoint":1}');
    expect(screen.getByTestId('location')).toHaveTextContent('/watches/configuration-preview-next');
    // The rule selection is left as it was saved.
    expect(savedRuleIds()).toEqual(['endpoint']);
  });

  it('starts nothing new when the latest alert is already being investigated, and says so', async () => {
    saveAdhocAlerts(sampleRecord('alert-1'));
    renderPage('/watches/configuration-preview-next');

    await investigateLatest('endpoint');
    await investigateLatest('endpoint');

    expect(savedAdhocAlerts()).toEqual([sampleRecord('alert-1')]);
    expect(runs()).toBe('{"endpoint":1}');
    expect(addSuccess).not.toHaveBeenCalled();
    expect(addInfo).toHaveBeenCalledTimes(2);
    expect(addInfo).toHaveBeenCalledWith(
      'AlertZero is already investigating the latest alert from Suspicious PowerShell activity'
    );
  });

  it('counts a rule without a sample alert once however often it is asked', async () => {
    renderPage('/watches/configuration-preview-next');

    await investigateLatest('network');
    await investigateLatest('network');

    expect(runs()).toBe('{"network":1}');
    expect(addSuccess).toHaveBeenCalledTimes(1);
    expect(addInfo).toHaveBeenCalledTimes(1);
  });

  it('records a rule without a sample alert by its rule alone', async () => {
    renderPage('/watches/configuration-preview-next');

    await investigateLatest('network');

    expect(savedAdhocAlerts()).toEqual([
      {
        id: 'latest-network',
        ruleId: 'network',
        ruleName: 'Potential network beaconing',
        origin: 'configuration',
      },
    ]);
    expect(addSuccess).toHaveBeenCalledWith(
      'AlertZero is investigating the latest alert from Potential network beaconing'
    );
  });

  it('does nothing for a rule the preview does not know', async () => {
    renderPage('/watches/configuration-preview-next');

    await investigateLatest('not-a-rule');

    expect(savedAdhocAlerts()).toEqual([]);
    expect(addSuccess).not.toHaveBeenCalled();
  });

  it('reports a storage failure instead of success', async () => {
    renderPage('/watches/configuration-preview-next');
    const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage full');
    });
    try {
      await investigateLatest('network');
    } finally {
      setItem.mockRestore();
    }

    expect(mockKibanaServices.notifications.toasts.addDanger).toHaveBeenCalledTimes(1);
    expect(addSuccess).not.toHaveBeenCalled();
  });

  it('keeps investigations started elsewhere when it saves again after a failed write', async () => {
    renderPage('/watches/configuration-preview-next');
    const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage full');
    });
    try {
      await investigateLatest('network');
    } finally {
      setItem.mockRestore();
    }
    // Another page records an alert while this one is ahead of storage.
    saveAdhocAlerts(sampleRecord('alert-2'));

    await investigateLatest('endpoint');

    expect(savedAdhocAlerts().map(({ id }) => id)).toEqual([
      'alert-2',
      'latest-network',
      'alert-1',
    ]);
  });

  it('counts the investigations of each rule, wherever they were started', () => {
    saveAdhocAlerts(sampleRecord('alert-1'), sampleRecord('alert-4'), {
      id: 'latest-endpoint',
      ruleId: 'endpoint',
      ruleName: 'Suspicious PowerShell activity',
      origin: 'configuration',
    });
    renderPage('/watches/configuration-preview-next');

    expect(JSON.parse(runs() ?? '')).toEqual({ endpoint: 2, 'sample-windows-1': 1 });
  });
});
