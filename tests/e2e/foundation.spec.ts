import { expect, test as base } from '@playwright/test';

const test = base.extend<{ browserErrors: string[] }>({
  browserErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await use(errors);
      expect(errors, 'Browser flows must finish without runtime errors').toEqual([]);
    },
    { auto: true },
  ],
});

test('a typed goal becomes a resumable preview draft without leaking it into the URL', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an agent', exact: true }).click();
  await page.getByRole('textbox', { name: 'Your goal' }).fill('Discuss ecology with friends.');
  await page.getByRole('button', { name: 'Add notes (optional)', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Reference notes', exact: true })
    .fill('Explore local habitats.');
  await page.getByRole('button', { name: 'Save preview draft', exact: true }).click();
  await expect(page.getByText('Added to preview drafts', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Return to agents', exact: true }).click();
  await page
    .getByRole('button', { name: 'Resume draft: Discuss ecology with friends.', exact: true })
    .click();
  await expect(page.getByRole('textbox', { name: 'Your goal' })).toHaveValue(
    'Discuss ecology with friends.',
  );
  await page.getByRole('button', { name: 'Add notes (optional)', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Reference notes', exact: true })).toHaveValue(
    'Explore local habitats.',
  );
  expect(page.url()).not.toContain('ecology');
});

test('an agent supports setup, a paused preview, and an honest empty recap', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open Index tradeoffs', exact: true }).click();
  await page.getByRole('button', { name: 'Start a conversation', exact: true }).click();
  await page.getByRole('radio', { name: 'Prepare', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Open conversation preview', exact: true }),
  ).toBeDisabled();
  await page
    .getByRole('textbox', { name: 'The situation' })
    .fill('Explain a query plan at a team meeting.');
  await page.getByRole('button', { name: 'Open conversation preview', exact: true }).click();
  await expect(page.getByText('Preview only · Microphone off', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pause preview', exact: true }).click();
  await expect(page.getByText('Paused · Audio off', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'End preview', exact: true }).click();
  await expect(page.getByText('No recap in this preview', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'View sample recap', exact: true }).click();
  await expect(page.getByText('What we covered', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Return to agent', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your agent brief', exact: true })).toBeVisible();
});

test('history opens a recap and missing agents offer recovery', async ({ page }) => {
  await page.goto('/history');
  await page.getByRole('button', { name: 'Read Index tradeoffs recap', exact: true }).click();
  await expect(page.getByText('Questions to revisit', { exact: true })).toBeVisible();
  await page.goto('/agents/missing-agent');
  await expect(page.getByText('Agent not found', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Create an agent', exact: true })).toBeVisible();
});

test('brief edits are reviewed before applying and cancellation leaves the agent alone', async ({
  page,
}) => {
  await page.goto('/agents/agent-indexes');
  await page.getByRole('button', { name: 'Edit brief', exact: true }).click();
  await page.getByRole('textbox', { name: 'Agent name', exact: true }).fill('An unapplied name');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Index tradeoffs', exact: true, level: 1 }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Edit brief', exact: true }).click();
  await page.getByRole('textbox', { name: 'Agent name', exact: true }).fill('Index discussions');
  await page.getByRole('button', { name: 'Review changes', exact: true }).click();
  await expect(page.getByText('Keep your continuity', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Index discussions', exact: true, level: 1 }),
  ).toBeVisible();
});

test('a new purpose defaults to a new preview agent while preserving the original', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open Index tradeoffs', exact: true }).click();
  await page.getByRole('button', { name: 'Edit brief', exact: true }).click();
  await page.getByRole('textbox', { name: 'Agent name', exact: true }).fill('Index interviews');
  await page
    .getByRole('textbox', { name: 'Purpose', exact: true })
    .fill('Explain indexing tradeoffs during interviews.');
  await page.getByRole('button', { name: 'Review changes', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Create a new agent', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Create new preview agent', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Index interviews', exact: true, level: 1 }),
  ).toBeVisible();
  await page.goBack();
  await expect(
    page.getByRole('button', { name: 'Open Index tradeoffs', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Open Index interviews', exact: true }),
  ).toBeVisible();
});

test('notes can be edited, read, and cancelled without discarding the saved value', async ({
  page,
}) => {
  await page.goto('/agents/agent-indexes');
  await page.getByRole('button', { name: 'Add notes', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Notes', exact: true })
    .fill('Discuss one query at a time.');
  await page.getByRole('button', { name: 'Save notes', exact: true }).click();
  await page.getByRole('button', { name: 'Read notes', exact: true }).click();
  await expect(page.getByText('Discuss one query at a time.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit notes', exact: true }).click();
  await page.getByRole('textbox', { name: 'Notes', exact: true }).fill('Do not save this change.');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByText('Discuss one query at a time.', { exact: true })).toBeVisible();
});

test('the transcript default can be overridden for an individual preview', async ({ page }) => {
  await page.goto('/settings');
  const defaultSwitch = page.getByRole('switch', {
    name: 'Save full transcripts by default',
    exact: true,
  });
  await expect(defaultSwitch).not.toBeChecked();
  await defaultSwitch.click();
  await page.getByRole('tab', { name: 'Agents', exact: true }).click();
  await page.getByRole('button', { name: 'Open Index tradeoffs', exact: true }).click();
  await page.getByRole('button', { name: 'Start a conversation', exact: true }).click();
  const sessionSwitch = page.getByRole('switch', { name: 'Save full transcript', exact: true });
  await expect(sessionSwitch).toBeChecked();
  await sessionSwitch.click();
  await page.getByRole('button', { name: 'Open conversation preview', exact: true }).click();
  await expect(
    page.getByText('Transcript choice: Off · Preview only', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Mute preview', exact: true }).click();
  await expect(page.getByText('Microphone muted · Preview', { exact: true })).toBeVisible();
});
