using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Kumi.Work.Access;
using Kumi.Work.Items;
using Kumi.Work.Persistence;

namespace Kumi.Work.History.Sync;

/// <summary>
/// 回報裡 <c>parent</c> 的前後值是項目編號：呼叫者（只看自己項目的角色）看不到的上層，那一邊改成 null，
/// 不然回應會把看不到的項目編號帶出去。看得到的規則和讀項目的路是同一份（<see cref="ItemScope"/>）。
/// </summary>
internal static class SyncParentVisibility
{
    private const string ParentField = "parent";

    public static async Task<IReadOnlyList<HistoryFieldChange>> HideUnseenAsync(
        WorkDbContext db, ProjectAccess access, Guid organizationId, IReadOnlyList<HistoryFieldChange> changes, CancellationToken cancellationToken)
    {
        if (access.ReadsAllItems || !changes.Any(c => c.Field == ParentField))
        {
            return changes;
        }

        List<HistoryFieldChange> result = [];
        foreach (var change in changes)
        {
            result.Add(change.Field != ParentField ? change : change with
            {
                Before = await SeenAsync(db, access, organizationId, change.Before, cancellationToken),
                After = await SeenAsync(db, access, organizationId, change.After, cancellationToken),
            });
        }

        return result;
    }

    private static async Task<JsonElement?> SeenAsync(
        WorkDbContext db, ProjectAccess access, Guid organizationId, JsonElement? value, CancellationToken cancellationToken)
    {
        if (value is not { ValueKind: JsonValueKind.String } text)
        {
            return null;
        }

        // 不是這個專案的編號（或格式不對）一律當作看不到。
        if (!ItemKeys.TryParse(text.GetString(), out var projectKey, out var number)
            || !string.Equals(projectKey, access.Project.Key, StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        var visible = await access.Items.Apply(db.Items.AsNoTracking())
            .AnyAsync(i => i.OrganizationId == organizationId && i.ProjectId == access.Project.Id && i.Number == number, cancellationToken);
        return visible ? value : null;
    }
}
