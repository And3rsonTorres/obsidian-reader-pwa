/**
 * Client-side helper for the server-secured /api/gemini proxy.
 * Keeps GEMINI_API_KEY strictly on the server while supporting optional user key overrides.
 */

export interface GeminiProxyRequest {
  prompt: string;
  systemInstruction?: string;
  temperature?: number;
  maxOutputTokens?: number;
  responseMimeType?: 'application/json';
  userApiKey?: string;
}

export interface GeminiProxyResponse {
  text: string;
  model: string;
  gateway: 'ai-studio' | 'vertex-express';
  engineUsed: 'gemini';
}

let cachedServerGeminiAvailable: boolean | null = null;

export async function checkServerGeminiAvailable(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (cachedServerGeminiAvailable !== null) return cachedServerGeminiAvailable;
  try {
    const res = await fetch('/api/gemini', { method: 'GET', cache: 'no-store' });
    if (!res.ok) {
      cachedServerGeminiAvailable = false;
      return false;
    }
    const data = await res.json();
    cachedServerGeminiAvailable = Boolean(data?.configured);
    return cachedServerGeminiAvailable;
  } catch {
    return false;
  }
}

export async function callGeminiProxy(
  req: GeminiProxyRequest
): Promise<GeminiProxyResponse | null> {
  if (typeof window === 'undefined') return null;

  const hasUserKey = Boolean(req.userApiKey && req.userApiKey.trim().length > 10);
  const hasServerKey = hasUserKey ? true : await checkServerGeminiAvailable();
  if (!hasServerKey) return null;

  try {
    const res = await fetch('/api/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });

    if (!res.ok) {
      return null;
    }

    const data = await res.json();
    if (typeof data?.text === 'string' && data.text.trim().length > 0) {
      return {
        text: data.text.trim(),
        model: data.model || 'gemini-2.5-flash',
        gateway: data.gateway || 'ai-studio',
        engineUsed: 'gemini',
      };
    }
    return null;
  } catch {
    return null;
  }
}
