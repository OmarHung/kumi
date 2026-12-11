using System.Text.Json;
using System.Text.Json.Serialization;
using Kumi.Abstractions;
using Kumi.Api.Json;
using Kumi.Api.Responses;
using Kumi.Work;

namespace Kumi.Api.Endpoints;

/// <summary>
/// 一個項目要改的欄位（陣列裡的 null 一筆交給模組擋，回 422 <c>history.invalid</c> 與那一筆的路徑）。沒寫的不動，寫 null 是清掉（<c>title</c>、<c>state</c> 不能清，由模組擋）；
/// 和單一項目的修改同一套讀法。欄位的意義見 <see cref="IHistorySyncService"/>。
/// </summary>
internal sealed record HistoryItemUpdateRequest(
    string ExternalId,
    Guid ChangedBy,
    [property: JsonConverter(typeof(ZonedDateTimeOffsetConverter))] DateTimeOffset At)
{
    public Optional<string> Title { get; init; }

    public Optional<string?> Description { get; init; }

    public Optional<Guid?> AssigneeId { get; init; }

    /// <summary>給 null 當成 none，和單一項目的修改一致。</summary>
    public Optional<Priority?> Priority { get; init; }

    public Optional<DateOnly?> StartDate { get; init; }

    public Optional<DateOnly?> DueDate { get; init; }

    public Optional<decimal?> Estimate { get; init; }

    public Optional<string?> ParentExternalId { get; init; }

    public Optional<string> State { get; init; }

    public IReadOnlyDictionary<string, JsonElement>? Fields { get; init; }

    public HistoryItemUpdate ToUpdate() => new()
    {
        ExternalId = ExternalId,
        ChangedBy = ChangedBy,
        At = At,
        Title = Title,
        Description = Description,
        AssigneeId = AssigneeId,
        Priority = Priority.HasValue ? new Optional<Priority>(Priority.Value ?? Work.Priority.None) : default,
        StartDate = StartDate,
        DueDate = DueDate,
        Estimate = Estimate,
        ParentExternalId = ParentExternalId,
        State = State,
        Fields = Fields ?? new Dictionary<string, JsonElement>(),
    };
}

internal sealed record HistoryItemUpdatesRequest(string? Source = null, IReadOnlyList<HistoryItemUpdateRequest>? Updates = null)
{
    public HistoryItemUpdates ToUpdates() => new()
    {
        Source = Source ?? string.Empty,
        Updates = [.. (Updates ?? []).Select(update => update?.ToUpdate()!)],
    };
}

internal sealed record HistoryDeletionRequest(
    string ExternalId, Guid DeletedBy, [property: JsonConverter(typeof(ZonedDateTimeOffsetConverter))] DateTimeOffset At)
{
    public HistoryDeletion ToDeletion() => new() { ExternalId = ExternalId, DeletedBy = DeletedBy, At = At };
}

internal sealed record HistoryDeletionsRequest(string? Source = null, IReadOnlyList<HistoryDeletionRequest>? Deletions = null)
{
    public HistoryDeletions ToDeletions() => new()
    {
        Source = Source ?? string.Empty,
        Deletions = [.. (Deletions ?? []).Select(deletion => deletion?.ToDeletion()!)],
    };
}

internal sealed record HistoryCommentEditRequest(
    string ExternalId, string Body, [property: JsonConverter(typeof(ZonedDateTimeOffsetConverter))] DateTimeOffset At)
{
    public HistoryCommentEdit ToEdit() => new() { ExternalId = ExternalId, Body = Body, At = At };
}

internal sealed record HistoryCommentEditsRequest(string? Source = null, IReadOnlyList<HistoryCommentEditRequest>? Edits = null)
{
    public HistoryCommentEdits ToEdits() => new()
    {
        Source = Source ?? string.Empty,
        Edits = [.. (Edits ?? []).Select(edit => edit?.ToEdit()!)],
    };
}

internal sealed record HistoryFieldChangeData(string Field, JsonElement? Before, JsonElement? After)
{
    public static HistoryFieldChangeData From(HistoryFieldChange change) => new(change.Field, change.Before, change.After);
}

internal sealed record HistoryItemChangeData(string ExternalId, string ItemKey, IReadOnlyList<HistoryFieldChangeData> Changes)
{
    public static HistoryItemChangeData From(HistoryItemChange change) =>
        new(change.ExternalId, change.ItemKey, [.. change.Changes.Select(HistoryFieldChangeData.From)]);
}

internal sealed record HistoryTargetRefData(string ExternalId, string ItemKey, Guid TargetId)
{
    public static HistoryTargetRefData From(HistoryTargetRef reference) => new(reference.ExternalId, reference.ItemKey, reference.TargetId);
}

internal sealed record HistorySkipData(string ExternalId, string Reason)
{
    public static HistorySkipData From(HistorySkip skip) => new(skip.ExternalId, skip.Reason);
}

/// <summary><c>problems</c> 和錯誤信封的 <c>details</c> 同一個形狀。</summary>
internal sealed record HistoryRowFailureData(string ExternalId, IReadOnlyList<ApiErrorDetail> Problems)
{
    public static HistoryRowFailureData From(HistoryRowFailure failure) => new(
        failure.ExternalId, [.. failure.Problems.Select(problem => new ApiErrorDetail(problem.Code, problem.Path, problem.Message))]);
}

internal sealed record HistoryItemUpdatesData(
    IReadOnlyList<HistoryItemChangeData> Changed,
    IReadOnlyList<HistoryItemRefData> Unchanged,
    IReadOnlyList<HistorySkipData> Skipped,
    IReadOnlyList<HistoryRowFailureData> Failed)
{
    public static HistoryItemUpdatesData From(HistoryItemUpdatesResult result) => new(
        [.. result.Changed.Select(HistoryItemChangeData.From)],
        [.. result.Unchanged.Select(HistoryItemRefData.From)],
        [.. result.Skipped.Select(HistorySkipData.From)],
        [.. result.Failed.Select(HistoryRowFailureData.From)]);
}

internal sealed record HistoryDeletionsData(
    IReadOnlyList<HistoryTargetRefData> Deleted,
    IReadOnlyList<HistoryTargetRefData> AlreadyDeleted,
    IReadOnlyList<HistorySkipData> Skipped,
    IReadOnlyList<HistoryRowFailureData> Failed)
{
    public static HistoryDeletionsData From(HistoryDeletionsResult result) => new(
        [.. result.Deleted.Select(HistoryTargetRefData.From)],
        [.. result.AlreadyDeleted.Select(HistoryTargetRefData.From)],
        [.. result.Skipped.Select(HistorySkipData.From)],
        [.. result.Failed.Select(HistoryRowFailureData.From)]);
}

internal sealed record HistoryCommentEditsData(
    IReadOnlyList<HistoryTargetRefData> Edited,
    IReadOnlyList<HistoryTargetRefData> Unchanged,
    IReadOnlyList<HistorySkipData> Skipped,
    IReadOnlyList<HistoryRowFailureData> Failed)
{
    public static HistoryCommentEditsData From(HistoryCommentEditsResult result) => new(
        [.. result.Edited.Select(HistoryTargetRefData.From)],
        [.. result.Unchanged.Select(HistoryTargetRefData.From)],
        [.. result.Skipped.Select(HistorySkipData.From)],
        [.. result.Failed.Select(HistoryRowFailureData.From)]);
}
