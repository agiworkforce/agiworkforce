import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { ImageGenerationCard, ShareModal, imageDownloadFilename } from './ImageGenerationCard';
import { IMAGE_MODELS, resolveImageGenerationRequestOptions } from '../lib/imageGenerationOptions';

beforeEach(() => {
  useSettingsStore.setState({ showModelName: true });
});

const { admissionFor, toastError } = vi.hoisted(() => ({
  admissionFor: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: toastError } }));

vi.mock('@features/chat/hooks/use-media-model-availability', () => ({
  useMediaModelAvailability: () => ({
    status: 'ready',
    error: null,
    admissionFor,
    retry: vi.fn(),
  }),
}));

const OPENAI_IMAGE_MODEL_ID = (() => {
  const model = IMAGE_MODELS.find((candidate) => candidate.provider === 'openai');
  if (!model) throw new Error('Canonical model catalog must expose an OpenAI image model');
  return model.id;
})();

describe('imageDownloadFilename', () => {
  it.each([
    ['image/jpeg', 'generated.jpg'],
    ['image/png', 'generated.png'],
    ['image/webp', 'generated.webp'],
    ['application/octet-stream', 'generated.img'],
  ])('derives the extension from %s bytes', (mimeType, expected) => {
    expect(imageDownloadFilename('generated', mimeType)).toBe(expected);
  });
});

describe('ImageGenerationCard progress', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reports one truthful provider-wait state with elapsed time instead of fake stages', () => {
    vi.useFakeTimers();
    const { container } = render(<ImageGenerationCard isGenerating prompt="Draw a star" />);
    const elapsedStatus = () => container.querySelector('.tabular-nums')?.textContent ?? '';

    expect(screen.getByText('Generating image')).toBeInTheDocument();
    expect(elapsedStatus()).toMatch(/waiting for the image provider, 0:00 elapsed/i);
    expect(screen.queryByText(/painting details|almost there|sketching it out/i)).toBeNull();

    act(() => {
      vi.advanceTimersByTime(12_000);
    });

    expect(elapsedStatus()).toMatch(/waiting for the image provider, 0:12 elapsed/i);
  });

  it('isolates the ticking elapsed clock from the polite live region so it does not re-announce every second', () => {
    vi.useFakeTimers();
    const { container } = render(<ImageGenerationCard isGenerating prompt="Draw a star" />);
    const tickingNode = container.querySelector('[aria-live="off"]');

    expect(tickingNode).toHaveTextContent('0:00');

    act(() => {
      vi.advanceTimersByTime(12_000);
    });

    expect(tickingNode).toHaveTextContent('0:12');
  });

  it('stops the loader after failure without replaying a legacy ratio the selected model rejects', () => {
    const onRegenerate = vi.fn().mockResolvedValue('/api/files/generated');
    render(
      <ImageGenerationCard
        isGenerating={false}
        prompt="Draw a star"
        aspectRatio="16:9"
        modelId={OPENAI_IMAGE_MODEL_ID}
        onRegenerate={onRegenerate}
      />,
    );

    expect(screen.queryByLabelText('Generating image')).toBeNull();
    expect(screen.getByLabelText('Image generation stopped')).toBeInTheDocument();
    expect(
      screen.getByText('The saved 16:9 ratio is unavailable for this model. Retry will use Auto.'),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRegenerate).toHaveBeenCalledWith({
      prompt: 'Draw a star',
      aspectRatio: 'auto',
      modelId: OPENAI_IMAGE_MODEL_ID,
    });
  });

  it('adds no stop line of its own when the message already says why there is no image', () => {
    const onRegenerate = vi.fn().mockResolvedValue('/api/files/generated');
    render(
      <ImageGenerationCard
        isGenerating={false}
        prompt="Draw a star"
        reasonShown
        onRegenerate={onRegenerate}
      />,
    );

    expect(screen.queryByText(/stopped before a result/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  it('keeps Retry-After as a countdown on the explicit user retry button', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-10T12:00:00.000Z'));
    const onRegenerate = vi.fn().mockResolvedValue('/api/files/generated');
    render(
      <ImageGenerationCard
        isGenerating={false}
        prompt="Draw a star"
        retryAt="2026-08-10T12:00:03.000Z"
        onRegenerate={onRegenerate}
      />,
    );

    const retryButton = screen.getByRole('button', { name: 'Try again in 3s' });
    expect(retryButton).toBeDisabled();
    fireEvent.click(retryButton);
    expect(onRegenerate).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(3_000);
    });

    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRegenerate).toHaveBeenCalledOnce();
  });

  it('gates revision-panel generation until the persisted Retry-After expires', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-10T12:00:00.000Z'));
    const onRegenerate = vi.fn().mockResolvedValue('/api/files/generated');
    render(
      <ImageGenerationCard
        imageUrl="/api/files/original"
        isGenerating={false}
        prompt="Draw a star"
        retryAt="2026-08-10T12:00:03.000Z"
        onRegenerate={onRegenerate}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /new version/i }));
    expect(screen.getByText('Try again in 3s before generating another version.')).toBeVisible();
    const aspectControl = screen.getByTitle('Generate this image with a different aspect ratio');
    const editInput = screen.getByPlaceholderText('Describe a change to generate a new version...');
    expect(aspectControl).toBeDisabled();
    expect(editInput).toBeDisabled();
    fireEvent.click(aspectControl);
    expect(onRegenerate).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(3_000);
    });

    expect(aspectControl).toBeEnabled();
    expect(editInput).toBeEnabled();
    fireEvent.change(editInput, { target: { value: 'add a moon' } });
    fireEvent.click(screen.getByRole('button', { name: /generate a new version/i }));
    expect(onRegenerate).toHaveBeenCalledOnce();
  });

  it.each([undefined, 'removed-catalog-image-fixture'])(
    'does not invent a provider or ratio for missing/unknown model metadata (%s)',
    (modelId) => {
      expect(resolveImageGenerationRequestOptions('16:9', modelId)).toEqual({});
    },
  );
});

