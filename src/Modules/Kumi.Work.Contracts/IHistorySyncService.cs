using System.Text.Json;
using Kumi.Abstractions;

namespace Kumi.Work;

/// <summary>
/// 歷史匯入的同步：來源（例如 monday）上之後改了、刪了的，依外部編號跟著改。和 <see cref="IHistoryImportService"/> 一樣只給
/// project.manage（組織管理員也可以），封存的專案整個請求回 project.archived。署名與時間照給的（人要是專案成員，任何角色，停用的也可以），
/// 活動帶 importedFrom，事件的 Imported 與 History 都是 true（不通知、不自動關注、不觸發之後的自動化）。
/// 一筆一筆各自處理：一筆有問題只略過那一筆（放進 Failed），其他照做；請求本身的問題（來源、筆數）才整個回 history.invalid。
/// 外部編號找不到、在別的專案、已經刪除的放進 Skipped，不算錯。和現在一樣的放進 Unchanged，不留活動、不寫事件：重送不會重複。
/// </summary>
public interface IHistorySyncService
{
    Task<Result<HistoryItemUpdatesResult>> UpdateItemsAsync(Actor actor, string projectKey, HistoryItemUpdates updates, CancellationToken cancellationToken);

    /// <summary>刪除項目與它所有還沒刪除的下層（來源上下層會一起消失）。刪除的時間與人照給的。</summary>
    Task<Result<HistoryDeletionsResult>> DeleteItemsAsync(Actor actor, string projectKey, HistoryDeletions deletions, CancellationToken cancellationToken);

    /// <summary>改匯入過的留言或回覆的內容（作者不變）。舊內容留成一個版本，EditedAt 是給的時間；已經刪除的放進 Skipped。</summary>
    Task<Result<HistoryCommentEditsResult>> EditCommentsAsync(Actor actor, string projectKey, HistoryCommentEdits edits, CancellationToken cancellationToken);

    /// <summary>刪除匯入過的留言或回覆（和一般的刪除一樣藏起來、原位留「已刪除」，這則留言的通知一起刪）。</summary>
    Task<Result<HistoryDeletionsResult>> DeleteCommentsAsync(Actor actor, string projectKey, HistoryDeletions deletions, CancellationToken cancellationToken);
}

public sealed record HistoryItemUpdates
{
    public const int MaxUpdates = 500;
    public required string Source { get; init; }
    public required IReadOnlyList<HistoryItemUpdate> Updates { get; init; }
}

/// <summary>一個項目要改的欄位：沒給的不動；給了 null 的清掉（允許清掉的欄位）。狀態直接設定，不走轉換。</summary>
public sealed record HistoryItemUpdate
{
    public required string ExternalId { get; init; }
    public required Guid ChangedBy { get; init; }
    /// <summary>來源上改的時間；規則和 <see cref="HistoryItem.CreatedAt"/> 一樣。項目的 updatedAt 變成 max(現在的, At)。</summary>
    public required DateTimeOffset At { get; init; }
    public Optional<string> Title { get; init; }
    public Optional<string?> Description { get; init; }
    public Optional<Guid?> AssigneeId { get; init; }
    public Optional<Priority> Priority { get; init; }
    public Optional<DateOnly?> StartDate { get; init; }
    public Optional<DateOnly?> DueDate { get; init; }
    public Optional<decimal?> Estimate { get; init; }
    /// <summary>上層的外部編號（之前匯入過、在這個專案）；null 是移到最上層。</summary>
    public Optional<string?> ParentExternalId { get; init; }
    /// <summary>狀態的 key，要在項目類型的流程裡。</summary>
    public Optional<string> State { get; init; }
    /// <summary>要改的自訂欄位；JSON null 清掉。</summary>
    public IReadOnlyDictionary<string, JsonElement> Fields { get; init; } = new Dictionary<string, JsonElement>();
}

/// <param name="Field">title、description、assigneeId、priority、startDate、dueDate、estimate、parent（值是項目編號）、state、fields.&lt;key&gt;。</param>
public sealed record HistoryFieldChange(string Field, JsonElement? Before, JsonElement? After);

public sealed record HistoryItemChange(string ExternalId, string ItemKey, IReadOnlyList<HistoryFieldChange> Changes);

/// <param name="Reason">見 <see cref="HistorySkipReasons"/>。</param>
public sealed record HistorySkip(string ExternalId, string Reason);

/// <param name="Problems">和驗證錯誤的 Details 同一種形狀；路徑是 &lt;集合&gt;/&lt;索引&gt;/&lt;欄位&gt;。</param>
public sealed record HistoryRowFailure(string ExternalId, IReadOnlyList<FailureDetail> Problems);

public sealed record HistoryItemUpdatesResult(
    IReadOnlyList<HistoryItemChange> Changed,
    IReadOnlyList<HistoryItemRef> Unchanged,
    IReadOnlyList<HistorySkip> Skipped,
    IReadOnlyList<HistoryRowFailure> Failed);

public sealed record HistoryDeletions
{
    public const int MaxDeletions = 500;
    public required string Source { get; init; }
    public required IReadOnlyList<HistoryDeletion> Deletions { get; init; }
}

public sealed record HistoryDeletion
{
    public required string ExternalId { get; init; }
    public required Guid DeletedBy { get; init; }
    public required DateTimeOffset At { get; init; }
}

/// <param name="Deleted">這一次刪除的：外部編號與目標（項目是項目編號；留言是活動的編號）。項目連帶刪掉的下層不列。</param>
public sealed record HistoryDeletionsResult(
    IReadOnlyList<HistoryTargetRef> Deleted,
    IReadOnlyList<HistoryTargetRef> AlreadyDeleted,
    IReadOnlyList<HistorySkip> Skipped,
    IReadOnlyList<HistoryRowFailure> Failed);

public sealed record HistoryTargetRef(string ExternalId, string ItemKey, Guid TargetId);

public sealed record HistoryCommentEdits
{
    public const int MaxEdits = 500;
    public required string Source { get; init; }
    public required IReadOnlyList<HistoryCommentEdit> Edits { get; init; }
}

public sealed record HistoryCommentEdit
{
    public required string ExternalId { get; init; }
    public required string Body { get; init; }
    public required DateTimeOffset At { get; init; }
}

public sealed record HistoryCommentEditsResult(
    IReadOnlyList<HistoryTargetRef> Edited,
    IReadOnlyList<HistoryTargetRef> Unchanged,
    IReadOnlyList<HistorySkip> Skipped,
    IReadOnlyList<HistoryRowFailure> Failed);

public static class HistorySkipReasons
{
    /// <summary>這個來源從來沒有匯入過這個外部編號。</summary>
    public const string NotImported = "not_imported";
    /// <summary>匯入在別的專案（看不到的專案也是這個，不透露是哪一個）。</summary>
    public const string OtherProject = "other_project";
    /// <summary>項目或留言已經刪除（改的時候）；刪除時已經刪除的放進 AlreadyDeleted，不是這個。</summary>
    public const string Deleted = "deleted";
    /// <summary>留言所在的項目已經刪除。</summary>
    public const string ItemDeleted = "item_deleted";
}
