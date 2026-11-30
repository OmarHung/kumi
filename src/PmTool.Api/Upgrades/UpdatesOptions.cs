using System.Globalization;
using System.Text.RegularExpressions;
using PmTool.Api.Composition;

namespace PmTool.Api.Upgrades;

/// <summary>
/// <c>Updates:*</c> 設定（internal/HANDOFF-server-upgrade.md 第 4 節）。設錯在啟動就失敗：
/// 設定錯了要在部署時就知道，不要等到第一次檢查才發現，也不要默默當成預設值。
/// </summary>
/// <param name="UpdaterToken">null 是沒設：更新程式的端點回 404，網頁說「沒有設定」。</param>
/// <param name="DeployedAt">
/// 上一次部署（更新）的時間，UTC；null 是沒設。由 scripts/ops/deploy-local.sh 在換容器之前交給 api（一鍵升級最後也是跑它），
/// 所以重開機、容器自己重啟都不會改到它；網頁的「更新時間」。
/// </param>
public sealed partial record UpdatesOptions(
    bool CheckEnabled, string Repository, Uri ApiBaseUrl, string? UpdaterToken, DateTimeOffset? DeployedAt = null)
{
    public const string CheckEnabledSetting = "Updates:CheckEnabled";

    public const string RepositorySetting = "Updates:Repository";

    public const string ApiBaseUrlSetting = "Updates:ApiBaseUrl";

    public const string UpdaterTokenSetting = "Updates:UpdaterToken";

    public const string DeployedAtSetting = "Updates:DeployedAt";

    private const string DefaultRepository = "OmarHung/kumi";

    private const string DefaultApiBaseUrl = "https://api.github.com";

    [GeneratedRegex(@"^[A-Za-z0-9-]+/[A-Za-z0-9._-]+\z", RegexOptions.CultureInvariant)]
    private static partial Regex RepositoryPattern();

    [GeneratedRegex(@"^kup_[A-Za-z0-9_-]{43}\z", RegexOptions.CultureInvariant)]
    private static partial Regex TokenPattern();

    /// <summary>給使用者看的 GitHub 頁面（不是 API）：發行版的清單。</summary>
    public string ReleasesPageUrl => $"https://github.com/{Repository}/releases";

    public static UpdatesOptions Read(IConfiguration configuration)
    {
        var repository = SettingValues.ReadText(configuration, RepositorySetting) ?? DefaultRepository;
        if (!RepositoryPattern().IsMatch(repository))
        {
            throw new InvalidOperationException($"{RepositorySetting} 要寫成「擁有者/名稱」，現在是「{repository}」。");
        }

        var baseText = SettingValues.ReadText(configuration, ApiBaseUrlSetting) ?? DefaultApiBaseUrl;
        if (!Uri.TryCreate(baseText, UriKind.Absolute, out var baseUrl)
            || baseUrl.Scheme is not ("http" or "https")
            || baseUrl.Query.Length > 0
            || baseUrl.Fragment.Length > 0
            || baseUrl.UserInfo.Length > 0)
        {
            throw new InvalidOperationException($"{ApiBaseUrlSetting} 要是 http 或 https 的絕對網址（不帶查詢與帳密），現在是「{baseText}」。");
        }

        var token = SettingValues.ReadText(configuration, UpdaterTokenSetting);
        if (token is not null && !TokenPattern().IsMatch(token))
        {
            // 訊息不帶權杖本身：設定值會出現在啟動的記錄裡。
            throw new InvalidOperationException($"{UpdaterTokenSetting} 的格式不對（要是 kup_ 加 43 個英數字、底線或連字號）。");
        }

        return new UpdatesOptions(
            SettingValues.ReadFlag(configuration, CheckEnabledSetting, defaultValue: true),
            repository,
            baseUrl,
            token,
            ReadDeployedAt(configuration));
    }

    private static DateTimeOffset? ReadDeployedAt(IConfiguration configuration)
    {
        var text = SettingValues.ReadText(configuration, DeployedAtSetting);
        if (text is null)
        {
            return null;
        }

        // 只收 ISO 8601 的日期時間（腳本寫的是 date -u +%Y-%m-%dT%H:%M:%SZ）；沒帶時區的當成 UTC。
        if (!text.Contains('T', StringComparison.Ordinal)
            || !DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var deployedAt))
        {
            throw new InvalidOperationException($"{DeployedAtSetting} 要是 ISO 8601 的日期時間（例如 2026-11-30T07:40:00Z），現在是「{text}」。");
        }

        return deployedAt;
    }
}
