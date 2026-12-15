import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateOpenAIResponse } from './openai-generation';

vi.mock('./openai-config', () => ({
  getOpenAIApiKey: vi.fn(() => 'test-key'),
  getOpenAIModel: vi.fn(() => 'test-model'),
}));

import { getOpenAIApiKey } from './openai-config';

const completed = {
  status: 'completed',
  output: [{ type: 'message', content: [{ type: 'output_text', text: 'Hello' }, { type: 'output_text', text: ' world' }] }],
  usage: { input_tokens: 4, output_tokens: 2, total_tokens: 6 },
};

describe('generateOpenAIResponse', () => {
  const fetchMock = vi.fn<(url: string, request: RequestInit) => Promise<Response>>();
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    vi.mocked(getOpenAIApiKey).mockReturnValue('test-key');
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('sends the request and combines output text with usage', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(completed)));
    const result = await generateOpenAIResponse({ prompt: 'Hi', instructions: 'Be brief', max_output_tokens: 50, format: { type: 'json_object' } });
    expect(result).toEqual({ text: 'Hello world', usage: completed.usage });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, request] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/responses');
    expect(request.method).toBe('POST');
    expect(request.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer test-key' });
    expect(JSON.parse(String(request.body))).toEqual({ model: 'test-model', input: 'Hi', instructions: 'Be brief', max_output_tokens: 50, store: false, text: { format: { type: 'json_object' } } });
    expect(request.signal).toBeInstanceOf(AbortSignal);
  });

  it('uses the Responses API image input without changing text-only calls', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(completed)));
    await generateOpenAIResponse({ prompt: 'Read ticket', imageDataUrl: 'data:image/png;base64,AAAA', max_output_tokens: 100 });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toMatchObject({ store: false, input: [{ role: 'user', content: [{ type: 'input_text', text: 'Read ticket' }, { type: 'input_image', image_url: 'data:image/png;base64,AAAA', detail: 'high' }] }] });
  });

  it('omits optional fields and allows missing usage', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ ...completed, usage: null })));
    expect(await generateOpenAIResponse({ prompt: 'Hi', max_output_tokens: 5 })).toEqual({ text: 'Hello world', usage: null });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toEqual({ model: 'test-model', input: 'Hi', max_output_tokens: 5, store: false });
  });

  it('fails without a key without sending a request', async () => {
    vi.mocked(getOpenAIApiKey).mockReturnValue(null);
    await expect(generateOpenAIResponse({ prompt: 'Hi', max_output_tokens: 5 })).rejects.toThrow('OpenAI API key is not configured');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sanitizes HTTP, network, and malformed JSON errors without retrying', async () => {
    for (const response of [new Response('secret body test-key', { status: 429 }), new Response('not json')]) {
      fetchMock.mockResolvedValueOnce(response);
      await expect(generateOpenAIResponse({ prompt: 'Hi', max_output_tokens: 5 })).rejects.toThrow(/^OpenAI /);
    }
    fetchMock.mockRejectedValueOnce(new Error('secret body test-key'));
    await expect(generateOpenAIResponse({ prompt: 'Hi', max_output_tokens: 5 })).rejects.toThrow('OpenAI request failed');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it.each([
    { ...completed, status: 'incomplete' },
    { ...completed, status: 'failed' },
    { ...completed, output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'private' }, { type: 'output_text', text: 'partial' }] }] },
    { ...completed, output: [] },
    { ...completed, output: [{ type: 'message', content: [{ type: 'output_text', text: '  ' }] }] },
  ])('rejects incomplete, refused, or empty responses', async (payload) => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(payload)));
    await expect(generateOpenAIResponse({ prompt: 'Hi', max_output_tokens: 5 })).rejects.toThrow(/^OpenAI /);
  });

  it('propagates cancellation without exposing the abort reason', async () => {
    const controller = new AbortController();
    fetchMock.mockImplementation((_url: string, request: RequestInit) => new Promise((_resolve, reject) => {
      request.signal?.addEventListener('abort', () => reject(new Error('private abort reason')));
    }));
    const pending = generateOpenAIResponse({ prompt: 'Hi', max_output_tokens: 5, signal: controller.signal });
    controller.abort('private abort reason');
    await expect(pending).rejects.toThrow('OpenAI request cancelled');
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('does not send an already cancelled request', async () => {
    const controller = new AbortController();
    controller.abort('private');
    await expect(generateOpenAIResponse({ prompt: 'Hi', max_output_tokens: 5, signal: controller.signal })).rejects.toThrow('OpenAI request cancelled');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('forwards JSON schema format', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(completed)));
    const format = { type: 'json_schema' as const, name: 'result', schema: { type: 'object' }, strict: true };
    await generateOpenAIResponse({ prompt: 'Hi', max_output_tokens: 5, format });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toMatchObject({ text: { format } });
  });

  it('supports a bounded longer timeout for planning', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | null | undefined;
    fetchMock.mockImplementation((_url, request) => new Promise((_resolve, reject) => {
      signal = request.signal;
      signal?.addEventListener('abort', () => reject(new Error('private')));
    }));
    const pending = generateOpenAIResponse({ prompt: 'Hi', max_output_tokens: 5, timeoutMs: 180_000 });
    const assertion = expect(pending).rejects.toThrow('OpenAI request timed out');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(120_000);
    await assertion;
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it.each([0, -1, Infinity, 180001])('rejects an invalid timeout %s without sending a request', async (timeoutMs) => {
    await expect(generateOpenAIResponse({ prompt: 'Hi', max_output_tokens: 5, timeoutMs })).rejects.toThrow('OpenAI request timeout is invalid');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('times out without retrying', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation((_url: string, request: RequestInit) => new Promise((_resolve, reject) => {
      request.signal?.addEventListener('abort', () => reject(new Error('private')));
    }));
    const pending = generateOpenAIResponse({ prompt: 'Hi', max_output_tokens: 5 });
    const assertion = expect(pending).rejects.toThrow('OpenAI request timed out');
    await vi.advanceTimersByTimeAsync(60_000);
    await assertion;
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
