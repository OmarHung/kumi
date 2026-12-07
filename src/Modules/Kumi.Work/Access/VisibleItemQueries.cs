using Microsoft.EntityFrameworkCore;
using Kumi.Abstractions;
using Kumi.Work.Blueprints;
using Kumi.Work.Items;
using Kumi.Work.Persistence;

namespace Kumi.Work.Access;

/// <summary>
/// 網站頁用的「這些項目裡看得到的」：範圍交給 <see cref="ReadableProjects.ItemIdsAsync"/>（和 ItemScope 同一份規則），
/// 這裡只負責把看得到的項目補上清單要的欄位。
/// </summary>
internal static class VisibleItemQueries
{
    public static async Task<IReadOnlyDictionary<Guid, VisibleItem>> FindAsync(
        WorkDbContext db, BlueprintCache cache, Actor actor, IReadOnlyCollection<Guid> itemIds, CancellationToken cancellationToken)
    {
        var readable = (await ReadableProjects.ItemIdsAsync(db, cache, actor, itemIds, cancellationToken)).ToArray();
        if (readable.Length == 0)
        {
            return new Dictionary<Guid, VisibleItem>();
        }

        var rows = await ItemStore.Live(db).AsNoTracking()
            .Where(i => i.OrganizationId == actor.OrganizationId && readable.Contains(i.Id))
            .Select(i => new Row(i.Id, i.ProjectId, i.Number, i.Title, i.Type, i.State, i.StateCategory, i.AssigneeId, i.UpdatedAt))
            .ToListAsync(cancellationToken);
        var projectIds = rows.Select(r => r.ProjectId).Distinct().ToArray();
        var projects = await db.Projects.AsNoTracking()
            .Where(p => p.OrganizationId == actor.OrganizationId && projectIds.Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, cancellationToken);
        var schemas = await cache.GetManyAsync(
            db, actor.OrganizationId, [.. projects.Values.Select(p => (p.Id, p.CurrentBlueprintVersion))], cancellationToken);

        return rows.ToDictionary(
            row => row.Id,
            row => new VisibleItem(
                row.Id,
                row.ProjectId,
                projects[row.ProjectId].Key,
                ItemKeys.Format(projects[row.ProjectId].Key, row.Number),
                row.Title,
                row.State,
                StateNameOf(schemas[row.ProjectId], row.Type, row.State),
                StateCategoryText.Parse(row.StateCategory),
                row.AssigneeId,
                row.UpdatedAt));
    }

    /// <summary>先看項目類型的流程，找不到（類型或狀態被藍圖拿掉了）再看所有的流程，都沒有就用 key。</summary>
    private static string StateNameOf(ProjectSchema schema, string itemType, string state)
    {
        var inType = schema.ItemTypes.TryGetValue(itemType, out var type) ? schema.StateOf(type, state) : null;
        var found = inType ?? schema.Blueprint.Workflows.SelectMany(w => w.States).FirstOrDefault(s => s.Key == state);
        return found?.Name ?? state;
    }

    /// <summary>只讀清單要的欄位：整列項目帶著說明與自訂欄位的 jsonb，網站頁每次都讀一大串很浪費。</summary>
    private sealed record Row(
        Guid Id, Guid ProjectId, long Number, string Title, string Type, string State, string StateCategory, Guid? AssigneeId, DateTimeOffset UpdatedAt);
}
