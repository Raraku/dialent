import { expect, test as base } from '@playwright/test';
import { indexDialogue } from '../../src/fixtures/data';
const test = base.extend<{ browserErrors: string[] }>({
  browserErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await use(errors);
      expect(errors, 'Flows must finish without runtime errors').toEqual([]);
    },
    { auto: true },
  ],
});

test('home uses one hero, quiet rows and avatar settings without tabs', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Open Index tradeoffs', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'New agent', exact: true })).toBeVisible();
  await expect(page.getByRole('tablist')).toHaveCount(0);
  await page.getByRole('button', { name: 'Open settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Archived agents/ })).toBeVisible();
});

test('privacy settings link to the published policy and terms', async ({ page }) => {
  await page.goto('/settings');
  await page.getByRole('button', { name: /Privacy & data/ }).click();
  await expect(page.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute(
    'href',
    'https://dialent.app/privacy',
  );
  await expect(page.getByRole('link', { name: 'Terms of Use' })).toHaveAttribute(
    'href',
    'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/',
  );
});

test('settings opens each speech provider chooser before Apple controls', async ({ page }) => {
  await page.goto('/settings');
  await page.getByRole('button', { name: /Recognition.*Apple/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Recognition provider', exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Open the latest Dialent iPhone build/)).toHaveCount(0);
  await page.getByRole('button', { name: /Apple.*On-device/ }).click();
  await expect(page.getByRole('heading', { name: 'Apple recognition', exact: true })).toBeVisible();
  await expect(page.getByText(/Open the latest Dialent iPhone build/)).toBeVisible();
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Recognition provider', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await page.getByRole('button', { name: /Voice.*Apple/ }).click();
  await expect(page.getByRole('heading', { name: 'Voice provider', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Apple.*On-device/ }).click();
  await expect(page.getByRole('heading', { name: 'Apple voice', exact: true })).toBeVisible();
});

test('typed creation saves and resumes a private goal, notes, and attachments', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New agent', exact: true }).click();
  await page.getByRole('button', { name: 'Type instead', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Your goal', exact: true })
    .fill('Discuss ecology with friends.');
  await page.getByRole('button', { name: 'Add notes', exact: true }).click();
  await page.getByRole('textbox', { name: 'Notes', exact: true }).fill('Explore local habitats.');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add attachment', exact: true }).click();
  await (
    await chooser
  ).setFiles({
    name: 'field-notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Recorded near the river.'),
  });
  const passage = page.getByRole('textbox', { name: 'Context from field-notes.txt' });
  await expect(passage).toHaveValue('Recorded near the river.');
  await passage.fill('Reviewed: north side of the river.');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page
    .getByRole('button', { name: 'Resume draft: Discuss ecology with friends.', exact: true })
    .click();
  await expect(page.getByRole('textbox', { name: 'Your goal', exact: true })).toHaveValue(
    'Discuss ecology with friends.',
  );
  await page.getByRole('button', { name: 'Edit notes', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Notes', exact: true })).toHaveValue(
    'Explore local habitats.',
  );
  await page.getByRole('button', { name: 'Review field-notes.txt' }).click();
  await expect(passage).toHaveValue('Reviewed: north side of the river.');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const area = page.getByRole('textbox', { name: 'Knowledge area', exact: true });
  await expect(area).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit brief details', exact: true }).click();
  await area.fill('Ecology');
  await page.getByRole('button', { name: 'Review agent', exact: true }).click();
  await page.getByRole('button', { name: 'More details', exact: true }).click();
  await expect(page.getByText('field-notes.txt', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Create agent', exact: true }).click();
  await page.getByRole('button', { name: /^Brief & notes/ }).click();
  await page.getByRole('button', { name: /^Attachments/ }).click();
  await page.getByRole('button', { name: 'Review field-notes.txt' }).click();
  await expect(passage).toHaveValue('Reviewed: north side of the river.');
  expect(page.url()).not.toContain('field-notes');
});

test('closing a first goal keeps an editable draft and the reviewed focus reaches Practice', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New agent', exact: true }).click();
  const goal = 'Keep database fundamentals fresh';
  await page.getByRole('button', { name: goal, exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Your goal' })).toHaveValue(goal);
  await page.getByRole('button', { name: 'Close creation' }).click();
  await page.getByRole('button', { name: 'Resume draft: ' + goal, exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Edit brief details' }).click();
  const focus = 'Explain why an index changes query time.';
  await page.getByRole('textbox', { name: 'First conversation focus' }).fill(focus);
  await page.getByRole('button', { name: 'Review agent' }).click();
  await expect(page.getByText(focus, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Create agent', exact: true }).click();
  await page.getByRole('button', { name: 'Configure conversation' }).click();
  await page.getByRole('button', { name: "Edit today's focus" }).click();
  await expect(page.getByRole('textbox', { name: "Today's focus" })).toHaveValue(focus);
});

test('a starter goal can be refined, reviewed, named and published', async ({ page }) => {
  await page.goto('/create');
  await page
    .getByRole('button', { name: 'Understand inflation for everyday conversations', exact: true })
    .click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const edit = page.getByRole('button', { name: 'Edit brief details', exact: true });
  const name = page.getByRole('textbox', { name: 'Name', exact: true });
  await expect(edit).toHaveAttribute('aria-expanded', 'false');
  await expect(name).toHaveCount(0);
  await edit.click();
  await expect(edit).toHaveAttribute('aria-expanded', 'true');
  await name.fill('Everyday inflation');
  await page
    .getByRole('textbox', { name: "How we'll talk", exact: true })
    .fill('Use examples from grocery shopping.');
  const review = page.getByRole('button', { name: 'Review agent', exact: true });
  await edit.click();
  await expect(name).toHaveCount(0);
  await review.click();
  await expect(
    page.getByText('Use examples from grocery shopping.', { exact: true }),
  ).toBeVisible();
  const more = page.getByRole('button', { name: 'More details', exact: true });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText('Opening question', { exact: true })).toHaveCount(0);
  await more.click();
  await expect(page.getByText('Opening question', { exact: true })).toBeVisible();
  await edit.click();
  await expect(name).toHaveValue('Everyday inflation');
  await review.click();
  await page.getByRole('button', { name: 'Create agent', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Everyday inflation', level: 1, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Conversations/ })).toBeVisible();
});

test('setup is a sheet and Prepare requires a situation before rehearsal', async ({ page }) => {
  await page.goto('/agents/agent-kubernetes');
  await page.getByRole('button', { name: 'Configure conversation', exact: true }).click();
  await page.getByRole('radio', { name: 'Prepare', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Start rehearsal', exact: true })).toBeDisabled();
  await page
    .getByRole('textbox', { name: 'The situation', exact: true })
    .fill('Explain a rollout to my team.');
  await page.getByRole('radio', { name: '15 min', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Start rehearsal', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Start rehearsal', exact: true }).click();
  await expect(page.getByText(/Prepare · 0:0\d of 15:00/)).toBeVisible();
  await page.getByRole('button', { name: 'Interrupt', exact: true }).click();
  await expect(page.getByText('Your turn · preview only', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByText('Paused · audio off · timer stopped', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await page.getByRole('button', { name: 'End conversation', exact: true }).click();
  await page.getByRole('button', { name: 'End conversation', exact: true }).last().click();
  await expect(
    page.getByRole('heading', { name: 'No recap this time.', exact: true }),
  ).toBeVisible();
});

test('conversation setup imports, edits and removes a reference attachment', async ({ page }) => {
  await page.goto('/agents/agent-kubernetes');
  await page.getByRole('button', { name: 'Configure conversation', exact: true }).click();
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
  await page.getByRole('button', { name: 'Start conversation', exact: true }).click();
  await expect(page.getByText('Sample reply · microphone off', { exact: true })).toBeVisible();
});

test('direct Start bypasses setup and leaves an honest preview', async ({ page }) => {
  await page.goto('/agents/agent-indexes');
  await page.getByRole('button', { name: 'Start conversation', exact: true }).click();
  await expect(page.getByText('Sample reply · microphone off', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Configure conversation' })).toHaveCount(0);
});

test('Practice keeps earlier turns in the main scroll and resizes them during conversation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/agents/agent-indexes');
  await page.getByRole('button', { name: 'Start conversation', exact: true }).click();
  const partner = page.getByText(indexDialogue.partner, { exact: true });
  const earlier = page.getByText(indexDialogue.user, { exact: true });
  await expect(partner).toHaveCSS('font-size', '22px');
  await page.getByRole('button', { name: 'Interrupt', exact: true }).click();
  await expect(page.getByText('Your turn · preview only', { exact: true })).toBeVisible();
  await expect(partner).toHaveCSS('font-size', '22px');
  await expect(earlier).toHaveCSS('font-size', '22px');
  const size = page.getByRole('button', { name: 'Text size', exact: true });
  await expect(page.getByRole('button', { name: 'Open conversation transcript' })).toHaveCount(0);
  await size.click();
  await expect(size).toHaveAttribute('aria-expanded', 'true');
  const larger = page.getByRole('button', { name: 'Larger text', exact: true });
  const smaller = page.getByRole('button', { name: 'Smaller text', exact: true });
  await larger.click();
  await larger.click();
  await expect(larger).toBeDisabled();
  await expect(partner).toHaveCSS('font-size', '30px');
  await expect(earlier).toHaveCSS('font-size', '30px');
  await smaller.click();
  await size.click();
  await expect(size).toHaveAttribute('aria-expanded', 'false');
  await expect(partner).toHaveCSS('font-size', '26px');
  const visual = page.getByTestId('practice-visual-bar');
  await visual.scrollIntoViewIfNeeded();
  await expect(visual).toBeInViewport();
  await earlier.scrollIntoViewIfNeeded();
  await expect(earlier).toBeInViewport();
  await expect(page.getByText('Your turn · preview only', { exact: true })).toBeVisible();
});

for (const { agent, kind, title, mark, count, dark } of [
  {
    agent: 'agent-kubernetes',
    kind: 'sketch',
    title: 'Quorum with one member offline',
    mark: 'path',
    count: 7,
    dark: true,
  },
  {
    agent: 'agent-indexes',
    kind: 'bar',
    title: 'Write latency with and without the index',
    mark: 'rect',
    count: 2,
    dark: false,
  },
  {
    agent: 'agent-monetary-policy',
    kind: 'line',
    title: 'Inflation approaching a 2% target',
    mark: 'circle',
    count: 5,
    dark: true,
  },
]) {
  test(`Practice displays a ${kind} beside the sample reply on a small screen`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
    await page.goto(`/agents/${agent}`);
    await page.getByRole('button', { name: 'Start conversation', exact: true }).click();
    const visual = page.getByTestId(`practice-visual-${kind}`);
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await expect(page.getByText('Sample reply · microphone off', { exact: true })).toBeVisible();
    await expect(visual.locator('svg')).toBeVisible();
    await expect(visual.locator(`svg ${mark}`)).toHaveCount(count);
    if (kind !== 'sketch') await expect(page.getByText('Illustrative data')).toBeVisible();
    const bounds = await visual.boundingBox();
    expect(bounds?.width).toBeGreaterThan(200);
    expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(320);
    await expect(
      page.getByRole('button', { name: 'End conversation', exact: true }),
    ).toBeInViewport();
  });
}

test('per-agent conversations filter and open recaps', async ({ page }) => {
  await page.goto('/agents/agent-indexes/conversations');
  await expect(page.getByRole('heading', { name: 'Conversations', exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'Refresh', exact: true }).click();
  await expect(page.getByText('No conversations in this intention yet.')).toBeVisible();
  await page.getByRole('radio', { name: 'Prepare', exact: true }).click();
  await expect(
    page.getByRole('button', { name: /Open Index tradeoffs conversation:/ }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: /Open Index tradeoffs conversation:/ })
    .first()
    .click();
  await expect(page.getByText('What we covered', { exact: true })).toBeVisible();
  await expect(page.getByText('Worth keeping', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to agent', exact: true }).first().click();
  await expect(
    page.getByRole('heading', { name: 'Index tradeoffs', exact: true, level: 1 }),
  ).toBeVisible();
  await page.getByRole('button', { name: /What it remembers/ }).click();
  await expect(page.getByRole('heading', { name: 'What it remembers' })).toBeVisible();
  await expect(page.getByText(/Say “Remember that…” to save a note/)).toBeVisible();
});

test('Brief & notes saves agent attachments and can remove them later', async ({ page }) => {
  await page.goto('/agents/agent-indexes/brief');
  const attachments = page.getByRole('button', { name: /^Attachments/ });
  await attachments.click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add attachment', exact: true }).click();
  await (
    await chooser
  ).setFiles({
    name: 'index-workshop.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# Index workshop'),
  });
  const passage = page.getByRole('textbox', { name: 'Context from index-workshop.md' });
  await expect(passage).toHaveValue('# Index workshop');
  await passage.fill('# Reviewed workshop');
  await page.getByRole('button', { name: 'Save attachments', exact: true }).click();
  await expect(page.getByText('index-workshop.md', { exact: true })).toBeVisible();
  await attachments.click();
  await page.getByRole('button', { name: 'Review index-workshop.md' }).click();
  await expect(passage).toHaveValue('# Reviewed workshop');
  await page.getByRole('button', { name: 'Remove index-workshop.md' }).click();
  await page.getByRole('button', { name: 'Save attachments', exact: true }).click();
  await expect(page.getByText('index-workshop.md', { exact: true })).toHaveCount(0);
});

test('notes edit and cancellation preserve the saved value', async ({ page }) => {
  await page.goto('/agents/agent-indexes/brief');
  await page.getByRole('button', { name: /Notes/ }).click();
  await page
    .getByRole('textbox', { name: 'Notes', exact: true })
    .fill('Discuss one query at a time.');
  await page.getByRole('button', { name: 'Save notes', exact: true }).click();
  await expect(page.getByText('Discuss one query at a time.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Notes/ }).click();
  await page.getByRole('textbox', { name: 'Notes', exact: true }).fill('Do not save this.');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByText('Discuss one query at a time.', { exact: true })).toBeVisible();
});

test('brief edits show only changes before applying', async ({ page }) => {
  await page.goto('/agents/agent-indexes/brief');
  await page.getByRole('button', { name: /Edit brief/ }).click();
  await page.getByRole('textbox', { name: 'Agent name', exact: true }).fill('Index discussions');
  await page.getByRole('button', { name: 'Review changes', exact: true }).click();
  await expect(
    page.getByText('Same purpose, so memory and history carry over.', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Apply changes', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Index discussions', exact: true, level: 1 }),
  ).toBeVisible();
});

test('changing purpose offers a separate agent and keeps the old one', async ({ page }) => {
  await page.goto('/agents/agent-indexes/brief');
  await page.getByRole('button', { name: /Edit brief/ }).click();
  await page.getByRole('textbox', { name: 'Agent name', exact: true }).fill('Index interviews');
  await page
    .getByRole('textbox', { name: 'Purpose', exact: true })
    .fill('Explain index tradeoffs during interviews.');
  await page.getByRole('button', { name: 'Review changes', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Create a new agent', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Create new preview agent', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Index interviews', exact: true, level: 1 }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await page.getByRole('button', { name: 'Open Index tradeoffs', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Index tradeoffs', exact: true, level: 1 }),
  ).toBeVisible();
});

test('revisit uses cadence choices and device time zone', async ({ page }) => {
  await page.goto('/agents/agent-indexes/reminder');
  await page.getByRole('switch', { name: 'Remind me to revisit', exact: true }).click();
  await page.getByRole('radio', { name: '2 weeks', exact: true }).click();
  await page.getByLabel('Revisit time', { exact: true }).fill('19:30');
  await expect(page.getByText(/this device/)).toBeVisible();
  await expect(page.getByText(/Next revisit:/)).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
});

test('missing records and old history links return to agents', async ({ page }) => {
  await page.goto('/agents/missing-agent');
  await expect(
    page.getByRole('heading', { name: 'This isn’t here anymore.', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Back to your agents', exact: true }).click();
  await expect(page.getByRole('button', { name: 'New agent', exact: true })).toBeVisible();
  await page.goto('/history');
  await expect(page.getByRole('button', { name: 'New agent', exact: true })).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) {
  for (const width of [320, 430]) {
    test(`core pages fit a ${width}px phone in ${colorScheme} mode`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height: width === 320 ? 568 : 932 });
      for (const route of [
        '/',
        '/create',
        '/settings',
        '/settings/recognition',
        '/settings/voice',
        '/agents/agent-indexes',
        '/sessions/session-indexes/recap',
        '/privacy',
      ]) {
        await page.goto(route);
        await page.getByRole('heading').first().waitFor();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(overflow, `${route} overflows at ${width}px in ${colorScheme}`).toBe(false);
      }
    });
  }
}

test('a path is optional, editable, and progresses by an explicit recap choice', async ({
  page,
}) => {
  await page.goto('/create');
  await page.getByRole('button', { name: 'Type instead', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Your goal', exact: true })
    .fill('I want to properly understand Fourier transforms.');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Keep it as one agent' })).toBeVisible();
  await page.getByRole('button', { name: 'Make it a path' }).click();
  await expect(page.getByRole('heading', { name: 'Fourier transforms' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await page.getByRole('button', { name: 'Reorder', exact: true }).click();
  await page.getByRole('button', { name: 'Move Fourier series down' }).click();
  await page.getByRole('button', { name: 'Done reordering' }).click();
  await page.getByRole('button', { name: 'Edit Time and frequency' }).click();
  await page
    .getByRole('textbox', { name: 'Purpose', exact: true })
    .fill('Read a song in time and frequency.');
  await page.getByRole('button', { name: 'Save module' }).click();
  await expect(page.getByText('Read a song in time and frequency.')).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page
    .getByRole('button', {
      name: 'Resume draft: I want to properly understand Fourier transforms.',
    })
    .click();
  await expect(page.getByText('Read a song in time and frequency.')).toBeVisible();
  await page.getByRole('button', { name: 'Create path' }).click();
  await expect(page.getByText('Mathematics · Path · 1 of 6 done')).toBeVisible();
  await page.getByRole('button', { name: 'Open Integration, refreshed, Skipped' }).click();
  await expect(page.getByRole('heading', { name: 'Integration, refreshed' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to Fourier transforms path' }).click();
  await page.getByRole('button', { name: 'Start conversation' }).click();
  await expect(page.getByText('Sample reply · microphone off')).toBeVisible();
  await page.getByRole('button', { name: 'End conversation', exact: true }).click();
  await page.getByRole('button', { name: 'End conversation', exact: true }).last().click();
  await expect(
    page.getByRole('heading', { name: 'Ready for Complex exponentials?' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'One more talk on this first' })).toBeVisible();
  await page.getByRole('button', { name: 'Move on' }).click();
  await expect(page.getByRole('heading', { name: 'Complex exponentials' })).toBeVisible();
  await expect(page.getByText('Module 3 of 6')).toBeVisible();
  await page.getByRole('button', { name: 'Back to Fourier transforms path' }).click();
  await expect(page.getByText('Mathematics · Path · 2 of 6 done')).toBeVisible();
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Open Fourier transforms path' })).toHaveCount(1);
});

test('a standalone agent can become the first module of a new path', async ({ page }) => {
  await page.goto('/agents/agent-indexes');
  await page.getByRole('button', { name: /^Build a path/ }).click();
  await page.getByRole('button', { name: 'Suggest modules' }).click();
  await expect(page.getByText('Existing agent', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit Index tradeoffs' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Reorder', exact: true }).click();
  await page.getByRole('button', { name: 'Move Review and apply up' }).click();
  await page.getByRole('button', { name: 'Done reordering' }).click();
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await page.getByRole('button', { name: 'Create path' }).click();
  await expect(page.getByText(/Path · 1 of 3 done/)).toBeVisible();
  await page.getByRole('button', { name: 'Open Index tradeoffs, Up next', exact: true }).click();
  await expect(page).toHaveURL(/\/agents\/agent-indexes$/);
  await expect(
    page.getByText('Module 1 of 3', { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Conversations 1', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Build a path/ })).toHaveCount(0);
});

test('a path change previews only affected modules at a narrow dark viewport', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/create');
  await page.getByRole('button', { name: 'Type instead', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Your goal', exact: true })
    .fill('Help me learn Fourier transforms.');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Make it a path' }).click();
  await page.getByRole('button', { name: 'Create path' }).click();
  await page.getByRole('button', { name: 'Change the path', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'What’s different?' })
    .fill('I’m fine with complex numbers. I want to understand audio EQ.');
  await page.getByRole('button', { name: 'Review changes' }).click();
  await expect(page.getByText('Module 3 · optional')).toBeVisible();
  await expect(page.getByText('Module 6 · reworded')).toBeVisible();
  await expect(page.getByText('New · module 7')).toBeVisible();
  await expect(page.getByText('Fourier series', { exact: true })).not.toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('button', { name: 'Apply changes' }).click();
  await expect(
    page.getByRole('button', { name: 'Open Complex exponentials, Skipped' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Open What an EQ is actually doing' }).click();
  await expect(page.getByRole('heading', { name: 'What an EQ is actually doing' })).toBeVisible();
  await page.getByRole('button', { name: 'Configure conversation' }).click();
  await expect(page.getByRole('radio', { name: 'Prepare', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'The situation', exact: true })).toHaveValue(
    'Explain it to a friend who mixes.',
  );
});

test('the single-agent choice still creates one regular agent', async ({ page }) => {
  await page.goto('/create');
  await page.getByRole('button', { name: 'Type instead', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Your goal', exact: true })
    .fill('Help me learn Fourier transforms.');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Keep it as one agent', exact: true }).click();
  await page.getByRole('button', { name: 'Create agent', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Fourier transforms', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: /Back to .* path/ })).toHaveCount(0);
});
