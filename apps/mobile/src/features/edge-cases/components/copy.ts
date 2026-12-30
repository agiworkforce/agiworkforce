export const EDGE_COPY = {
  fileTooLarge: {
    title: 'File too large',
    body: 'This file is too large for this device. Use one under 50MB.',
    cta: 'Got it',
  },

  fileUnreadable: {
    title: "Can't read this file",
    body: "Can't read this file. Try PDF, TXT, MD, CSV or DOCX.",
    cta: 'Got it',
  },

  imageTooLarge: {
    title: 'Image too large',
    body: 'This image is too large. Use one under 10MB.',
    cta: 'Got it',
  },

  offline: {
    banner: "You're offline. Local chats still work on this device.",
  },

  batteryLow: {
    title: 'Battery low',
    body: 'Battery low. Inference may slow things down. Continue anyway?',
    confirm: 'Yes, continue',
    cancel: 'Cancel',
  },

  storageFull: {
    title: 'Not enough space',
    body: 'Not enough space. Free some up or pick a smaller model.',
    openSettings: 'Open Storage Settings',
    cancel: 'Cancel',
  },

  thermalThrottle: {
    title: 'Running hot',
    body: 'Your device is hot. Pausing to cool down.',
    cta: 'Got it',
  },

  modelLoadingFirstRun: {
    title: 'Loading model…',
    subtitle: 'First load is slow, subsequent loads will be instant.',
    etaPrefix: 'About',
    etaSuffix: 'remaining',
  },

  contextGettingLong: {
    label: 'This chat is getting long. A new one is faster.',
    cta: 'New chat',
  },

  cloudTease: {
    title: "You're already in line",
    bodyPrefix: "You're #",
    bodyInfix: ' in line for cloud.',
    bodySuffix: " We'll email you. For now, on-device works great.",
    cta: 'Got it',
  },

  modelMissing: {
    title: 'Model not installed',
    body: 'Download this model to chat on your device.',
    retry: 'Choose a model',
    cancel: 'Dismiss',
  },

  diskFull: {
    title: 'Not enough storage',
    body: 'Not enough space for this model. Free some up and try again.',
    retry: 'Try again',
    cancel: 'Dismiss',
  },

  networkError: {
    title: "Can't connect",
    body: "You're offline. Check your connection and try again.",
    retry: 'Try again',
    cancel: 'Dismiss',
  },
} as const;
