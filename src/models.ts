// The models on offer. No DOM here.

export const MODELS = [
  { id: 'claude-sonnet-5-6', name: 'Sonnet 5.6', about: 'Quick and capable. A good choice for most questions.', fallback: true },
  { id: 'claude-opus-5-6', name: 'Opus 5.6', about: 'The most thorough, and slower. About twice the price of Sonnet.', fallback: true },
  { id: 'claude-haiku-5-5', name: 'Haiku 5.5', about: 'The fastest, for simple questions. Costs the least, far below Sonnet.', fallback: false },
] as const;

export type ModelId = (typeof MODELS)[number]['id'];

export const DEFAULT_MODEL: ModelId = 'claude-sonnet-5-6';

export const isModelId = (value: unknown): value is ModelId => MODELS.some((model) => model.id === value);
