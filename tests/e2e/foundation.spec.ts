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
  await page.getByRole('button', { name: 'Create a new agent', exact: true }).click();
  await page.getByRole('textbox', { name: 'Your goal' }).fill('Discuss ecology with friends.');
  await page.getByRole('button', { name: 'Add reference notes (optional)', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Reference notes', exact: true })
    .fill('Explore local habitats.');
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(page.getByText('Draft saved', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Agents', exact: true }).click();
  await page
    .getByRole('button', { name: 'Resume draft: Discuss ecology with friends.', exact: true })
    .click();
  await expect(page.getByRole('textbox', { name: 'Your goal' })).toHaveValue(
    'Discuss ecology with friends.',
  );
  await page.getByRole('button', { name: 'Add reference notes (optional)', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Reference notes', exact: true })).toHaveValue(
    'Explore local habitats.',
  );
  expect(page.url()).not.toContain('ecology');
});

test('an agent supports setup, a paused preview, and an honest empty recap', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open Index tradeoffs', exact: true }).click();
  await page.getByRole('button', { name: 'Start a conversation', exact: true }).click();
  await page.getByRole('radio', { name: 'Refresh', exact: true }).click();
  await expect(page.getByText('Conversation focus', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'Prepare', exact: true }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('textbox', { name: 'The situation' }).fill('');
  await expect(
    page.getByRole('button', { name: 'Start spoken conversation', exact: true }),
  ).toBeDisabled();
  await page
    .getByRole('textbox', { name: 'The situation' })
    .fill('Explain a query plan at a team meeting.');
  await page.getByRole('textbox', { name: "Today's focus" }).fill('');
  await page.getByRole('button', { name: 'Optional rehearsal details' }).click();
  await page.getByRole('textbox', { name: 'Audience', exact: true }).fill('Backend engineers');
  const eventDate = page.getByRole('textbox', { name: 'Event date (YYYY-MM-DD)' });
  await eventDate.fill('2026-11-31');
  await page.getByRole('button', { name: 'Start spoken conversation', exact: true }).click();
  await expect(
    page.getByText('Enter the event date as YYYY-MM-DD or leave it blank.'),
  ).toBeVisible();
  await eventDate.fill('2026-11-30');
  await page.getByRole('radio', { name: '15 min', exact: true }).click();
  await page.getByRole('button', { name: 'Start spoken conversation', exact: true }).click();
  await expect(page.getByText(/00:0[0-9] \/ 15:00/)).toBeVisible();
  await expect(page.getByText('Preview only · Microphone off', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Interrupt & speak', exact: true }).click();
  await expect(page.getByText('Your turn · Preview only', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByText('Paused · Audio off', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'End', exact: true }).click();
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
  await expect(page.getByRole('button', { name: 'Create a new agent', exact: true })).toBeVisible();
});

test('Prepare keeps a new situation editable until the user is done', async ({ page }) => {
  await page.goto('/agents/agent-kubernetes/setup');
  await page.getByRole('radio', { name: 'Prepare', exact: true }).click();
  const situation = page.getByRole('textbox', { name: 'The situation' });
  await expect(situation).toHaveValue('');
  await situation.pressSequentially('Explain a rollout to my team.');
  await expect(situation).toHaveValue('Explain a rollout to my team.');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByText('Explain a rollout to my team.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start spoken conversation' })).toBeEnabled();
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
  await page.getByRole('button', { name: 'Start spoken conversation', exact: true }).click();
  await expect(
    page.getByText('Transcript choice: Off · No audio recorded', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Mute mic', exact: true }).click();
  await expect(page.getByText('Microphone muted · Preview', { exact: true })).toBeVisible();
});

test('a quick goal can be refined, reviewed, and published as its own agent', async ({ page }) => {
  await page.goto('/');
  await page
    .getByRole('button', { name: 'Understand inflation for everyday conversations', exact: true })
    .click();
  await expect(page.getByRole('textbox', { name: 'Your goal' })).toHaveValue(
    'Understand inflation for everyday conversations',
  );
  await page.getByRole('button', { name: 'Review agent', exact: true }).click();
  await expect(page.getByText('Draft ready to create', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Scope, boundaries & notes' }).click();
  await expect(page.getByText('No notes added.', { exact: true })).not.toBeVisible();
  await page.getByRole('button', { name: 'Refine', exact: true }).click();
  await page.getByRole('textbox', { name: 'Knowledge area' }).fill('Everyday inflation');
  await page
    .getByRole('textbox', { name: 'Conversation approach' })
    .fill('Use examples from grocery shopping.');
  await page.getByRole('button', { name: 'Review agent', exact: true }).click();
  await expect(
    page.getByText('Use examples from grocery shopping.', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Create agent', exact: true }).last().click();
  await expect(
    page.getByRole('heading', { name: 'Everyday inflation', level: 1, exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Open Everyday inflation', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: 'Resume draft: Understand inflation for everyday conversations',
      exact: true,
    }),
  ).toHaveCount(0);
});

test('changing a Quick Start goal clears defaults but keeps explicit edits', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Keep database fundamentals fresh', exact: true }).click();
  const goal = page.getByRole('textbox', { name: 'Your goal' });
  const area = page.getByRole('textbox', { name: 'Knowledge area' });
  await goal.fill('Discuss local habitats with friends.');
  await page.getByRole('button', { name: 'Review agent', exact: true }).click();
  await expect(page.getByText('Add a knowledge area to give this agent a topic.')).toBeVisible();
  await expect(area).toHaveValue('');
  await expect(page.getByRole('radio', { name: 'Build', exact: true })).toBeChecked();

  await area.fill('Local ecology');
  await page.getByRole('radio', { name: 'Refresh', exact: true }).click();
  await goal.fill('Keep my knowledge of local habitats fresh.');
  await expect(area).toHaveValue('Local ecology');
  await expect(page.getByRole('radio', { name: 'Refresh', exact: true })).toBeChecked();
});

test('the recap can mark a revisit and carries the suggested topic into a five-minute refresh', async ({
  page,
}) => {
  await page.goto('/history');
  await page.getByRole('button', { name: 'Read Index tradeoffs recap' }).click();
  await page.getByRole('button', { name: 'Remind me in 7 days' }).click();
  await expect(page.getByText(/No notification is scheduled/)).toBeVisible();
  await page.getByRole('button', { name: 'Remove preview reminder' }).click();
  await expect(page.getByText(/No notification is scheduled/)).not.toBeVisible();
  await page.getByRole('button', { name: 'Practice next conversation' }).click();
  await expect(page.getByRole('radio', { name: 'Refresh', exact: true })).toBeChecked();
  await expect(page.getByRole('radio', { name: '5 min', exact: true })).toBeChecked();
  await expect(
    page
      .getByText('Refresh B-tree leaf node splits and write locks.', { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
});

test('conversation setup imports, edits and removes a reference attachment', async ({ page }) => {
  await page.goto('/agents/agent-kubernetes/setup');
  const add = page.getByRole('button', { name: 'Add attachment', exact: true });
  const choose = async (name: string, content: string) => {
    const chooser = page.waitForEvent('filechooser');
    await add.click();
    await (
      await chooser
    ).setFiles({
      name,
      mimeType: 'text/plain',
      buffer: Buffer.from(content),
    });
  };
  await choose('invalid.zip', 'Unsupported');
  await expect(page.getByText('Choose one of the supported file formats.')).toBeVisible();
  await choose('cluster.csv', 'node,role\na,worker');
  const text = page.getByRole('textbox', { name: 'Context from cluster.csv' });
  await expect(text).toHaveValue('node,role\na,worker');
  await text.fill('Example worker node');
  await page.getByRole('button', { name: 'Hide cluster.csv' }).click();
  await page.getByRole('button', { name: 'Review cluster.csv' }).click();
  await expect(text).toHaveValue('Example worker node');
  await page.getByRole('button', { name: 'Remove cluster.csv' }).click();
  await expect(page.getByText('cluster.csv')).toHaveCount(0);
  await choose('brief.md', '# Deployment notes');
  await page.getByRole('button', { name: 'Start spoken conversation', exact: true }).click();
  await expect(page.getByText('Preview only · Microphone off', { exact: true })).toBeVisible();
});
