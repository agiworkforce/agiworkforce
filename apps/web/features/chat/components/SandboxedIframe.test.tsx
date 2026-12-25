import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { render, screen } from '@testing-library/react';
import { ThemeProvider } from 'next-themes';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ARTIFACT_RENDER_FAILURE_MESSAGE, SandboxedIframe } from './SandboxedIframe';

describe('SandboxedIframe', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('preserves the dedicated sandbox origin for a verifiable postMessage handshake', () => {
    vi.stubEnv('NEXT_PUBLIC_SANDBOX_ORIGIN', 'https://sandbox.agiworkforce.com');

    render(
      <SandboxedIframe
        title="Artifact preview"
        payload={{ type: 'render', kind: 'html', html: '<h1>Verified</h1>' }}
        fallbackSrcDoc="<!doctype html><h1>Fallback</h1>"
      />,
    );

    const iframe = screen.getByTitle('Artifact preview');
    expect(iframe).toHaveAttribute('src', 'https://sandbox.agiworkforce.com/');
    expect(iframe).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
    expect(iframe).not.toHaveAttribute('srcdoc');
  });

  it.each(['dark', 'light'] as const)(
    'gives the frame the %s color scheme the app is showing',
    (theme) => {
      vi.stubEnv('NEXT_PUBLIC_SANDBOX_ORIGIN', '');
      vi.stubGlobal('matchMedia', () => ({
        matches: false,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));

      render(
        <ThemeProvider
          defaultTheme={theme}
          enableSystem={false}
          storageKey={`frame-${theme}`}
          attribute="class"
        >
          <SandboxedIframe
            title="Artifact preview"
            payload={{ type: 'render', kind: 'html', html: '<h1>Verified</h1>' }}
            fallbackSrcDoc="<!doctype html><h1>Fallback</h1>"
          />
        </ThemeProvider>,
      );

      expect(screen.getByTitle('Artifact preview').style.colorScheme).toBe(theme);
    },
  );

  it('keeps the same-origin srcDoc fallback on an opaque origin', () => {
    vi.stubEnv('NEXT_PUBLIC_SANDBOX_ORIGIN', '');

    render(
      <SandboxedIframe
        title="Artifact preview"
        payload={{ type: 'render', kind: 'html', html: '<h1>Verified</h1>' }}
        fallbackSrcDoc="<!doctype html><h1>Fallback</h1>"
      />,
    );

    const iframe = screen.getByTitle('Artifact preview');
    expect(iframe).toHaveAttribute('sandbox', 'allow-scripts allow-modals');
    expect(iframe).not.toHaveAttribute('sandbox', expect.stringContaining('allow-same-origin'));
  });

  it('says that scripts are blocked only for a page that has one of its own', () => {
    vi.stubEnv('NEXT_PUBLIC_SANDBOX_ORIGIN', '');
    const frame = (body: string) => (
      <SandboxedIframe
        title="Artifact preview"
        payload={{ type: 'render', kind: 'html', html: body }}
        fallbackSrcDoc={`<!doctype html><html><head></head><body>${body}</body></html>`}
      />
    );

    const { rerender } = render(frame('<h1>Menu</h1>'));
    expect(screen.queryByTestId('artifact-scripts-blocked')).toBeNull();

    rerender(frame('<h1>Menu</h1><script>add()</script>'));
    expect(screen.getByTestId('artifact-scripts-blocked')).toBeInTheDocument();
  });

  it('ignores a render-error posted by any origin other than the sandbox', () => {
    vi.stubEnv('NEXT_PUBLIC_SANDBOX_ORIGIN', 'https://sandbox.agiworkforce.com');
    const onRenderError = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const { container } = render(
      <SandboxedIframe
        title="Artifact preview"
        payload={{ type: 'render', kind: 'html', html: '<h1>Verified</h1>' }}
        fallbackSrcDoc="<!doctype html><h1>Fallback</h1>"
        onRenderError={onRenderError}
      />,
    );
    // The source is what makes a message genuine, alongside the origin: the
    // listener now requires both, so these events carry the frame that a real
    // sandbox message would come from.
    const source = container.querySelector('iframe')?.contentWindow ?? null;

    const forged = new MessageEvent('message', {
      data: { type: 'render-error', error: 'forged' },
      origin: 'https://evil.example',
      source,
    });
    window.dispatchEvent(forged);
    expect(onRenderError).not.toHaveBeenCalled();

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'render-error', error: 'genuine' },
        origin: 'https://sandbox.agiworkforce.com',
        source,
      }),
    );
    expect(onRenderError).toHaveBeenCalledWith(ARTIFACT_RENDER_FAILURE_MESSAGE);
    expect(onRenderError).not.toHaveBeenCalledWith('genuine');
    expect(console.error).toHaveBeenCalledWith('[artifact-preview] render failed', 'genuine');
  });

  it('refuses a sandbox origin that is the app’s own origin', () => {
    vi.stubEnv('NEXT_PUBLIC_SANDBOX_ORIGIN', window.location.origin);

    render(
      <SandboxedIframe
        title="Artifact preview"
        payload={{ type: 'render', kind: 'html', html: '<h1>Verified</h1>' }}
        fallbackSrcDoc="<!doctype html><h1>Fallback</h1>"
      />,
    );

    const iframe = screen.getByTitle('Artifact preview');
    expect(iframe).not.toHaveAttribute('src');
    expect(iframe).toHaveAttribute('sandbox', 'allow-scripts allow-modals');
  });
});

