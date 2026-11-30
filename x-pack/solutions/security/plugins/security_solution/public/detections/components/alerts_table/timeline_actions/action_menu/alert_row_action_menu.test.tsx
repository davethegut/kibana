/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { EuiContextMenuPanelItemDescriptor } from '@elastic/eui';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { AlertRowActionMenu, getAlertRowActionGroups } from './alert_row_action_menu';
import {
  ADD_TO_CASE_ACTION_IDS,
  ADD_TO_CHAT_ACTION_ID,
  ALERT_ASSIGNEE_ACTION_IDS,
  ALERT_EXCEPTION_ACTION_IDS,
  ALERT_STATUS_ACTION_IDS,
  ALERT_TAG_ACTION_ID,
  OSQUERY_ACTION_ID,
  RUN_ALERT_WORKFLOW_ACTION_ID,
} from '../../../../../common/constants/action_ids';

const createItem = (key: string, name: string): EuiContextMenuPanelItemDescriptor => ({
  key,
  name,
  'data-test-subj': key,
});

/** Single item helper for group-visibility assertions. */
const oneItem = (key: string) => [createItem(key, key)];

describe('AlertRowActionMenu', () => {
  it('orders alert action groups consistently', () => {
    render(
      <AlertRowActionMenu
        addToCaseItems={[createItem(ADD_TO_CASE_ACTION_IDS.addToCase, 'Add to case')]}
        addToChatItems={[createItem(ADD_TO_CHAT_ACTION_ID, 'Add to chat')]}
        alertAssigneeItems={[createItem(ALERT_ASSIGNEE_ACTION_IDS.assign, 'Assign alert')]}
        alertTagItems={[createItem(ALERT_TAG_ACTION_ID, 'Apply alert tags')]}
        canCreateEndpointEventFilters={false}
        eventFilterItems={[]}
        exceptionItems={[
          createItem(ALERT_EXCEPTION_ACTION_IDS.addEndpointException, 'Add endpoint exception'),
        ]}
        hasAgent
        isAlert
        osqueryItems={[createItem(OSQUERY_ACTION_ID, 'Run Osquery')]}
        panels={[]}
        runAlertWorkflowItems={[createItem(RUN_ALERT_WORKFLOW_ACTION_ID, 'Run workflow')]}
        runDocumentWorkflowItems={[]}
        statusItems={[createItem(ALERT_STATUS_ACTION_IDS.markAsOpen, 'Mark as open')]}
      />
    );

    expect(screen.getAllByRole('menuitem').map(({ textContent }) => textContent)).toEqual([
      'Mark as open',
      'Assign alert',
      'Add to case',
      'Apply alert tags',
      'Add endpoint exception',
      'Run workflow',
      'Run Osquery',
      'Add to chat',
    ]);
    expect(screen.getAllByTestId('securityActionMenuGroupSeparator')).toHaveLength(4);
  });

  it('decorates action items with icons from ACTION_ICONS_BY_ID', () => {
    render(
      <AlertRowActionMenu
        addToCaseItems={[createItem(ADD_TO_CASE_ACTION_IDS.addToCase, 'Add to case')]}
        addToChatItems={[]}
        alertAssigneeItems={[createItem(ALERT_ASSIGNEE_ACTION_IDS.assign, 'Assign alert')]}
        alertTagItems={[createItem(ALERT_TAG_ACTION_ID, 'Apply alert tags')]}
        canCreateEndpointEventFilters={false}
        eventFilterItems={[]}
        exceptionItems={[]}
        hasAgent
        isAlert
        osqueryItems={[createItem(OSQUERY_ACTION_ID, 'Run Osquery')]}
        panels={[]}
        runAlertWorkflowItems={[createItem(RUN_ALERT_WORKFLOW_ACTION_ID, 'Run workflow')]}
        runDocumentWorkflowItems={[]}
        statusItems={[]}
      />
    );

    expect(
      screen
        .getByTestId(ADD_TO_CASE_ACTION_IDS.addToCase)
        .querySelector('[data-euiicon-type="briefcase"]')
    ).toBeInTheDocument();
    expect(
      screen
        .getByTestId(ALERT_ASSIGNEE_ACTION_IDS.assign)
        .querySelector('[data-euiicon-type="users"]')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId(ALERT_TAG_ACTION_ID).querySelector('[data-euiicon-type="tag"]')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId(OSQUERY_ACTION_ID).querySelector('[data-euiicon-type="commandLine"]')
    ).toBeInTheDocument();
    expect(
      screen
        .getByTestId(RUN_ALERT_WORKFLOW_ACTION_ID)
        .querySelector('[data-euiicon-type="workflow"]')
    ).toBeInTheDocument();
  });
});

