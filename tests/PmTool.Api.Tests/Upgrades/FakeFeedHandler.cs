using System.Net;
using System.Text;
using System.Text.Json.Nodes;

namespace PmTool.Api.Tests.Upgrades;

/// <summary>替 GitHub 的 Releases API 說話的假 handler：記下收到的請求，回測試指定的回應。</summary>
internal sealed class FakeFeedHandler : HttpMessageHandler
{
    private readonly List<HttpRequestMessage> _requests = [];
    private int _callCount;

    public Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> OnSend { get; set; } =
        (_, _) => Task.FromResult(Json("[]"));

    public int CallCount => Volatile.Read(ref _callCount);

    public HttpRequestMessage LastRequest => _requests[^1];

    public static HttpResponseMessage Json(string body, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };

    public static HttpResponseMessage Status(HttpStatusCode status) => new(status);

    /// <summary>一筆 GitHub 的 release；預設是已發行的正式版。</summary>
    public static JsonObject Release(
        string tag, string body = "notes", bool draft = false, bool prerelease = false, string? htmlUrl = "", string? published = "2026-11-30T03:00:00Z")
    {
        var release = new JsonObject
        {
            ["tag_name"] = tag,
            ["name"] = $"Kumi {tag.TrimStart('v')}",
            ["body"] = body,
            ["draft"] = draft,
            ["prerelease"] = prerelease,
            ["published_at"] = published,
            ["html_url"] = htmlUrl == "" ? $"https://github.com/example-org/example/releases/tag/{tag}" : htmlUrl,
        };
        return release;
    }

    public static string Array(params JsonObject[] releases) => new JsonArray([.. releases.Select(item => (JsonNode)item)]).ToJsonString();

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        Interlocked.Increment(ref _callCount);
        lock (_requests)
        {
            _requests.Add(request);
        }

        return OnSend(request, cancellationToken);
    }
}

/// <summary>測試直接建 <c>ReleaseFeed</c> 時用：每次都給同一個假 handler 的用戶端。</summary>
internal sealed class SingleHandlerClientFactory(HttpMessageHandler handler) : IHttpClientFactory
{
    public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
}
