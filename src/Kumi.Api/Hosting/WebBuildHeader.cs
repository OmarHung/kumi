using System.Text.RegularExpressions;
using Microsoft.Extensions.FileProviders;

namespace Kumi.Api.Hosting;

/// <summary>
/// 升級或重新部署之後，還開著的分頁跑的是舊的網頁程式：/v1 的每個回應帶 <c>X-Kumi-Build</c>（值是 index.html 的
/// <c>kumi-build</c> meta，建置時由 web/vite.config.ts 寫進去），網頁拿它和自己載入時的編號比，不同就提示重新整理。
/// 值本來就在公開的 index.html 裡，不多透露任何東西。
/// </summary>
internal static partial class WebBuildHeader
{
    public const string HeaderName = "X-Kumi-Build";

    private static readonly PathString ApiPrefix = "/v1";

    [GeneratedRegex("""<meta\s+name="kumi-build"\s+content="(?<value>[^"]*)"\s*/?>""", RegexOptions.IgnoreCase)]
    private static partial Regex MetaPattern();

    [GeneratedRegex("^[0-9a-f]{16}$")]
    private static partial Regex ValuePattern();

    /// <summary>
    /// 在回應開始送出時才寫（401、404、429、5xx 的信封也要帶，例外處理會清掉先寫的標頭）。
    /// 每個請求只看一次 index.html 的大小與修改時間，沒變就用記住的值；換了檔案（例如不重啟就換掉 wwwroot）才重讀。
    /// </summary>
    public static IApplicationBuilder UseWebBuildHeader(this IApplicationBuilder app)
    {
        var environment = app.ApplicationServices.GetRequiredService<IWebHostEnvironment>();
        var logger = app.ApplicationServices.GetRequiredService<ILoggerFactory>().CreateLogger(typeof(WebBuildHeader).FullName!);
        var reader = new BuildReader(environment, logger);
        return app.Use((context, next) =>
        {
            if (context.Request.Path.StartsWithSegments(ApiPrefix, StringComparison.OrdinalIgnoreCase))
            {
                context.Response.OnStarting(state =>
                {
                    var (response, source) = ((HttpResponse, BuildReader))state;
                    if (source.Current() is { } text)
                    {
                        response.Headers[HeaderName] = text;
                    }

                    return Task.CompletedTask;
                }, (context.Response, reader));
            }

            return next(context);
        });
    }

    /// <summary>以檔案的大小與修改時間當鍵記住讀到的編號；讀失敗不記，下一個請求再試。</summary>
    private sealed class BuildReader(IWebHostEnvironment environment, ILogger logger)
    {
        private readonly object _gate = new();
        private (long Length, DateTimeOffset Modified, string? Value)? _cached;

        public string? Current()
        {
            // 這個標頭只是方便，任何失敗都不能讓 API 的請求跟著失敗。
            try
            {
                var index = environment.WebRootFileProvider.GetFileInfo("index.html");
                if (!index.Exists)
                {
                    return null;
                }

                lock (_gate)
                {
                    if (_cached is { } hit && hit.Length == index.Length && hit.Modified == index.LastModified)
                    {
                        return hit.Value;
                    }

                    var value = ReadBuild(index);
                    _cached = (index.Length, index.LastModified, value);
                    return value;
                }
            }
            catch (Exception exception)
            {
                logger.LogWarning(exception, "讀不到 index.html 的建置編號，這個回應不帶 {Header}。", HeaderName);
                return null;
            }
        }
    }

    private static string? ReadBuild(IFileInfo index)
    {
        using var reader = new StreamReader(index.CreateReadStream());
        var match = MetaPattern().Match(reader.ReadToEnd());
        var value = match.Success ? match.Groups["value"].Value : null;
        return value is not null && ValuePattern().IsMatch(value) ? value : null;
    }
}
