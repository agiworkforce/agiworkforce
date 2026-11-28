export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  source?: string;
  publishedDate?: string;
  retrievedAt?: string;
  provenance?: { retrievedAt?: string };
  favicon?: string;
  /** The number the turn's server ledger showed the model this source under. */
  position?: number;
}

export interface SearchResponse {
  query: string;
  results: SearchResult[];
  answer?: string;
  sources?: string[];
  timestamp: Date;
}

export interface MediaGenerationResult {
  id: string;
  type: 'image' | 'video';
  url: string;
  thumbnailUrl?: string;
  prompt: string;
  metadata: {
    size?: string;
    duration?: number;
    resolution?: string;
    style?: string;
    seed?: number;
    steps?: number;
    guidance?: number;
    fps?: number;
    aspectRatio?: string;
    model?: string;
    hasAudio?: boolean;
  };
  cost: number;
  tokensUsed: number;
  createdAt: Date;
  status: 'generating' | 'completed' | 'failed' | 'processing';
  progress?: number;
  images?: Array<{ url: string; mimeType: string }>;
}
