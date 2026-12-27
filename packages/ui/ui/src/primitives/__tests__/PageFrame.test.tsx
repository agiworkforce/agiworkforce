import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmptyState } from '../EmptyState';
import { PageFrame, PageHeader } from '../PageFrame';
import { SearchInput } from '../SearchInput';
import { SegmentedControl } from '../SegmentedControl';
import { Tabs, TabsList, TabsTrigger } from '../Tabs';

afterEach(cleanup);

const classes = (element: HTMLElement) => element.className.split(' ');

describe('the parts of every main page', () => {
  it('names the page once and puts its actions beside the name', () => {
    render(
      <PageFrame data-testid="frame">
        <PageHeader
          title="Projects"
          description="What belongs together."
          actions={<button type="button">New project</button>}
        />
      </PageFrame>,
    );
    expect(classes(screen.getByRole('heading', { level: 1, name: 'Projects' }))).toContain(
      'text-display',
    );
    expect(screen.getByRole('button', { name: 'New project' }).closest('header')).not.toBeNull();
    expect(classes(screen.getByTestId('frame'))).toEqual(
      expect.arrayContaining(['max-w-5xl', 'md:pt-12']),
    );
  });

  it('breaks a name of one long word where the page ends', () => {
    const name = 'a'.repeat(200);
    render(<PageHeader title={name} />);
    expect(classes(screen.getByRole('heading', { name }))).toEqual(
      expect.arrayContaining(['max-w-full', 'wrap-break-word']),
    );
  });

  it('draws a chosen tab the same in both rows of tabs, without a line or a track', () => {
    render(
      <>
        <Tabs defaultValue="a">
          <TabsList>
            <TabsTrigger value="a">Settings</TabsTrigger>
          </TabsList>
        </Tabs>
        <SegmentedControl
          aria-label="Filter"
          options={[{ value: 'all', label: 'All' }]}
          value="all"
          onValueChange={() => {}}
        />
      </>,
    );
    const tab = screen.getByRole('tab', { name: 'Settings' });
    const filter = screen.getByRole('button', { name: 'All' });
    for (const item of [tab, filter]) {
      expect(classes(item)).toEqual(
        expect.arrayContaining(['h-8', 'gap-1.5', 'rounded-md', 'px-3', 'text-sm']),
      );
      expect(item.className).not.toMatch(/(?<![\w-])border(?![\w-])/u);
      expect(item.className).toContain('--chat-surface-selected');
    }
    expect(screen.getByRole('tablist').className).not.toMatch(/bg-|border/u);
  });

  it('gives a search field the corner of a field', () => {
    render(<SearchInput aria-label="Search files" />);
    expect(classes(screen.getByRole('searchbox', { name: 'Search files' }))).toEqual(
      expect.arrayContaining(['h-10', 'rounded-md']),
    );
  });

  it('says of an empty place one title, one sentence and one button, in no box', () => {
    const onClick = vi.fn();
    render(
      <EmptyState
        title="No projects yet"
        description="A project keeps chats together."
        action={{ label: 'New project', onClick }}
      />,
    );
    const place = screen.getByRole('status', { name: 'No projects yet' });
    expect(place.className).not.toMatch(/border|bg-/u);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    screen.getByRole('button', { name: 'New project' }).click();
    expect(onClick).toHaveBeenCalledOnce();
  });
});
