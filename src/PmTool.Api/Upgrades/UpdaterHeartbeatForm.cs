using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Primitives;

namespace PmTool.Api.Upgrades;

/// <summary>
/// 更新程式心跳的表單（<c>application/x-www-form-urlencoded</c>，第 5.2 節）。每個欄位都嚴格檢查，任何一個不合就整個不收（呼叫端回 400、什麼都不記）：
/// 這些值之後會原樣顯示在網頁上，也決定要不要把升級要求交出去。不認得的欄位略過；同一個欄位出現兩次算不合。
/// </summary>
internal static partial class UpdaterHeartbeatForm
{
    // 只收固定的字元：這兩個值之後會顯示在網頁上，不給任意文字（包括標記與控制字元）進去。
    [GeneratedRegex(@"^[a-z_]{1,40}\z", RegexOptions.CultureInvariant)]
    private static partial Regex ErrorPattern();

    [GeneratedRegex(@"^[A-Za-z0-9._-]{1,120}\z", RegexOptions.CultureInvariant)]
    private static partial Regex BackupPattern();

    // 2100-01-01：夠遠，又擋掉會讓 DateTimeOffset 轉換丟例外的數字。
    private const long MaxUnixSeconds = 4_102_444_800;

    /// <summary>解析失敗時 <paramref name="badField"/> 是第一個不合的欄位名稱（只放欄位名稱，不放用戶端給的值）。</summary>
    public static bool TryParse(string body, [NotNullWhen(true)] out UpdaterHeartbeat? heartbeat, [NotNullWhen(false)] out string? badField)
    {
        heartbeat = null;
        badField = null;
        if (!TryReadFields(body, out var fields))
        {
            badField = "body";
            return false;
        }

        string Get(string key) => fields.TryGetValue(key, out var value) ? value.ToString() : string.Empty;

        if (Get("protocol") != UpgradeRules.HeartbeatProtocol.ToString(CultureInfo.InvariantCulture))
        {
            badField = "protocol";
            return false;
        }

        var installState = Get("installState");
        if (!UpgradeRules.InstallStates.Contains(installState))
        {
            badField = "installState";
            return false;
        }

        SemanticVersion? installed = null;
        if (Get("installedVersion") is { Length: > 0 } installedText && !SemanticVersion.TryParse(installedText, out installed))
        {
            badField = "installedVersion";
            return false;
        }

        if (ParseRun(Get, out var run) is { } badRunField)
        {
            badField = badRunField;
            return false;
        }

        heartbeat = new UpdaterHeartbeat(installState, installed, run);
        return true;
    }

    private static bool TryReadFields(string body, out Dictionary<string, StringValues> fields)
    {
        try
        {
            var parsed = QueryHelpers.ParseQuery(body);
            fields = new Dictionary<string, StringValues>(parsed, StringComparer.Ordinal);
            return fields.Values.All(value => value.Count == 1);
        }
        catch (ArgumentException)
        {
            fields = [];
            return false;
        }
    }

    /// <summary>回傳第一個不合的欄位名稱；null 是通過（<paramref name="run"/> 可能還是 null：本來就沒有執行）。</summary>
    private static string? ParseRun(Func<string, string> get, out UpgradeRun? run)
    {
        run = null;
        if (get("runId").Length > 0)
        {
            return ReadRun(get, out run);
        }

        // 沒有執行時，其他 run* 都要是空的：不收「半個執行」。
        string[] runKeys = ["runFrom", "runTo", "runState", "runStep", "runError", "runStartedAt", "runFinishedAt", "runBackup"];
        return runKeys.FirstOrDefault(key => get(key).Length > 0);
    }

    private static string? ReadRun(Func<string, string> get, out UpgradeRun? run)
    {
        run = null;
        if (!Guid.TryParseExact(get("runId"), "D", out var runId))
        {
            return "runId";
        }

        if (!SemanticVersion.TryParse(get("runFrom"), out var from))
        {
            return "runFrom";
        }

        if (!SemanticVersion.TryParse(get("runTo"), out var to))
        {
            return "runTo";
        }

        if (BadRunText(get) is { } badText)
        {
            return badText;
        }

        if (!TryParseUnix(get("runStartedAt"), required: true, out var startedAt))
        {
            return "runStartedAt";
        }

        if (!TryParseUnix(get("runFinishedAt"), required: false, out var finishedAt) || !IsFinishTimeConsistent(get("runState"), startedAt!.Value, finishedAt))
        {
            return "runFinishedAt";
        }

        run = new UpgradeRun(
            runId, from.ToString(), to.ToString(), get("runState"), NullIfEmpty(get("runStep")), NullIfEmpty(get("runError")),
            startedAt.Value, finishedAt, NullIfEmpty(get("runBackup")));
        return null;
    }

    // 狀態、步驟、錯誤代碼、備份檔名：回傳第一個不合的欄位名稱。
    private static string? BadRunText(Func<string, string> get)
    {
        if (!UpgradeRules.RunStates.Contains(get("runState")))
        {
            return "runState";
        }

        if (get("runStep") is { Length: > 0 } step && !UpgradeRules.RunSteps.Contains(step))
        {
            return "runStep";
        }

        if (get("runError") is { Length: > 0 } error && !ErrorPattern().IsMatch(error))
        {
            return "runError";
        }

        return get("runBackup") is { Length: > 0 } backup && !BackupPattern().IsMatch(backup) ? "runBackup" : null;
    }

    // 執行中不會有結束時間、終態一定有，而且不早於開始時間。
    private static bool IsFinishTimeConsistent(string state, DateTimeOffset startedAt, DateTimeOffset? finishedAt) =>
        state == UpgradeRules.RunRunning ? finishedAt is null : finishedAt is { } finished && finished >= startedAt;

    private static bool TryParseUnix(string text, bool required, out DateTimeOffset? value)
    {
        value = null;
        if (text.Length == 0)
        {
            return !required;
        }

        // 只收 ASCII 數字：long.TryParse 預設也收正負號與前後空白。
        if (text.Length > 11 || !text.All(char.IsAsciiDigit)
            || !long.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out var seconds)
            || seconds is < 1 or > MaxUnixSeconds)
        {
            return false;
        }

        value = DateTimeOffset.FromUnixTimeSeconds(seconds);
        return true;
    }

    private static string? NullIfEmpty(string text) => text.Length == 0 ? null : text;
}
