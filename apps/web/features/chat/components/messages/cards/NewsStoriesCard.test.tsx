import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NewsStoriesCard } from './NewsStoriesCard';
import type { NewsStory } from '../../../utils/news-stories';

afterEach(cleanup);

const safeStory: NewsStory = {
  url: 'https://news.example.com/2026/12/19/a-long-article-path?id=4&utm_source=feed',
  title: 'A safe story about something that happened today',
  outlet: 'news.example.com',
};

const scriptedStory: NewsStory = {
  url: 'javascript://evil.example.com/%0Aalert(document.cookie)//a-long-article-path',
  title: 'A scripted story whose address only looks like an article',
  outlet: 'evil.example.com',
};

describe('NewsStoriesCard', () => {
  it('links only web addresses, cleaned of tracking parameters', () => {
    render(<NewsStoriesCard stories={[scriptedStory, safeStory]} />);
    const links = screen.getAllByTestId('news-story');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://news.example.com/2026/12/19/a-long-article-path?id=4',
    ]);
    expect(screen.queryByText(scriptedStory.title)).toBeNull();
  });

  it('renders nothing when no story has a web address', () => {
    const { container } = render(<NewsStoriesCard stories={[scriptedStory]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