describe('AlertRowActionMenu AlertZero preview group', () => {
  const previewItem = createItem('alertZeroPreviewInvestigateAlert', 'Investigate with AlertZero');
  const renderMenu = (overrides: Partial<React.ComponentProps<typeof AlertRowActionMenu>> = {}) =>
    render(
      <AlertRowActionMenu
        addToCaseItems={[createItem(ADD_TO_CASE_ACTION_IDS.addToCase, 'Add to case')]}
        addToChatItems={[createItem(ADD_TO_CHAT_ACTION_ID, 'Add to chat')]}
        alertAssigneeItems={[]}
        alertTagItems={[]}
        canCreateEndpointEventFilters={false}
        eventFilterItems={[]}
        exceptionItems={[]}
        hasAgent={false}
        isAlert
        osqueryItems={[]}
        panels={[]}
        runAlertWorkflowItems={[]}
        runDocumentWorkflowItems={[]}
        statusItems={[createItem(ALERT_STATUS_ACTION_IDS.markAsOpen, 'Mark as open')]}
        {...overrides}
      />
    );
  const menuItems = () => screen.getAllByRole('menuitem').map(({ textContent }) => textContent);

  it('renders the preview items first, as their own group', () => {
    renderMenu({ alertZeroPreviewItems: [previewItem] });

    expect(menuItems()).toEqual([
      'Investigate with AlertZero',
      'Mark as open',
      'Add to case',
      'Add to chat',
    ]);
    expect(screen.getAllByTestId('securityActionMenuGroupSeparator')).toHaveLength(3);
    // The status dots stay on the status group.
    expect(
      screen
        .getByTestId(ALERT_STATUS_ACTION_IDS.markAsOpen)
        .querySelector('[data-euiicon-type="dot"]')
    ).toBeInTheDocument();
    expect(
      screen
        .getByTestId('alertZeroPreviewInvestigateAlert')
        .querySelector('[data-euiicon-type="dot"]')
    ).not.toBeInTheDocument();
  });

  it('renders the same menu without preview items as with an empty preview group', () => {
    const { unmount } = renderMenu();
    const without = { items: menuItems(), separators: 2 };
    expect(screen.getAllByTestId('securityActionMenuGroupSeparator')).toHaveLength(2);
    unmount();

    renderMenu({ alertZeroPreviewItems: [] });

    expect(menuItems()).toEqual(without.items);
    expect(screen.getAllByTestId('securityActionMenuGroupSeparator')).toHaveLength(
      without.separators
    );
  });

  it('does not show preview items on a document that is not an alert', () => {
    renderMenu({ alertZeroPreviewItems: [previewItem], isAlert: false });

    expect(menuItems()).toEqual(['Add to case']);
  });
});