describe('SandboxedIframe element picker bridge', () => {
  const SANDBOX = 'https://sandbox.agiworkforce.com';
  const SELECTION = {
    selector: 'main > p',
    text: 'Hello',
    html: '<p>Hello</p>',
    rect: { x: 1, y: 2, width: 3, height: 4 },
  };

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  function mountPicker(active: boolean) {
    vi.stubEnv('NEXT_PUBLIC_SANDBOX_ORIGIN', SANDBOX);
    const picker = {
      active,
      onSelect: vi.fn(),
      onCancel: vi.fn(),
      onUnavailable: vi.fn(),
    };
    const view = render(
      <SandboxedIframe
        title="Artifact preview"
        payload={{ type: 'render', kind: 'html', html: '<p>Hello</p>' }}
        fallbackSrcDoc="<!doctype html><p>Fallback</p>"
        picker={picker}
      />,
    );
    const source = view.container.querySelector('iframe')?.contentWindow ?? null;
    const post = (data: unknown, origin = SANDBOX) =>
      window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
    return { picker, post, view };
  }

  it('forwards a selection the sandbox reports while selection mode is on', () => {
    const { picker, post } = mountPicker(true);

    post({ type: 'picker-selection', selection: SELECTION });

    expect(picker.onSelect).toHaveBeenCalledWith(SELECTION);
  });

  it('ignores a selection posted by any other origin', () => {
    const { picker, post } = mountPicker(true);

    post({ type: 'picker-selection', selection: SELECTION }, 'https://evil.example');

    expect(picker.onSelect).not.toHaveBeenCalled();
  });

  it('ignores a selection from a window that is not the sandbox frame', () => {
    const { picker } = mountPicker(true);

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'picker-selection', selection: SELECTION },
        origin: SANDBOX,
        source: window,
      }),
    );

    expect(picker.onSelect).not.toHaveBeenCalled();
  });

  it('ignores selections and cancels while selection mode is off', () => {
    const { picker, post } = mountPicker(false);

    post({ type: 'picker-selection', selection: SELECTION });
    post({ type: 'picker-cancel' });

    expect(picker.onSelect).not.toHaveBeenCalled();
    expect(picker.onCancel).not.toHaveBeenCalled();
  });

  it('drops a selection whose shape is not what the sandbox sends', () => {
    const { picker, post } = mountPicker(true);

    post({ type: 'picker-selection', selection: { ...SELECTION, rect: 'big' } });
    post({ type: 'picker-selection', selection: { ...SELECTION, selector: 'a'.repeat(900) } });
    post({ type: 'picker-selection' });

    expect(picker.onSelect).not.toHaveBeenCalled();
  });

  it('passes a cancel from the sandbox on', () => {
    const { picker, post } = mountPicker(true);

    post({ type: 'picker-cancel' });

    expect(picker.onCancel).toHaveBeenCalledOnce();
  });

  it('says selection is unavailable when the sandbox is not in use', () => {
    vi.stubEnv('NEXT_PUBLIC_SANDBOX_ORIGIN', '');
    const onUnavailable = vi.fn();

    render(
      <SandboxedIframe
        title="Artifact preview"
        payload={{ type: 'render', kind: 'html', html: '<p>Hello</p>' }}
        fallbackSrcDoc="<!doctype html><p>Fallback</p>"
        picker={{ active: true, onSelect: vi.fn(), onCancel: vi.fn(), onUnavailable }}
      />,
    );

    expect(onUnavailable).toHaveBeenCalled();
  });

  it('keeps the frame sandbox attributes unchanged while selection mode is on', () => {
    const { view } = mountPicker(true);

    expect(view.container.querySelector('iframe')).toHaveAttribute(
      'sandbox',
      'allow-scripts allow-same-origin allow-forms',
    );
  });
});

