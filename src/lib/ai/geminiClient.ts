/**
 * Client-side helper for the BYOK /api/gemini proxy.
 * Pure BYOK mode: cloud AI calls require the user's own Google Gemini API key
 * configured in Settings (no server-side shared API key is ever consumed).
 */

export interface GeminiProxyRequest {
  prompt: string;
  systemInstruction?: string;
  /** @deprecated Ignored on Gemini 4 Hydrogen / 3.5 Flash-Lite; use thinkingLevel instead */
  temperature?: number;
  maxOutputTokens?: number;
  responseMimeType?: 'application/json';
  thinkingLevel?: 'low' | 'medium' | 'high';
  userApiKey?: string;
}

export interface GeminiProxyResponse {
  text: string;
  model: string;
  gateway: 'ai-studio' | 'vertex-express';
  engineUsed: 'gemini';
}

export async function checkServerGeminiAvailable(): Promise<boolean> {
  // Pure BYOK mode: server never exposes a shared Gemini key
  return false;
}

export async function callGeminiProxy(
  req: GeminiProxyRequest
): Promise<GeminiProxyResponse | null> {
  if (typeof window === 'undefined') return null;

  const trimmedKey = req.userApiKey?.trim() || '';
  if (trimmedKey.length < 20) return null;

  try {
    const res = await fetch('/api/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...req,
        userApiKey: trimmedKey,
      }),
    });

    if (!res.ok) {
      return null;
    }

    const data = await res.json();
    if (typeof data?.text === 'string' && data.text.trim().length > 0) {
      return {
        text: data.text.trim(),
        model: data.model || 'gemini-4-hydrogen',
        gateway: data.gateway || 'ai-studio',
        engineUsed: 'gemini',
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Streams token deltas from /api/gemini (SSE) when the caller wants live progressive output.
 */
export async function streamGeminiProxy(
  req: GeminiProxyRequest,
  onDelta: (chunkText: string, accumulated: string) => void,
  signal?: AbortSignal
): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const trimmedKey = req.userApiKey?.trim() || '';
  if (trimmedKey.length < 20) return null;

  try {
    const res = await fetch('/api/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...req,
        stream: true,
        userApiKey: trimmedKey,
      }),
      signal,
    });
    if (!res.ok || !res.body) return null;

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let accumulated = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const payload = line.slice(6).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload) as { delta?: string };
          if (typeof parsed.delta === 'string' && parsed.delta) {
            accumulated += parsed.delta;
            onDelta(parsed.delta, accumulated);
          }
        } catch {
          // ignore malformed SSE chunk
        }
      }
    }
    return accumulated.trim() || null;
  } catch {
    return null;
  }
}
