using Kumi.Abstractions;
using static Kumi.Work.Tests.History.HistorySupport;

namespace Kumi.Work.Tests.History;

/// <summary>歷史同步測試用的小工具：造請求、準備一個已經匯入過項目與留言的專案。</summary>
internal static class HistorySyncSupport
{
    public static DateTimeOffset SyncTime => Past(1);

    public static HistoryItemUpdate Update(string externalId, Guid changedBy, DateTimeOffset? at = null) =>
        new() { ExternalId = externalId, ChangedBy = changedBy, At = at ?? SyncTime };

    public static HistoryItemUpdates Updates(params HistoryItemUpdate[] updates) => new() { Source = Source, Updates = updates };

    public static HistoryDeletion Deletion(string externalId, Guid deletedBy, DateTimeOffset? at = null) =>
        new() { ExternalId = externalId, DeletedBy = deletedBy, At = at ?? SyncTime };

    public static HistoryDeletions Deletions(params HistoryDeletion[] deletions) => new() { Source = Source, Deletions = deletions };

    public static HistoryCommentEdit Edit(string externalId, string body, DateTimeOffset? at = null) =>
        new() { ExternalId = externalId, Body = body, At = at ?? SyncTime };

    public static HistoryCommentEdits Edits(params HistoryCommentEdit[] edits) => new() { Source = Source, Edits = edits };

    /// <summary>專案 WEB：管理者、成員，項目 m-1（WEB-1，由成員建立）、留言 u-1（成員寫的）與回覆 r-1。</summary>
    public static async Task<SyncWorld> WorldAsync(WorkTestHost host, string key = "WEB")
    {
        var (scenario, manager, member) = await ProjectWithMembersAsync(host, key);
        var items = await host.History.ImportItemsAsync(manager, key, Batch(Row("m-1", member.PersonId, "舊項目")), CancellationToken.None);
        Assert.That(items.Succeeded, Is.True, () => items.Failure!.Message);
        var comments = await host.History.ImportCommentsAsync(
            manager, key, Comments(Comment("u-1", "m-1", member.PersonId, "舊留言"), Comment("r-1", "m-1", member.PersonId, "舊回覆", Past(19), "u-1")), CancellationToken.None);
        Assert.That(comments.Succeeded, Is.True, () => comments.Failure!.Message);
        return new SyncWorld(scenario, manager, member, comments.Value.Created[0].ActivityId);
    }

    /// <summary>接案專案：需求 r-1（WEB-1）底下有任務 t-1（WEB-2），任務底下有子任務 s-1（WEB-3）。呼叫者是組織管理員，署名的人是專案經理。</summary>
    public static async Task<SyncWorld> AgencyWorldAsync(WorkTestHost host)
    {
        var scenario = new Scenario(host);
        await scenario.CreateProjectAsync("WEB", Scenario.AgencyProject);
        var pm = await scenario.MemberAsync("WEB", "project_manager");
        var rows = new[]
        {
            Row("r-1", pm.PersonId, "需求").OfType("requirement"),
            Row("t-1", pm.PersonId, "任務", parent: "r-1").OfType("task"),
            Row("s-1", pm.PersonId, "子任務", parent: "t-1").OfType("subtask"),
        };
        var imported = await host.History.ImportItemsAsync(scenario.Admin, "WEB", Batch(rows), CancellationToken.None);
        Assert.That(imported.Succeeded, Is.True, () => imported.Failure!.Message);
        return new SyncWorld(scenario, scenario.Admin, pm, Guid.Empty);
    }

    public static string[] ProblemPaths(IReadOnlyList<FailureDetail> problems) => [.. problems.Select(p => p.Path)];

    public static string[] Messages(Failure? failure) => [.. failure?.Details.Select(d => d.Message) ?? []];
}

/// <param name="Caller">呼叫同步的人（有 project.manage）。</param>
/// <param name="Member">署名的人：專案成員。</param>
/// <param name="CommentId">u-1 的活動編號（接案專案裡是空的）。</param>
internal sealed record SyncWorld(Scenario Scenario, Actor Caller, Actor Member, Guid CommentId);
