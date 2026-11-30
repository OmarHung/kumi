using System.Globalization;
using System.Reflection;
using System.Text.RegularExpressions;

namespace PmTool.Api.Upgrades;

/// <summary>
/// 這個伺服器是哪一版、從哪個提交建出來的。版本在 <c>PmTool.Api.csproj</c>，提交編號是標準的 <c>SourceRevisionId</c>
/// （<c>InformationalVersion</c> 的 <c>+</c> 後面），其餘由 Dockerfile 的建置參數寫進 <c>AssemblyMetadata</c>。
/// 值不合格式時當作沒有（null），不讓一個奇怪的建置值讓版本頁整個壞掉。
/// </summary>
/// <param name="Commit">40 碼小寫十六進位，沒有是 null。</param>
/// <param name="SourceDate">提交時間（ISO 8601），沒有是 null。</param>
/// <param name="Build"><c>release</c>（CI 建的發行版）或 <c>local</c>。</param>
/// <param name="IsDirty">建置時工作目錄有未提交的修改。</param>
public sealed partial record ServerBuildInfo(SemanticVersion Version, string? Commit, string? SourceDate, string Build, bool IsDirty)
{
    public const string ReleaseBuild = "release";

    public const string LocalBuild = "local";

    private static readonly SemanticVersion UnknownVersion = new(0, 0, 0);

    [GeneratedRegex(@"^[0-9a-f]{40}\z", RegexOptions.CultureInvariant)]
    private static partial Regex CommitPattern();

    public static ServerBuildInfo FromAssembly(Assembly assembly)
    {
        var informational = assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? string.Empty;
        var plus = informational.IndexOf('+', StringComparison.Ordinal);
        var versionText = plus < 0 ? informational : informational[..plus];
        var commit = plus < 0 ? null : informational[(plus + 1)..];

        var sourceDate = Metadata(assembly, "KumiSourceDate");
        return new ServerBuildInfo(
            SemanticVersion.TryParse(versionText, out var version) ? version : UnknownVersion,
            commit is not null && CommitPattern().IsMatch(commit) ? commit : null,
            sourceDate is not null && DateTimeOffset.TryParse(sourceDate, CultureInfo.InvariantCulture, out _) ? sourceDate : null,
            Metadata(assembly, "KumiBuild") == ReleaseBuild ? ReleaseBuild : LocalBuild,
            string.Equals(Metadata(assembly, "KumiSourceDirty"), "true", StringComparison.Ordinal));
    }

    private static string? Metadata(Assembly assembly, string key) =>
        assembly.GetCustomAttributes<AssemblyMetadataAttribute>()
            .FirstOrDefault(attribute => attribute.Key == key)?.Value is { Length: > 0 } value ? value : null;
}
