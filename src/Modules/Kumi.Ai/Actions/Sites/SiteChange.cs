using System.Text.Json;
using System.Text.Json.Serialization;

namespace Kumi.Ai.Actions.Sites;

/// <summary>網站動作建議的八種動作與每種收的屬性（拼錯的屬性要明講，不能默默丟掉）。</summary>
internal static class SiteActions
{
    public const string Create = "create";
    public const string Update = "update";
    public const string Archive = "archive";
    public const string Unarchive = "unarchive";
    public const string LinkProject = "link_project";
    public const string UnlinkProject = "unlink_project";
    public const string LinkItem = "link_item";
    public const string UnlinkItem = "unlink_item";

    private static readonly string[] Target = ["site", "siteRef"];

    public static readonly IReadOnlyDictionary<string, string[]> Properties = new Dictionary<string, string[]>(StringComparer.Ordinal)
    {
        [Create] = ["action", "ref", "name", "url", "description"],
        [Update] = ["action", .. Target, "name", "url", "description", "descriptionRevision"],
        [Archive] = ["action", .. Target],
        [Unarchive] = ["action", .. Target],
        [LinkProject] = ["action", .. Target, "projectKey"],
        [UnlinkProject] = ["action", .. Target, "projectKey"],
        [LinkItem] = ["action", .. Target, "itemKey"],
        [UnlinkItem] = ["action", .. Target, "itemKey"],
    };
}

/// <summary>
/// 檢查過、整理好的一個動作（也是存進建議、套用時讀的狀態）。<see cref="Url"/> 與 <see cref="Description"/> 在 update 時 null 是沒給、
/// 空字串是清掉。<see cref="SiteRef"/> 是這個動作指的、前面 create 取的代稱，<see cref="SiteRefName"/> 是那個 create 的名稱（只留作紀錄，套用時不拿來找網站：同名的可能是別人的）。
/// </summary>
internal sealed record SiteChange(string Action)
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    public long? Site { get; init; }

    public string? SiteRef { get; init; }

    public string? SiteRefName { get; init; }

    public string? Ref { get; init; }

    public string? Name { get; init; }

    public string? Url { get; init; }

    public string? Description { get; init; }

    public long? DescriptionRevision { get; init; }

    public string? ProjectKey { get; init; }

    public string? ItemKey { get; init; }
}
