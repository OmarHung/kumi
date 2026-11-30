using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.Text.RegularExpressions;

namespace PmTool.Api.Upgrades;

/// <summary>
/// 伺服器的版本號，只收 <c>主.次.修</c>（每段是不以 0 開頭的十進位數字，0 本身可以）：沒有預覽版標記、沒有建置資訊。
/// 這個格式是和主機更新程式之間的合約，更新程式用同樣的規則檢查；寬鬆的解析會讓它們對「這是哪一版」有不同的看法。
/// </summary>
public sealed partial record SemanticVersion(int Major, int Minor, int Patch) : IComparable<SemanticVersion>
{
    // 每段最多 9 位數字：放得進 int，也擋掉拿超長的數字來撐大回應的輸入。
    [GeneratedRegex(@"^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\z", RegexOptions.CultureInvariant)]
    private static partial Regex Pattern();

    public static bool TryParse([NotNullWhen(true)] string? text, [NotNullWhen(true)] out SemanticVersion? version)
    {
        version = null;
        if (text is null || Pattern().Match(text) is not { Success: true } match)
        {
            return false;
        }

        version = new SemanticVersion(Segment(match, 1), Segment(match, 2), Segment(match, 3));
        return true;
    }

    /// <summary>GitHub 的標籤：<c>v</c> 加版本號，只有這一種寫法算正式版。</summary>
    public static bool TryParseTag([NotNullWhen(true)] string? tag, [NotNullWhen(true)] out SemanticVersion? version)
    {
        version = null;
        return tag is { Length: > 1 } && tag[0] == 'v' && TryParse(tag[1..], out version);
    }

    public int CompareTo(SemanticVersion? other)
    {
        if (other is null)
        {
            return 1;
        }

        var major = Major.CompareTo(other.Major);
        if (major != 0)
        {
            return major;
        }

        var minor = Minor.CompareTo(other.Minor);
        return minor != 0 ? minor : Patch.CompareTo(other.Patch);
    }

    public static bool operator >(SemanticVersion left, SemanticVersion right) => left.CompareTo(right) > 0;

    public static bool operator <(SemanticVersion left, SemanticVersion right) => left.CompareTo(right) < 0;

    public static bool operator >=(SemanticVersion left, SemanticVersion right) => left.CompareTo(right) >= 0;

    public static bool operator <=(SemanticVersion left, SemanticVersion right) => left.CompareTo(right) <= 0;

    public override string ToString() => string.Create(CultureInfo.InvariantCulture, $"{Major}.{Minor}.{Patch}");

    private static int Segment(Match match, int group) => int.Parse(match.Groups[group].Value, CultureInfo.InvariantCulture);
}