describe('ImageGenerationCard revision panel', () => {
  function openPanel() {
    const onRegenerate = vi.fn().mockResolvedValue('/api/files/next');
    render(
      <ImageGenerationCard
        imageUrl="/api/files/original"
        isGenerating={false}
        prompt="Draw a star"
        aspectRatio="16:9"
        onRegenerate={onRegenerate}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /new version/i }));
    return onRegenerate;
  }

  it('does not call a fresh generation an edit of the source image', () => {
    openPanel();

    expect(screen.queryByLabelText('Edit image')).toBeNull();
    expect(screen.queryByLabelText('Apply edit')).toBeNull();
    expect(
      screen.getByText(/Describe a change to make a new image\. This one stays as it is\./i),
    ).toBeVisible();
    expect(
      screen.getByText(/Describe a change to make a new image\. This one stays as it is\./i),
    ).toBeVisible();
  });

  it('advertises no region-selection control it cannot perform', () => {
    openPanel();

    expect(screen.queryByText(/coming soon/i)).toBeNull();
    expect(screen.queryByText(/select region/i)).toBeNull();
  });

  it('does not offer an exact 3:4 regeneration to the OpenAI adapter', () => {
    render(
      <ImageGenerationCard
        imageUrl="/api/files/original"
        isGenerating={false}
        prompt="Draw a star"
        aspectRatio="1:1"
        modelId={OPENAI_IMAGE_MODEL_ID}
        onRegenerate={vi.fn().mockResolvedValue('/api/files/next')}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /new version/i }));
    fireEvent.click(screen.getByTitle('Generate this image with a different aspect ratio'));

    expect(screen.queryByRole('menuitemradio', { name: /portrait 3:4/i })).toBeNull();
    expect(screen.getByRole('menuitemradio', { name: /portrait 2:3/i })).toBeInTheDocument();
  });

  it('normalizes a persisted legacy ratio before a describe-change regeneration', () => {
    const onRegenerate = vi.fn().mockResolvedValue('/api/files/next');
    render(
      <ImageGenerationCard
        imageUrl="/api/files/original"
        isGenerating={false}
        prompt="Draw a star"
        aspectRatio="16:9"
        modelId={OPENAI_IMAGE_MODEL_ID}
        onRegenerate={onRegenerate}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /new version/i }));
    expect(
      screen.getByTitle('Generate this image with a different aspect ratio'),
    ).toHaveTextContent('Auto');
    fireEvent.change(
      screen.getByPlaceholderText('Describe a change to generate a new version...'),
      { target: { value: 'add a moon' } },
    );
    fireEvent.click(screen.getByRole('button', { name: /generate a new version/i }));

    expect(onRegenerate).toHaveBeenCalledWith({
      prompt: 'Draw a star. Edit: add a moon',
      aspectRatio: 'auto',
      modelId: OPENAI_IMAGE_MODEL_ID,
    });
  });

  it('does not expose provider diagnostics when a new version fails', async () => {
    const onRegenerate = vi
      .fn()
      .mockRejectedValue(new Error('HTTP 500: SELECT secret FROM users trace 0xdeadbeef'));
    render(
      <ImageGenerationCard
        imageUrl="/api/files/original"
        isGenerating={false}
        prompt="Draw a star"
        onRegenerate={onRegenerate}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /new version/i }));
    fireEvent.change(
      screen.getByPlaceholderText('Describe a change to generate a new version...'),
      { target: { value: 'add a moon' } },
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /generate a new version/i }));
    });

    expect(await screen.findByText(/something went wrong on our side/i)).toBeVisible();
    expect(screen.queryByText(/SELECT|deadbeef/i)).toBeNull();
  });
});

