using System.Globalization;
using System.Text.Json;
using Kumi.Blueprint.Model;
using Kumi.Work.Items;
using Kumi.Work.Persistence;

namespace Kumi.Work.History.Sync;

/// <summary>
/// 同步的回報：這一筆真正改到的欄位與前後值。欄位名稱是對外的合約（<see cref="HistoryFieldChange"/>），和活動紀錄裡的名稱不同
/// （活動用 assignee、due_date），所以前後值從項目與檢查過的修改另外組，不拿活動的 FieldChange 轉。
/// 說明在活動裡只記「有改」，這裡要給前後的文字，來源的使用者才對得到是哪一版。
/// </summary>
internal static class SyncFieldChanges
{
    private const string DateFormat = "yyyy-MM-dd";

    public static IReadOnlyList<HistoryFieldChange> Of(
        ItemEntity before, ItemChanges changes, ItemType itemType, IReadOnlyList<FieldChange> described, string? newState)
    {
        List<HistoryFieldChange> result = [];
        if (changes.Title.HasValue)
        {
            result.Add(new("title", Text(before.Title), Text(changes.Title.Value)));
        }

        if (changes.Description.HasValue)
        {
            result.Add(new("description", Text(before.Description), Text(changes.Description.Value)));
        }

        if (changes.AssigneeId.HasValue)
        {
            result.Add(new("assigneeId", Text(before.AssigneeId?.ToString("D")), Text(changes.AssigneeId.Value?.ToString("D"))));
        }

        if (changes.Priority.HasValue)
        {
            result.Add(new("priority", Text(PriorityText((Priority)before.Priority)), Text(PriorityText(changes.Priority.Value))));
        }

        AddDates(result, before, changes);
        if (changes.Estimate.HasValue)
        {
            result.Add(new("estimate", Number(before.Estimate), Number(changes.Estimate.Value)));
        }

        // 上層的前後值已經是項目編號（或沒有）：活動紀錄組過了，直接拿。
        if (described.FirstOrDefault(c => c.Field == CoreFields.Parent) is { } parent)
        {
            result.Add(new("parent", parent.From, parent.To));
        }

        AddFields(result, before, changes, itemType);
        if (newState is not null)
        {
            result.Add(new("state", Text(before.State), Text(newState)));
        }

        return result;
    }

    private static void AddDates(List<HistoryFieldChange> result, ItemEntity before, ItemChanges changes)
    {
        if (changes.StartDate.HasValue)
        {
            result.Add(new("startDate", Date(before.StartDate), Date(changes.StartDate.Value)));
        }

        if (changes.DueDate.HasValue)
        {
            result.Add(new("dueDate", Date(before.DueDate), Date(changes.DueDate.Value)));
        }
    }

    // 自訂欄位依類型裡欄位的順序列，和活動紀錄一樣。
    private static void AddFields(List<HistoryFieldChange> result, ItemEntity before, ItemChanges changes, ItemType itemType)
    {
        var current = FieldValues.Parse(before.Fields);
        foreach (var key in itemType.Fields.Where(changes.Fields.ContainsKey))
        {
            result.Add(new($"fields.{key}", current.TryGetValue(key, out var value) ? value : null, changes.Fields[key]));
        }
    }

    private static JsonElement? Text(string? text) => text is null ? null : JsonSerializer.SerializeToElement(text);

    private static JsonElement? Date(DateOnly? date) => Text(date?.ToString(DateFormat, CultureInfo.InvariantCulture));

    private static JsonElement? Number(decimal? number) => number is { } value ? JsonSerializer.SerializeToElement(value) : null;

    // 優先度「無」也寫成 none：回報的是欄位的值，不是「有沒有設定」。
    private static string PriorityText(Priority priority) => JsonNamingPolicy.SnakeCaseLower.ConvertName(priority.ToString());
}