describe('SandboxedIframe forms', () => {
  const RENDERER_ROOT = join(__dirname, '..', '..', '..', '..', '..', 'infrastructure', 'sandbox');

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  function rendererFrameSandbox(): string[] {
    vi.stubEnv('NEXT_PUBLIC_SANDBOX_ORIGIN', 'https://sandbox.agiworkforce.com');
    render(
      <SandboxedIframe
        title="Artifact preview"
        payload={{ type: 'render', kind: 'html', html: '<form></form>' }}
        fallbackSrcDoc="<!doctype html><form></form>"
      />,
    );
    return (screen.getByTitle('Artifact preview').getAttribute('sandbox') ?? '').split(/\s+/u);
  }

  function directives(policy: string): Map<string, string> {
    return new Map(
      policy
        .split(';')
        .map((directive) => directive.trim().split(/\s+/u))
        .filter((tokens) => tokens[0])
        .map(([name, ...sources]) => [name!.toLowerCase(), sources.join(' ')]),
    );
  }

  function headerPolicy(): Map<string, string> {
    const configuration = JSON.parse(readFileSync(join(RENDERER_ROOT, 'vercel.json'), 'utf8')) as {
      headers: { source: string; headers: { key: string; value: string }[] }[];
    };
    const policies = configuration.headers
      .flatMap((rule) => rule.headers)
      .filter((header) => header.key.toLowerCase() === 'content-security-policy');
    expect(policies).toHaveLength(1);
    return directives(policies[0]!.value);
  }

  function rendererMetaPolicy(): Map<string, string> {
    const html = readFileSync(join(RENDERER_ROOT, 'index.html'), 'utf8');
    const meta = new DOMParser()
      .parseFromString(html, 'text/html')
      .querySelector('meta[http-equiv="Content-Security-Policy"]');
    return directives(meta?.getAttribute('content') ?? '');
  }

  it('lets the renderer frame run form submission only under a response header that forbids every form target', () => {
    const sandbox = rendererFrameSandbox();

    expect(sandbox).toContain('allow-forms');
    expect(sandbox).not.toContain('allow-popups');
    expect(sandbox).not.toContain('allow-top-navigation');
    expect(sandbox).not.toContain('allow-top-navigation-by-user-activation');
    expect(headerPolicy().get('form-action')).toBe("'none'");
    expect(rendererMetaPolicy().get('form-action')).toBe("'none'");
  });

  it('keeps form submission off the srcDoc fallback, which inherits the app policy instead', () => {
    vi.stubEnv('NEXT_PUBLIC_SANDBOX_ORIGIN', '');
    render(
      <SandboxedIframe
        title="Artifact preview"
        payload={{ type: 'render', kind: 'html', html: '<form></form>' }}
        fallbackSrcDoc="<!doctype html><form></form>"
      />,
    );

    expect(screen.getByTitle('Artifact preview')).toHaveAttribute(
      'sandbox',
      'allow-scripts allow-modals',
    );
  });

  it('delivers a submit to the page handler that cancels it', () => {
    const artifact = new DOMParser().parseFromString(
      '<!doctype html><form id="add"><input name="item" value="Milk"><button>Add</button></form><ul id="list"></ul>',
      'text/html',
    );
    const form = artifact.getElementById('add') as HTMLFormElement;
    const list = artifact.getElementById('list')!;
    const onSubmit = vi.fn((event: Event) => {
      event.preventDefault();
      const item = artifact.createElement('li');
      item.textContent = String(new FormData(form).get('item'));
      list.appendChild(item);
    });
    form.addEventListener('submit', onSubmit);

    form.requestSubmit();

    expect(onSubmit).toHaveBeenCalledOnce();
    expect(onSubmit.mock.calls[0]![0].defaultPrevented).toBe(true);
    expect(list.textContent).toBe('Milk');
  });

  it('gives a form with no handler nowhere to send its data', () => {
    const sandbox = rendererFrameSandbox();
    const policy = headerPolicy();

    expect(policy.get('form-action')).toBe("'none'");
    expect(policy.get('connect-src')).toBe("'none'");
    expect(policy.get('default-src')).toBe("'none'");
    expect(sandbox).not.toContain('allow-popups');
    expect(sandbox).not.toContain('allow-top-navigation');
  });
});
