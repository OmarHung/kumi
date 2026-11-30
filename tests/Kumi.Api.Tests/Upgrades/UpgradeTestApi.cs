using System.Net.Http.Headers;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Kumi.Api.Tests.Support;
using Kumi.Api.Upgrades;

namespace Kumi.Api.Tests.Upgrades;

/// <summary>版本與升級的端點測試共用：建主機（設好更新程式的憑證、假的 GitHub）與送心跳。</summary>
internal static class UpgradeTestApi
{
    public static readonly string UpdaterToken = "kup_" + new string('a', 43);

    public const string HeartbeatRoute = "/v1/updater/heartbeat";

    public const string VersionRoute = "/v1/system/version";

    public const string UpgradeRoute = "/v1/system/upgrade";

    /// <summary>測試主機回報的目前版本。</summary>
    public static readonly ServerBuildInfo CurrentBuild = new(new SemanticVersion(0, 1, 0), null, null, ServerBuildInfo.LocalBuild, false);

    public static ApiFactory CreateFactory(
        bool withToken = true, FakeFeedHandler? feed = null, CapturingLoggerProvider? logs = null, Action<IServiceCollection>? configure = null,
        string? deployedAt = null)
    {
        var settings = new Dictionary<string, string?>();
        if (withToken)
        {
            settings[UpdatesOptions.UpdaterTokenSetting] = UpdaterToken;
        }

        if (deployedAt is not null)
        {
            settings[UpdatesOptions.DeployedAtSetting] = deployedAt;
        }

        if (feed is not null)
        {
            settings[UpdatesOptions.CheckEnabledSetting] = "true";
            settings[UpdatesOptions.RepositorySetting] = "example-org/example";
            settings[UpdatesOptions.ApiBaseUrlSetting] = "https://api.example.test";
        }

        return new ApiFactory(
            FakeBlueprintValidator.Passing(),
            new ApiFactoryOptions
            {
                Settings = settings,
                ConfigureServices = services =>
                {
                    // 目前的版本固定成 0.1.0：測試裡的「新版本」（0.2.0、0.3.0…）都以它為準，不跟著專案檔的版號走，
                    // 不然每次發版升版號，這些測試就會把要升的版本當成不是新版。
                    services.RemoveAll<ServerBuildInfo>();
                    services.AddSingleton(CurrentBuild);

                    if (feed is not null)
                    {
                        services.AddHttpClient(ReleaseFeed.ClientName).ConfigurePrimaryHttpMessageHandler(() => feed);

                        // 背景檢查不在測試裡自己跑：要不要問 GitHub 由測試決定。
                        services.RemoveAll<ReleaseCheckSchedule>();
                        services.AddSingleton(new ReleaseCheckSchedule(TimeSpan.FromHours(1), TimeSpan.FromHours(1)));
                    }

                    if (logs is not null)
                    {
                        services.AddLogging(logging => logging.AddProvider(logs));
                    }

                    configure?.Invoke(services);
                },
            });
    }

    public static FakeFeedHandler FeedWith(params string[] tags) => new()
    {
        OnSend = (_, _) => Task.FromResult(FakeFeedHandler.Json(FakeFeedHandler.Array([.. tags.Select(tag => FakeFeedHandler.Release(tag))]))),
    };

    public static HttpRequestMessage Heartbeat(string? token, string form, string contentType = "application/x-www-form-urlencoded")
    {
        var request = new HttpRequestMessage(HttpMethod.Post, HeartbeatRoute)
        {
            Content = new StringContent(form, System.Text.Encoding.UTF8, new MediaTypeHeaderValue(contentType)),
        };
        if (token is not null)
        {
            request.Headers.TryAddWithoutValidation("Authorization", $"Bearer {token}");
        }

        return request;
    }

    public const string IdleForm = "protocol=1&installState=ready&installedVersion=0.1.0";

    /// <summary>送一次心跳並回傳回應文字（一行一個「鍵=值」）。</summary>
    public static async Task<string> BeatAsync(HttpClient client, string form = IdleForm)
    {
        using var response = await client.SendAsync(Heartbeat(UpdaterToken, form));
        var text = await response.Content.ReadAsStringAsync();
        Assert.That(response.StatusCode, Is.EqualTo(System.Net.HttpStatusCode.OK), text);
        return text;
    }
}
