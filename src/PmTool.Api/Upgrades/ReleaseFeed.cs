using System.Net;
using System.Text.Json;

namespace PmTool.Api.Upgrades;

/// <summary>GitHub 上一個正式版的發行資訊（對外的形狀，見第 5.1 節的 <c>ReleaseInfo</c>）。</summary>
public sealed record ReleaseInfo(string Version, string Name, string Notes, DateTimeOffset PublishedAt, string Url)
{
    // 建構時算一次：清單排序、篩選與比對都會用它，不該每次都重跑正規式。
    internal SemanticVersion Parsed { get; } = SemanticVersion.TryParse(Version, out var parsed) ? parsed : new SemanticVersion(0, 0, 0);
}

/// <summary>一次向 GitHub 要清單的結果：成功有 <see cref="Releases"/>，失敗有 <see cref="Error"/>（<see cref="UpgradeRules"/> 的代碼）。</summary>
public sealed record FeedResult(IReadOnlyList<ReleaseInfo>? Releases, string? Error)
{
    public static FeedResult Success(IReadOnlyList<ReleaseInfo> releases) => new(releases, null);

    public static FeedResult Failure(string error) => new(null, error);
}

/// <summary>
/// 向 GitHub 的 Releases API 要發行版清單。送出去的只有公開的資料：路徑（組織設定的 repo）與 <c>User-Agent: Kumi/&lt;版本&gt;</c>，
/// 不帶任何使用者或組織的資料。回應是外面來的，一律當不可信：大小、格式、版本號都檢查，不合的略過，整個不是清單才算失敗。
/// </summary>
public sealed class ReleaseFeed(IHttpClientFactory clients, UpdatesOptions options, ServerBuildInfo build)
{
    /// <summary>具名的 <see cref="HttpClient"/>：測試換成假的 handler。</summary>
    public const string ClientName = "kumi-release-feed";

    private const int ReadChunkBytes = 16 * 1024;

    public async Task<FeedResult> FetchAsync(CancellationToken cancellationToken)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(UpgradeRules.FeedTimeout);
        try
        {
            using var request = BuildRequest();
            using var response = await clients.CreateClient(ClientName)
                .SendAsync(request, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
            if (response.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.TooManyRequests)
            {
                return FeedResult.Failure(UpgradeRules.CheckErrorRateLimited);
            }

            if (!response.IsSuccessStatusCode)
            {
                return FeedResult.Failure(UpgradeRules.CheckErrorUnreachable);
            }

            var body = await ReadLimitedAsync(response, timeout.Token);
            return body is null ? FeedResult.Failure(UpgradeRules.CheckErrorInvalidResponse) : ReleaseFeedParser.Parse(body, options);
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException or OperationCanceledException or IOException)
        {
            // 呼叫端自己取消（程序要結束）不是「連不到」，讓它照常往上傳。
            cancellationToken.ThrowIfCancellationRequested();
            return FeedResult.Failure(UpgradeRules.CheckErrorUnreachable);
        }
        catch (JsonException)
        {
            return FeedResult.Failure(UpgradeRules.CheckErrorInvalidResponse);
        }
    }

    private HttpRequestMessage BuildRequest()
    {
        var root = options.ApiBaseUrl.AbsoluteUri.TrimEnd('/');
        var request = new HttpRequestMessage(HttpMethod.Get, $"{root}/repos/{options.Repository}/releases?per_page={UpgradeRules.FeedPageSize}");
        request.Headers.TryAddWithoutValidation("Accept", "application/vnd.github+json");
        request.Headers.TryAddWithoutValidation("X-GitHub-Api-Version", "2022-11-28");
        request.Headers.TryAddWithoutValidation("User-Agent", $"Kumi/{build.Version}");
        return request;
    }

    // 超過上限就當作回應不對：沒讀完就放棄，不把整個回應放進記憶體。
    private static async Task<byte[]?> ReadLimitedAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        if (response.Content.Headers.ContentLength > UpgradeRules.MaxFeedBytes)
        {
            return null;
        }

        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var buffer = new MemoryStream();
        var chunk = new byte[ReadChunkBytes];
        int read;
        while ((read = await stream.ReadAsync(chunk, cancellationToken)) > 0)
        {
            if (buffer.Length + read > UpgradeRules.MaxFeedBytes)
            {
                return null;
            }

            buffer.Write(chunk, 0, read);
        }

        return buffer.ToArray();
    }
}
