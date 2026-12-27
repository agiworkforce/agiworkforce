import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Tabs, TabsList, TabsTrigger } from '../Tabs';

afterEach(cleanup);

describe('Tabs', () => {
  it('lets the track grow with its buttons and fills the chosen one like every chosen row', () => {
    render(
      <Tabs defaultValue="settings">
        <TabsList>
          <TabsTrigger value="settings">Settings</TabsTrigger>
          <TabsTrigger value="data">Data</TabsTrigger>
        </TabsList>
      </Tabs>,
    );

    expect(screen.getByRole('tablist').className).toMatch(/(?:^| )min-h-10(?: |$)/);
    expect(screen.getByRole('tablist').className).not.toMatch(/(?:^| )h-10(?: |$)/);
    expect(screen.getByRole('tab', { name: 'Settings' }).className).toContain(
      'data-[state=active]:bg-[var(--chat-surface-selected)]',
    );
  });
});
