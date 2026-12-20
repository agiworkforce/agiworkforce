import { describe, expect, it } from 'vitest';
import { MERMAID_CONFIG } from '../mermaid-render';
import {
  labelWords,
  labelWrapWidth,
  longestLabelWordPx,
  mermaidConfigFor,
  withMeasureIn,
} from '../mermaidLabelWidth';

const BASE = 140;

describe('the widest word a diagram can put in a label', () => {
  it('measures a long hyphenated word as one word, because mermaid breaks only at spaces', () => {
    const source = 'flowchart TD\n  B[Auto-acknowledgment sent to customer]';

    expect(longestLabelWordPx(source)).toBeGreaterThan(BASE);
    expect(labelWrapWidth(source, BASE)).toBeGreaterThanOrEqual(longestLabelWordPx(source));
  });

  it('leaves a diagram of short words at the shared width', () => {
    const source = 'flowchart TD\n  A[Start] --> B{Is it ok?}\n  B -->|Yes| C[Done]';

    expect(labelWrapWidth(source, BASE)).toBe(BASE);
  });

  it('widens a mind map for its longest hyphenated word, so no branch is cut inside it', () => {
    const source =
      'mindmap\n  root((Machine Learning))\n    Semi-supervised Learning\n      Self-training';

    expect(longestLabelWordPx(source)).toBeGreaterThan(104);
    expect(mermaidConfigFor(source).mindmap?.maxNodeWidth).toBeGreaterThan(
      MERMAID_CONFIG.mindmap!.maxNodeWidth!,
    );
  });

  it('does not count a node id, a style line or a comment, none of which is drawn as a label', () => {
    const source = [
      'flowchart TD',
      '  customerSubmitsSupportTicketNode[Start] --> triageQueueEntryPoint(Go)',
      '  classDef escalationBranchHighlight fill:#f96,stroke-width:4px',
      '  class customerSubmitsSupportTicketNode escalationBranchHighlight',
      '  %% a-very-long-comment-that-is-never-drawn-in-any-box',
    ].join('\n');

    expect(labelWrapWidth(source, BASE)).toBe(BASE);
  });

  it('counts an id that is drawn because it has no label of its own', () => {
    expect(longestLabelWordPx('flowchart TD\n  extraordinarilylongword --> B')).toBeGreaterThan(
      BASE,
    );
  });

  it('does not try to keep a run of characters in a script written without spaces whole', () => {
    const words = labelWords('flowchart TD\n  A[顧客がサポートチケットを送信する]');

    expect(words).toEqual(['flowchart', 'TD']);
  });

  it('keeps punctuation inside a word, as mermaid does, and drops the syntax around it', () => {
    expect(labelWords('flowchart TD\n  A[Triage:] -->|re-open?| B("x@y.io (see)")')).toEqual([
      'flowchart',
      'TD',
      'Triage:',
      're-open?',
      'x@y.io',
      'see',
    ]);
  });

  it('sizes a word with the measure it is given in place of the estimate', () => {
    const source = 'flowchart TD\n  A[ACKNOWLEDGEMENT of it]';

    expect(longestLabelWordPx(source, (word) => word.length * 11)).toBe(165);
    expect(labelWrapWidth(source, BASE, (word) => word.length * 11)).toBe(173);
  });

  it('stops at a ceiling, so one address cannot make every box that wide', () => {
    const source = `flowchart TD\n  A[${'x'.repeat(200)}]`;

    expect(labelWrapWidth(source, BASE)).toBe(320);
  });
});

describe('the configuration a diagram is drawn with', () => {
  it('lifts the flowchart and mind map wrapping widths to the longest word, and nothing else', () => {
    const config = mermaidConfigFor('flowchart TD\n  B[Auto-acknowledgment sent]');

    expect(config.flowchart?.wrappingWidth).toBeGreaterThan(
      MERMAID_CONFIG.flowchart!.wrappingWidth!,
    );
    expect(config.mindmap?.maxNodeWidth).toBeGreaterThan(MERMAID_CONFIG.mindmap!.maxNodeWidth!);
    expect({ ...config, flowchart: undefined, mindmap: undefined }).toEqual({
      ...MERMAID_CONFIG,
      flowchart: undefined,
      mindmap: undefined,
    });
    expect(config.flowchart?.curve).toBe(MERMAID_CONFIG.flowchart?.curve);
  });

  it('is the shared configuration for a diagram of short words', () => {
    expect(mermaidConfigFor('flowchart TD\n  A[Start] --> B[End]')).toEqual(MERMAID_CONFIG);
  });
});

describe('measuring in the page', () => {
  it('gives no measure where the renderer cannot lay text out, and leaves nothing behind', () => {
    const owner = document.createElement('div');

    withMeasureIn(owner, (measure) => {
      expect(measure).toBeNull();
      expect(owner.querySelector('svg')).not.toBeNull();
    });
    expect(owner.querySelector('svg')).toBeNull();
  });

  it('measures through the text element when it can, and removes it afterwards', () => {
    const prototype = window.SVGElement.prototype as unknown as {
      getComputedTextLength?: () => number;
    };
    prototype.getComputedTextLength = function (this: Element) {
      return (this.textContent ?? '').length * 9;
    };
    try {
      const owner = document.createElement('div');
      const width = withMeasureIn(owner, (measure) => measure?.('Auto-acknowledgment'));

      expect(width).toBe(171);
      expect(owner.querySelector('svg')).toBeNull();
    } finally {
      delete prototype.getComputedTextLength;
    }
  });
});
