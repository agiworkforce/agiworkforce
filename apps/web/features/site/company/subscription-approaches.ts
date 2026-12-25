/** Four ways to pay for AI models, as the subscription guide compares them. */
export const SUBSCRIPTION_APPROACHES = [
  {
    approach: 'Separate official apps',
    pays: 'Each provider’s own plan and application.',
    fits: 'A specific native feature or connected ecosystem is central to your work.',
  },
  {
    approach: 'Multi-model workspace',
    pays: 'One application’s allowance across eligible provider models.',
    fits: 'You want several model families without managing API keys.',
  },
  {
    approach: 'Interface on your own API key',
    pays: 'The interface, plus provider-billed usage and any storage fees.',
    fits: 'You want direct provider billing and can manage keys and usage.',
  },
  {
    approach: 'Local model setup',
    pays: 'Hardware, model downloads and any software fees.',
    fits: 'You need on-device inference or offline work and have suitable hardware.',
  },
] as const;
