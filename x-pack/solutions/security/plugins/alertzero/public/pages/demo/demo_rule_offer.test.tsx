/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { EuiProvider } from '@elastic/eui';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nProvider } from '@kbn/i18n-react';
import { DemoRuleOffer } from './demo_rule_offer';
import type { DemoRuleOfferProps } from './demo_rule_offer';

const renderOffer = (overrides: Partial<DemoRuleOfferProps> = {}) => {
  const props: DemoRuleOfferProps = {
    ruleLabel: 'Suspicious PowerShell activity',
    state: 'offer',
    onAccept: jest.fn(),
    onManage: jest.fn(),
    ...overrides,
  };
  render(
    <EuiProvider>
      <I18nProvider>
        <DemoRuleOffer {...props} />
      </I18nProvider>
    </EuiProvider>
  );
  return props;
};

describe('DemoRuleOffer', () => {
  it('names the one rule it would switch on and waits for the customer', async () => {
    const { onAccept, onManage } = renderOffer();

    expect(
      screen.getByRole('heading', { name: 'Investigate new alerts from this rule automatically' })
    ).toBeInTheDocument();
    expect(screen.getByTestId('alertZeroPocRuleOffer')).toHaveTextContent(
      'from "Suspicious PowerShell activity" as it arrives. No other rule is switched on.'
    );
    expect(onAccept).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Investigate automatically' }));

    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(onManage).not.toHaveBeenCalled();
  });

  it('says before the customer accepts when AlertZero is paused', () => {
    renderOffer({ paused: true });

    expect(screen.getByTestId('alertZeroPocRuleOffer')).toHaveTextContent(
      'AlertZero is paused. Selecting "Suspicious PowerShell activity" means its new alerts are investigated once you resume.'
    );
    expect(screen.queryByText(/as it arrives/)).not.toBeInTheDocument();
  });

  it('confirms the rule is investigated and leads to Configuration', async () => {
    const { onManage } = renderOffer({ state: 'accepted' });

    expect(screen.getByTestId('alertZeroPocRuleOfferAccepted')).toHaveTextContent(
      'AlertZero now investigates new alerts from this rule'
    );
    expect(screen.getByText('No other rule was switched on.')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Investigate automatically' })
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Manage in Configuration' }));

    expect(onManage).toHaveBeenCalledTimes(1);
  });

  it('says when the rule is selected but AlertZero is paused', () => {
    renderOffer({ state: 'acceptedPaused' });

    expect(screen.getByTestId('alertZeroPocRuleOfferAccepted')).toHaveTextContent(
      'This rule is selected, but AlertZero is paused'
    );
    expect(screen.getByText(/until you resume AlertZero in Configuration/)).toBeInTheDocument();
  });
});
