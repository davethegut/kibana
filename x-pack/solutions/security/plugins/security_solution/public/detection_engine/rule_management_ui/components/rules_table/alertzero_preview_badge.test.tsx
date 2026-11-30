/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockGetAppUrl, mockNavigateTo } from '@kbn/security-solution-navigation/mocks/navigation';
import { TestProviders } from '../../../../common/mock';
import { AlertZeroPreviewBadge } from './use_columns';

jest.mock('@kbn/security-solution-navigation/src/navigation');

mockGetAppUrl.mockImplementation(({ path }) => path);

const renderBadge = (props: React.ComponentProps<typeof AlertZeroPreviewBadge>) =>
  render(
    <TestProviders>
      <AlertZeroPreviewBadge {...props} />
    </TestProviders>
  );

describe('AlertZeroPreviewBadge', () => {
  it('links to the rule settings with the preview flag', async () => {
    renderBadge({ id: 'rule/1', isPaused: false, isRuleEnabled: true });

    const badge = screen.getByTestId('rulesTableAlertZeroPreviewBadge');
    expect(badge).toHaveTextContent('AlertZero');
    expect(badge.tagName).toBe('A');
    expect(badge).toHaveAttribute(
      'href',
      expect.stringContaining('/id/rule%2F1/edit?alertZeroPreview=true')
    );

    await userEvent.click(badge);

    expect(mockNavigateTo).toHaveBeenCalledWith({
      url: expect.stringContaining('/id/rule%2F1/edit?alertZeroPreview=true'),
    });
  });

  it('says AlertZero investigates new alerts from the rule', async () => {
    renderBadge({ id: 'rule-1', isPaused: false, isRuleEnabled: true });

    await userEvent.hover(screen.getByTestId('rulesTableAlertZeroPreviewBadge'));

    expect(
      await screen.findByText('AlertZero investigates new alerts from this rule. Local preview.')
    ).toBeInTheDocument();
  });

  it('says when the rule is disabled, whether or not AlertZero is paused', async () => {
    renderBadge({ id: 'rule-1', isPaused: false, isRuleEnabled: false });

    await userEvent.hover(screen.getByTestId('rulesTableAlertZeroPreviewBadge'));

    expect(
      await screen.findByText(
        'This rule is disabled, so AlertZero has no new alerts to investigate. Local preview.'
      )
    ).toBeInTheDocument();
    expect(
      screen.queryByText('AlertZero investigates new alerts from this rule. Local preview.')
    ).not.toBeInTheDocument();
  });

  it('says AlertZero is paused when it is', async () => {
    renderBadge({ id: 'rule-1', isPaused: true, isRuleEnabled: true });

    await userEvent.hover(screen.getByTestId('rulesTableAlertZeroPreviewBadge'));

    expect(await screen.findByText('AlertZero is paused. Local preview.')).toBeInTheDocument();
  });
});