describe('ImageGenerationCard model disclosure', () => {
  const OPENAI_IMAGE_MODEL_LABEL = (() => {
    const model = IMAGE_MODELS.find((candidate) => candidate.id === OPENAI_IMAGE_MODEL_ID);
    if (!model) throw new Error('Canonical model catalog must expose an OpenAI image model');
    return model.label;
  })();

  it('names the catalog model while the image is still generating', () => {
    render(
      <ImageGenerationCard isGenerating prompt="Draw a star" modelId={OPENAI_IMAGE_MODEL_ID} />,
    );

    expect(screen.getByText(`Generating with ${OPENAI_IMAGE_MODEL_LABEL}`)).toBeVisible();
  });

  it('leaves the model off the finished image caption by default and keeps it in the menu', () => {
    useSettingsStore.setState({ showModelName: false });
    render(
      <ImageGenerationCard
        imageUrl="/api/files/original"
        isGenerating={false}
        prompt="Draw a star"
        modelId={OPENAI_IMAGE_MODEL_ID}
      />,
    );

    expect(screen.queryByText(/Generated with/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByTestId('image-model-details')).toHaveTextContent(
      `Made with ${OPENAI_IMAGE_MODEL_LABEL}`,
    );
  });

  it('names the catalog model on the finished image card', () => {
    render(
      <ImageGenerationCard
        imageUrl="/api/files/original"
        isGenerating={false}
        prompt="Draw a star"
        modelId={OPENAI_IMAGE_MODEL_ID}
      />,
    );

    expect(screen.getByText(`Generated with ${OPENAI_IMAGE_MODEL_LABEL}`)).toBeVisible();
  });

  it('stays silent rather than guessing when the message stored no catalog model', () => {
    render(
      <ImageGenerationCard
        imageUrl="/api/files/original"
        isGenerating={false}
        prompt="Draw a star"
      />,
    );

    expect(screen.queryByText(/generated with/i)).toBeNull();
  });
});

describe('ImageGenerationCard theme safety', () => {
  it('paints the generating placeholder with a token surface so its labels survive light theme', () => {
    render(<ImageGenerationCard isGenerating prompt="Draw a star" />);

    const placeholder = screen.getByLabelText('Generating image');
    expect(placeholder.className).toContain('bg-muted');
    expect(placeholder.className).not.toMatch(/bg-\[#/);
    expect(placeholder.getAttribute('style') ?? '').not.toMatch(/rgba\(255,\s*255,\s*255/);
  });
});

describe('ShareModal link', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function copyLinkFrom(imageUrl: string): string | undefined {
    let written: string | undefined;
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn(async (value: string) => {
          written = value;
        }),
      },
    });
    render(<ShareModal imageUrl={imageUrl} prompt="a red apple" onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText('Copy link'));
    return written;
  }

  it('copies an absolute url when the asset path is app-relative', () => {
    const written = copyLinkFrom('/api/files/47b7a4a4-bcfe-4ad3-a953-263354219d75');

    // A relative app path is meaningless to anything outside the app; the audit
    // found exactly this value reaching the clipboard and external targets.
    expect(written?.startsWith('/')).toBe(false);
    expect(written).toContain('/api/files/47b7a4a4-bcfe-4ad3-a953-263354219d75');
    expect(written).toMatch(/^https?:\/\//);
  });

  it('leaves an already-absolute url alone', () => {
    const written = copyLinkFrom('https://cdn.example.com/generated/apple.png');
    expect(written).toBe('https://cdn.example.com/generated/apple.png');
  });

  it('states who the link actually works for', () => {
    render(<ShareModal imageUrl="/api/files/abc" prompt="a red apple" onClose={() => {}} />);
    expect(
      screen.getByText(/Only people signed in to this workspace can open this link\./i),
    ).toBeTruthy();
  });

  it('offers no share target that cannot fetch a workspace-scoped asset', () => {
    const { container } = render(
      <ShareModal imageUrl="/api/files/abc" prompt="a red apple" onClose={() => {}} />,
    );
    const external = [...container.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));
    expect(
      external.filter((href) => /twitter|x\.com|linkedin|reddit|facebook/.test(href ?? '')),
    ).toEqual([]);
  });
});

