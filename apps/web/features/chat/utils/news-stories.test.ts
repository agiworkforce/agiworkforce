import { describe, expect, it } from 'vitest';
import { hasNewsIntent, selectNewsStories, storyAge } from './news-stories';

const NOW = new Date('2026-11-26T18:00:00Z');
const T = (s: string) => `${s} and what it means for the industry`;

describe('news stories', () => {
  it('recognizes news questions', () => {
    expect(hasNewsIntent('What are the top tech news stories today?')).toBe(true);
    expect(hasNewsIntent('Any headlines about the Fed?')).toBe(true);
    expect(hasNewsIntent('Write a function that parses dates')).toBe(false);
  });

  it('keeps recent dated stories, newest first, one per outlet first', () => {
    const stories = selectNewsStories(
      [
        {
          url: 'https://www.reuters.com/tech/story-a-2026',
          title: T('A'),
          publishedDate: '2026-11-26T10:00:00Z',
        },
        {
          url: 'https://www.reuters.com/tech/story-b-2026',
          title: T('B'),
          publishedDate: '2026-11-26T16:00:00Z',
        },
        {
          url: 'https://apnews.com/article/story-c-2026',
          title: T('C'),
          publishedDate: '2026-11-25',
        },
        {
          url: 'https://old.example/news/story-d-2026',
          title: T('D'),
          publishedDate: '2026-10-01',
        },
        { url: 'https://nodate.example/news/story-e-2026', title: T('E') },
      ],
      NOW,
    );
    expect(stories.map((s) => s.title.slice(0, 1))).toEqual(['B', 'C', 'E', 'A']);
    expect(stories[2]?.publishedAt).toBeUndefined();
  });

  it('leaves out roundups, index pages and home pages', () => {
    const stories = selectNewsStories(
      [
        { url: 'https://aidr.today/', title: 'AI;DR | ranked AI digest | aidr.today' },
        {
          url: 'https://aiweekly.co/news/nov-26',
          title: 'AI News Today, November 26: Top Stories',
        },
        { url: 'https://www.techmeme.com/river', title: 'River' },
        {
          url: 'https://www.reuters.com/technology/sap-job-cuts-2026-11-26/',
          title: 'SAP considers at least 10,000 job cuts in AI restructuring',
        },
        {
          url: 'https://www.cnbc.com/2026/11/26/stocks-tariffs.html',
          title: 'Stocks climb as traders shrug off latest US tariff threat',
        },
      ],
      NOW,
    );
    expect(stories.map((s) => s.outlet)).toEqual(['reuters.com', 'cnbc.com']);
  });

  it('shows nothing with fewer than two stories', () => {
    expect(
      selectNewsStories(
        [{ url: 'https://a.example/news/one-story', title: T('A'), publishedDate: '2026-11-26' }],
        NOW,
      ),
    ).toEqual([]);
  });

  it('describes the age', () => {
    expect(storyAge(new Date('2026-11-26T17:30:00Z'), NOW)).toBe('30 min ago');
    expect(storyAge(new Date('2026-11-26T12:00:00Z'), NOW)).toBe('6 h ago');
    expect(storyAge(new Date('2026-11-25T12:00:00Z'), NOW)).toBe('Yesterday');
  });
});
