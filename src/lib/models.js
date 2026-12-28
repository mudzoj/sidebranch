// Prices are USD per million tokens, from
// https://platform.claude.com/docs/en/about-claude/pricing (checked 2026-12-28).
export const MODELS = [
  { id: "claude-opus-5-6", label: "Opus 5.6", note: "Best answers. $4 in / $20 out per million tokens." },
  { id: "claude-sonnet-5-6", label: "Sonnet 5.6", note: "Half the price of Opus. $2 in / $10 out." },
  { id: "claude-haiku-5-5", label: "Haiku 5.5", note: "Cheapest. $0.10 in / $0.50 out for chats up to 100,000 tokens." },
];
export const DEFAULT_MODEL = "claude-opus-5-6";
// Haiku has no server-side fallback for declined requests.
export const supportsFallback = (id) => !id.includes("haiku");
