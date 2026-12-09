import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyLocale } from '../i18n/applyLocale';
import { aFile, installFakeUploads, type FakeUpload } from '../test/attachments';
import { releaseAssistantAttachment } from './assistantAttachments';
import { streamAssistantReply } from './assistant';
import { requestHeaders } from './http';
import { uploadAttachment } from './attachments';

// 不經 apiRequest 的請求（助理的串流、附件的上傳與釋放）也要帶目前的語系：伺服器的訊息靠它決定語言。
beforeEach(async () => {
  await applyLocale('ja');
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await applyLocale('zh-Hant');
});

describe('不經 apiRequest 的請求帶 Accept-Language', () => {
  it('requestHeaders：帶指定的 Accept、CSRF 與目前的語系，擬語系送繁中', async () => {
    // Arrange & Act
    const headers = requestHeaders('text/event-stream');
    await applyLocale('pseudo');
    const pseudo = requestHeaders('application/json');

    // Assert
    expect(headers).toMatchObject({ Accept: 'text/event-stream', 'Accept-Language': 'ja', 'X-Kumi-Csrf': '1' });
    expect(pseudo['Accept-Language']).toBe('zh-Hant');
  });

  it('助理的串流', async () => {
    // Arrange
    const fetchMock = vi.fn(() => Promise.resolve(new Response('', { status: 500 })));
    vi.stubGlobal('fetch', fetchMock);
    const input = { text: 'x', selection: { connectionId: 'c', model: 'm', effort: null }, itemKey: null, attachmentIds: [] };

    // Act
    await streamAssistantReply('SMK', 'c1', input, new AbortController().signal, () => undefined).catch(() => undefined);

    // Assert
    const init = (fetchMock.mock.calls as unknown as [string, RequestInit][])[0]?.[1];
    expect(init?.headers).toMatchObject({ Accept: 'text/event-stream', 'Accept-Language': 'ja' });
  });

  it('助理附件的釋放', () => {
    // Arrange
    const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal('fetch', fetchMock);

    // Act
    releaseAssistantAttachment('SMK', 'a1');

    // Assert
    const init = (fetchMock.mock.calls as unknown as [string, RequestInit][])[0]?.[1];
    expect(init?.headers).toMatchObject({ 'Accept-Language': 'ja' });
  });

  it('附件的上傳（XMLHttpRequest）', () => {
    // Arrange
    const uploads: readonly FakeUpload[] = installFakeUploads();

    // Act
    void uploadAttachment('SMK-7', aFile('a.pdf'));

    // Assert
    expect(uploads.at(-1)?.headers.get('Accept-Language')).toBe('ja');
  });
});