describe('getAlertRowActionGroups', () => {
  const emptyProps = {
    addToCaseItems: [],
    addToChatItems: [],
    alertAssigneeItems: [],
    alertTagItems: [],
    canCreateEndpointEventFilters: false,
    eventFilterItems: [],
    exceptionItems: [],
    hasAgent: false,
    isAlert: true,
    osqueryItems: [],
    runAlertWorkflowItems: [],
    runDocumentWorkflowItems: [],
    statusItems: [],
  };

  it('returns empty groups when no items are present (alert mode)', () => {
    const groups = getAlertRowActionGroups({ ...emptyProps, isAlert: true });
    expect(groups.every((g) => g.length === 0)).toBe(true);
  });

  it('returns empty groups when no items are present (document mode)', () => {
    const groups = getAlertRowActionGroups({ ...emptyProps, isAlert: false });
    expect(groups.every((g) => g.length === 0)).toBe(true);
  });

  it('alert mode: includes status, management, exceptions, response, chat groups', () => {
    const groups = getAlertRowActionGroups({
      ...emptyProps,
      isAlert: true,
      statusItems: oneItem('open'),
      alertAssigneeItems: oneItem('assign'),
      exceptionItems: oneItem('exception'),
      runAlertWorkflowItems: oneItem('workflow'),
      addToChatItems: oneItem('chat'),
    });
    // groups: [status, management, exceptions, response, chat]
    expect(groups[0]).toHaveLength(1); // status
    expect(groups[1]).toHaveLength(1); // management (assignee)
    expect(groups[2]).toHaveLength(1); // exceptions
    expect(groups[3]).toHaveLength(1); // response (workflow)
    expect(groups[4]).toHaveLength(1); // chat
  });

  it('document mode: returns a 6-tuple with empty status group at index 0', () => {
    const groups = getAlertRowActionGroups({
      ...emptyProps,
      isAlert: false,
      addToCaseItems: oneItem('case'),
      canCreateEndpointEventFilters: true,
      eventFilterItems: oneItem('filter'),
      runDocumentWorkflowItems: oneItem('doc-workflow'),
    });
    // groups: [statusItems(empty), addToCase, eventFilter, response, chat(empty), alertZeroPreview(empty)]
    expect(groups).toHaveLength(6);
    expect(groups[0]).toHaveLength(0); // status — always empty for events
    expect(groups[1]).toHaveLength(1); // addToCase
    expect(groups[2]).toHaveLength(1); // eventFilter (canCreateEndpointEventFilters=true)
    expect(groups[3]).toHaveLength(1); // response (docWorkflow)
    expect(groups[4]).toHaveLength(0); // chat — always empty for events
    expect(groups[5]).toHaveLength(0); // AlertZero preview — always empty for events
  });

  it('places remove from case after add to case in both modes', () => {
    const caseProps = {
      ...emptyProps,
      addToCaseItems: oneItem('add'),
      removeFromCaseItems: oneItem('remove'),
    };

    expect(getAlertRowActionGroups({ ...caseProps, isAlert: true })[1]).toEqual([
      ...oneItem('add'),
      ...oneItem('remove'),
    ]);
    expect(getAlertRowActionGroups({ ...caseProps, isAlert: false })[1]).toEqual([
      ...oneItem('add'),
      ...oneItem('remove'),
    ]);
  });

  it('hasItems agrees with the menu rendering across gate permutations', () => {
    // All-empty → no items
    expect(getAlertRowActionGroups(emptyProps).some((g) => g.length > 0)).toBe(false);

    // Any single item → hasItems
    expect(
      getAlertRowActionGroups({ ...emptyProps, statusItems: oneItem('open') }).some(
        (g) => g.length > 0
      )
    ).toBe(true);

    expect(
      getAlertRowActionGroups({ ...emptyProps, addToCaseItems: oneItem('case') }).some(
        (g) => g.length > 0
      )
    ).toBe(true);
  });

  it('alert mode: adds the AlertZero preview group after the others, which keep their positions', () => {
    const groups = getAlertRowActionGroups({
      ...emptyProps,
      isAlert: true,
      statusItems: oneItem('open'),
      addToChatItems: oneItem('chat'),
      alertZeroPreviewItems: oneItem('preview'),
    });
    expect(groups).toHaveLength(6);
    expect(groups[0]).toEqual(oneItem('open'));
    expect(groups[4]).toEqual(oneItem('chat'));
    expect(groups[5]).toEqual(oneItem('preview'));
  });

  it('counts a preview item as something to show, so the row menu is enabled for it alone', () => {
    const groups = getAlertRowActionGroups({
      ...emptyProps,
      isAlert: true,
      alertZeroPreviewItems: oneItem('preview'),
    });
    expect(groups.some((g) => g.length > 0)).toBe(true);
  });

  it('document mode: leaves the AlertZero preview group empty', () => {
    const groups = getAlertRowActionGroups({
      ...emptyProps,
      isAlert: false,
      alertZeroPreviewItems: oneItem('preview'),
    });
    expect(groups).toHaveLength(6);
    expect(groups.every((g) => g.length === 0)).toBe(true);
  });
});