describe('ShareModal download', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    toastError.mockClear();
  });

  it('reports a failed fetch instead of retrying the same URL through a link', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 429, headers: new Headers() }) as Response),
    );
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<ShareModal imageUrl="/api/files/abc" prompt="a red apple" onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText('Download image'));
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(click).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to a direct link only when object URLs are unsupported', async () => {
    const original = URL.createObjectURL;
    Object.defineProperty(URL, 'createObjectURL', { value: undefined, configurable: true });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      render(<ShareModal imageUrl="/api/files/abc" prompt="a red apple" onClose={() => {}} />);
      fireEvent.click(screen.getByLabelText('Download image'));
      await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
      expect(toastError).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(URL, 'createObjectURL', { value: original, configurable: true });
    }
  });
});

describe('ImageGenerationCard revision requests', () => {
  const SOURCE_BYTES = 'source-image-bytes';
  const MASK_BYTES = 'mask-image-bytes';

  function renderEditPanel(supportsEdit: boolean) {
    admissionFor.mockReturnValue(
      supportsEdit
        ? { model_id: OPENAI_IMAGE_MODEL_ID, kind: 'image', state: 'enabled', supports_edit: true }
        : { model_id: OPENAI_IMAGE_MODEL_ID, kind: 'image', state: 'enabled' },
    );
    const onRegenerate = vi.fn().mockResolvedValue('/api/files/next');
    render(
      <ImageGenerationCard
        imageUrl="/api/files/original"
        isGenerating={false}
        prompt="Draw a star"
        aspectRatio="1:1"
        modelId={OPENAI_IMAGE_MODEL_ID}
        onRegenerate={onRegenerate}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /new version/i }));
    return onRegenerate;
  }

  function attachMask() {
    const maskInput = screen.getByLabelText('Mask image');
    fireEvent.change(maskInput, {
      target: { files: [new File([MASK_BYTES], 'mask.png', { type: 'image/png' })] },
    });
  }

  beforeEach(() => {
    admissionFor.mockReset();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      blob: async () => new Blob([SOURCE_BYTES], { type: 'image/png' }),
    } as unknown as Response);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('edits the version on screen, not the latest one', async () => {
    admissionFor.mockReturnValue({
      model_id: OPENAI_IMAGE_MODEL_ID,
      kind: 'image',
      state: 'enabled',
      supports_edit: true,
    });
    const onRegenerate = vi.fn().mockResolvedValue('/api/files/next');
    render(
      <ImageGenerationCard
        imageUrl="/api/files/latest"
        isGenerating={false}
        prompt="Draw a star"
        aspectRatio="1:1"
        modelId={OPENAI_IMAGE_MODEL_ID}
        onRegenerate={onRegenerate}
        previousVersions={[
          { imageUrl: '/api/files/first', prompt: 'Draw a circle', model: OPENAI_IMAGE_MODEL_ID },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Previous version' }));
    fireEvent.click(screen.getByRole('button', { name: /new version/i }));

    fireEvent.change(screen.getByPlaceholderText('Describe a change to this image...'), {
      target: { value: 'add a moon' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Apply this change to the image' }));

    await waitFor(() =>
      expect(onRegenerate).toHaveBeenCalledWith(
        expect.objectContaining({ prompt: 'Draw a circle. Edit: add a moon' }),
      ),
    );
    expect(globalThis.fetch).toHaveBeenCalledWith('/api/files/first', expect.anything());
  });

  it('keeps the typed change and the attached mask when the revision fails', async () => {
    const onRegenerate = renderEditPanel(true);
    onRegenerate.mockRejectedValueOnce(new Error('Provider unavailable'));
    attachMask();
    const input = screen.getByPlaceholderText('Describe a change to this image...');
    fireEvent.change(input, { target: { value: 'add a moon' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply this change to the image' }));

    await waitFor(() => expect(onRegenerate).toHaveBeenCalledTimes(1));
    await screen.findByRole('alert');
    expect(input).toHaveValue('add a moon');
    expect(screen.getByText('mask.png')).toBeVisible();
  });

  it('keeps the previous shape selected when a reframe fails', async () => {
    const onRegenerate = renderEditPanel(true);
    onRegenerate.mockRejectedValueOnce(new Error('Provider unavailable'));
    vi.stubGlobal('createImageBitmap', async () => ({ width: 100, height: 100, close: vi.fn() }));
    const context = { drawImage: vi.fn(), fillRect: vi.fn(), fillStyle: '' };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) =>
      callback(new Blob(['x'], { type: 'image/png' })),
    );
    const trigger = screen.getByRole('button', { name: 'Aspect ratio' });
    const before = trigger.textContent;
    fireEvent.click(trigger);
    const other = screen
      .getAllByRole('menuitemradio')
      .find(
        (item) =>
          item.getAttribute('aria-checked') === 'false' && !/Auto/.test(item.textContent ?? ''),
      );
    fireEvent.click(other!);

    await waitFor(() => expect(onRegenerate).toHaveBeenCalledTimes(1));
    await screen.findByRole('alert');
    expect(trigger.textContent).toBe(before);
  });

  it('sends a prompt edit with the generated image as the source', async () => {
    const onRegenerate = renderEditPanel(true);

    fireEvent.change(screen.getByPlaceholderText('Describe a change to this image...'), {
      target: { value: 'add a moon' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Apply this change to the image' }));

    await waitFor(() =>
      expect(onRegenerate).toHaveBeenCalledWith({
        prompt: 'Draw a star. Edit: add a moon',
        aspectRatio: '1:1',
        modelId: OPENAI_IMAGE_MODEL_ID,
        edit: { operation: 'edit', sourceImage: expect.any(Blob) },
      }),
    );
    expect(globalThis.fetch).toHaveBeenCalledWith('/api/files/original', {
      credentials: 'same-origin',
    });
    const [request] = onRegenerate.mock.calls[0] as [{ edit: { sourceImage: Blob } }];
    await expect(request.edit.sourceImage.text()).resolves.toBe(SOURCE_BYTES);
  });

  it('sends a variation of the source image with no mask', async () => {
    const onRegenerate = renderEditPanel(true);

    fireEvent.click(screen.getByRole('button', { name: 'Variation' }));

    await waitFor(() =>
      expect(onRegenerate).toHaveBeenCalledWith({
        prompt: 'Draw a star',
        aspectRatio: '1:1',
        modelId: OPENAI_IMAGE_MODEL_ID,
        edit: { operation: 'variation', sourceImage: expect.any(Blob) },
      }),
    );
  });

  it('sends an inpaint once a mask image is attached', async () => {
    const onRegenerate = renderEditPanel(true);

    attachMask();
    await screen.findByText('mask.png');
    fireEvent.change(screen.getByPlaceholderText('Describe a change to this image...'), {
      target: { value: 'repaint the sky' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Apply this change to the image' }));

    await waitFor(() =>
      expect(onRegenerate).toHaveBeenCalledWith({
        prompt: 'Draw a star. Edit: repaint the sky',
        aspectRatio: '1:1',
        modelId: OPENAI_IMAGE_MODEL_ID,
        edit: {
          operation: 'inpaint',
          sourceImage: expect.any(Blob),
          maskImage: expect.any(File),
        },
      }),
    );
    const [request] = onRegenerate.mock.calls[0] as [{ edit: { maskImage: Blob } }];
    await expect(request.edit.maskImage.text()).resolves.toBe(MASK_BYTES);
  });

  it('hides the mask control and names the reason when the model cannot edit', async () => {
    const onRegenerate = renderEditPanel(false);

    expect(screen.queryByLabelText('Mask image')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add mask' })).toBeNull();
    expect(screen.getByText('This model cannot edit an existing image')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Variation' })).toBeDisabled();

    fireEvent.change(
      screen.getByPlaceholderText('Describe a change to generate a new version...'),
      { target: { value: 'add a moon' } },
    );
    fireEvent.click(screen.getByRole('button', { name: /generate a new version/i }));

    await waitFor(() =>
      expect(onRegenerate).toHaveBeenCalledWith({
        prompt: 'Draw a star. Edit: add a moon',
        aspectRatio: '1:1',
        modelId: OPENAI_IMAGE_MODEL_ID,
      }),
    );
  });
});

describe('ImageGenerationCard on a model that cannot edit', () => {
  const SOURCE_BYTES = 'source-image-bytes';

  const drawOnlyModel = IMAGE_MODELS.find((model) => model.id !== OPENAI_IMAGE_MODEL_ID);

  beforeEach(() => {
    admissionFor.mockReset();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      blob: async () => new Blob([SOURCE_BYTES], { type: 'image/png' }),
    } as unknown as Response);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function renderOnDrawOnlyModel() {
    if (!drawOnlyModel) throw new Error('Canonical model catalog must expose a second image model');
    admissionFor.mockImplementation((id: string) => ({
      model_id: id,
      kind: 'image',
      state: 'enabled',
      supports_edit: id === OPENAI_IMAGE_MODEL_ID,
    }));
    const onRegenerate = vi.fn().mockResolvedValue('/api/files/next');
    render(
      <ImageGenerationCard
        imageUrl="/api/files/original"
        isGenerating={false}
        prompt="Draw a star"
        aspectRatio="1:1"
        modelId={drawOnlyModel.id}
        onRegenerate={onRegenerate}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /new version/i }));
    return onRegenerate;
  }

  it('names the model that will do the edit before anything is submitted', () => {
    renderOnDrawOnlyModel();
    const editModel = IMAGE_MODELS.find((model) => model.id === OPENAI_IMAGE_MODEL_ID);

    expect(screen.getByText(new RegExp(`Edits use ${editModel!.label}`))).toBeVisible();
    expect(screen.queryByText('This model cannot edit an existing image')).toBeNull();
    expect(screen.getByRole('button', { name: 'Variation' })).toBeEnabled();
  });

  it('edits the picture on screen with the edit-capable model instead of regenerating from text', async () => {
    const onRegenerate = renderOnDrawOnlyModel();

    fireEvent.change(screen.getByPlaceholderText('Describe a change to this image...'), {
      target: { value: 'make the wall green' },
    });
    fireEvent.click(screen.getByRole('button', { name: /apply this change/i }));

    await waitFor(() => expect(onRegenerate).toHaveBeenCalledTimes(1));
    expect(onRegenerate).toHaveBeenCalledWith(
      expect.objectContaining({
        modelId: OPENAI_IMAGE_MODEL_ID,
        edit: { operation: 'edit', sourceImage: expect.any(Blob) },
      }),
    );
  });
});

describe('ImageGenerationCard load failure', () => {
  it('offers a bounded retry and keeps the download action after the image fails to load', () => {
    const { container } = render(
      <ImageGenerationCard imageUrl="/api/files/abc" prompt="a red apple" />,
    );

    for (let failure = 0; failure < 2; failure += 1) {
      fireEvent.error(container.querySelector('img') as HTMLImageElement);
      expect(screen.getByText('Image failed to load')).toBeVisible();
      expect(screen.getByRole('button', { name: 'More actions' })).toBeVisible();
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
      expect(container.querySelector('img')).not.toBeNull();
    }

    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(screen.getByRole('button', { name: 'More actions' })).toBeVisible();
  });
});

describe('ImageGenerationCard lightbox', () => {
  it('lets a mouse click on the image reach the viewer through the hover overlay', async () => {
    // jsdom does no hit-testing, so assert what decides it: the overlay that
    // covers the image passes pointer events through and only its own buttons take them.
    render(
      <ImageGenerationCard
        imageUrl="/api/files/generated"
        isGenerating={false}
        prompt="A red fox reading a book"
        modelId={OPENAI_IMAGE_MODEL_ID}
        onRegenerate={vi.fn().mockResolvedValue('/api/files/generated')}
      />,
    );
    fireEvent.load(screen.getByAltText('A red fox reading a book'));

    const share = screen.getByRole('button', { name: 'Share image' });
    const edit = screen.getByRole('button', { name: /New version/ });
    const overlay = share.closest('.absolute.inset-0');
    expect(overlay).not.toBeNull();
    expect(overlay).toHaveClass('pointer-events-none');
    expect(share).toHaveClass('pointer-events-auto');
    expect(edit).toHaveClass('pointer-events-auto');
    expect(overlay).not.toContainElement(screen.getByRole('button', { name: 'Open image' }));

    fireEvent.click(screen.getByRole('button', { name: 'Open image' }));
    expect(await screen.findByRole('dialog', { name: 'Image preview' })).toBeInTheDocument();
  });

  it('opens the finished image full size with Edit and Download, as the leaders do', async () => {
    const onRegenerate = vi.fn().mockResolvedValue('/api/files/generated');
    render(
      <ImageGenerationCard
        imageUrl="/api/files/generated"
        isGenerating={false}
        prompt="A red fox reading a book"
        modelId={OPENAI_IMAGE_MODEL_ID}
        onRegenerate={onRegenerate}
      />,
    );
    const image = screen.getByAltText('A red fox reading a book');
    fireEvent.load(image);

    expect(screen.getByRole('button', { name: 'Open image' }).className).toContain(
      'conic-gradient',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open image' }));

    const dialog = await screen.findByRole('dialog', { name: 'Image preview' });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download image' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit image' }));
    expect(screen.queryByRole('dialog', { name: 'Image preview' })).toBeNull();
  });
});
