import { describe, expect, it } from 'vitest';
import { hasNewsIntent, selectNewsStories, storyAge } from './news-stories';

const NOW = new Date('2026-11-26T18:00:00Z');

describe('news stories', () => {
  it('recognizes news questions', () => {
    expect(hasNewsIntent('What are the top tech news stories today?')).toBe(true);
    expect(hasNewsIntent('Any headlines about the Fed?')).toBe(true);
    expect(hasNewsIntent('Write a function that parses dates')).toBe(false);
  });

  it('keeps recent dated stories, newest first, one per outlet first', () => {
    const stories = selectNewsStories(
      [
        { url: 'https://www.reuters.com/a', title: 'A', publishedDate: '2026-11-26T10:00:00Z' },
        { url: 'https://www.reuters.com/b', title: 'B', publishedDate: '2026-11-26T16:00:00Z' },
        { url: 'https://apnews.com/c', title: 'C', publishedDate: '2026-11-25' },
        { url: 'https://old.example/d', title: 'D', publishedDate: '2026-10-01' },
        { url: 'https://nodate.example/e', title: 'E' },
      ],
      NOW,
    );
    expect(stories.map((s) => s.title)).toEqual(['B', 'C', 'E', 'A']);
    expect(stories[2]?.publishedAt).toBeUndefined();
    expect(stories[0]?.outlet).toBe('reuters.com');
  });

  it('shows nothing with fewer than two stories', () => {
    expect(
      selectNewsStories(
        [{ url: 'https://a.example', title: 'A', publishedDate: '2026-11-26' }],
        NOW,
      ),
    ).toEqual([]);
  });

  it('uses undated results in search order when the provider gives no dates', () => {
    const stories = selectNewsStories(
      [
        { url: 'https://www.reuters.com/x', title: 'SAP considers job cuts' },
        { url: 'https://www.cnbc.com/y', title: 'Stocks climb' },
        { url: 'https://www.reuters.com/z', title: 'Dutch minister on chip curbs' },
      ],
      NOW,
    );
    expect(stories.map((s) => s.outlet)).toEqual(['reuters.com', 'cnbc.com', 'reuters.com']);
  });

  it('describes the age', () => {
    expect(storyAge(new Date('2026-11-26T17:30:00Z'), NOW)).toBe('30 min ago');
    expect(storyAge(new Date('2026-11-26T12:00:00Z'), NOW)).toBe('6 h ago');
    expect(storyAge(new Date('2026-11-25T12:00:00Z'), NOW)).toBe('Yesterday');
  });
});
