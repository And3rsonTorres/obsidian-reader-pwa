/**
 * Client-side helper for the BYOK /api/gemini proxy.
 * Pure BYOK mode: cloud AI calls require the user's own Google Gemini API key
 * configured in Settings (no server-side shared API key is ever consumed).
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
