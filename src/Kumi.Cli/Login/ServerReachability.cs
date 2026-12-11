namespace Kumi.Cli.Login;

/// <summary>
/// 開瀏覽器之前先確認這台電腦的終端機連得到伺服器。瀏覽器可能走了 VPN 或另外設的代理、終端機沒有：
/// 不先確認的話，使用者在瀏覽器按完「允許」、看到「完成了」，終端機卻停在換權杖那一步（macOS 連不上的位址要 75 秒才放棄），
/// 看起來像是 kumi 沒發現瀏覽器已經完成；一次性的碼 1 分鐘就過期，網路弄好之後也得重來。
/// 任何 HTTP 回應都算連得到（舊的伺服器、前面的代理回 404 也一樣），只有連線本身失敗或逾時才擋。
/// </summary>
internal static class ServerReachability
{
    /// <summary>匿名、不碰資料庫的端點；不帶權杖。</summary>
    internal const string ProbePath = "/health";

    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(15);

    public static async Task EnsureAsync(HttpClient http, string server, CancellationToken cancellation)
    {
        using var guard = CancellationTokenSource.CreateLinkedTokenSource(cancellation);
        guard.CancelAfter(Timeout);
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, $"{server}{ProbePath}");
            using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, guard.Token);
        }
        catch (HttpRequestException exception)
        {
            throw Unreachable(server, exception.Message);
        }
        catch (OperationCanceledException) when (!cancellation.IsCancellationRequested)
        {
            throw Unreachable(server, $"{(int)Timeout.TotalSeconds} 秒內沒有回應");
        }
    }

    private static CliException Unreachable(string server, string reason) => new(
        ExitCodes.Error,
        $"這台電腦連不上 {server}（{reason}）。瀏覽器開得了 Kumi、這裡卻連不上時，通常是伺服器只對公司網路或 VPN 開放，或瀏覽器另外設了代理：" +
        "連上 VPN，或把環境變數 HTTPS_PROXY 設成同一個代理（例如 HTTPS_PROXY=http://127.0.0.1:8080），再執行一次。");
}
