using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Kumi.Abstractions;
using Kumi.Ai.Persistence;
using Kumi.Work;

namespace Kumi.Ai.NewItems;

/// <summary>建立的結果：和項目一一對應的編號（沒建立是 null），以及沒建立的說明（全部建立是 null）。</summary>
internal sealed record NewItemApplyOutcome(IReadOnlyList<string?> Keys, string? Error);

/// <summary>
/// 照順序把一份建議的項目寫進工作引擎，一律用套用的人的身分。建立不是冪等的，所以每建好一個就立刻把編號記進資料庫
/// （程序在中途結束時，已經建立的才查得到），同時把 <c>decided_at</c> 刷新成現在當心跳（一份建議最多 20 個項目，
/// 總時間可能超過「建立中」的過期時限，過期要看最後一次有動靜的時間）。
/// 項目之前先把 <c>addMembers</c> 的人加進專案（已經是成員的略過、不改他的角色）：加人失敗算「第一個就失敗」，一個項目都不建。
/// 只有第一個項目明確回 <see cref="Failure"/>（工作引擎沒有寫入）時才回傳失敗、呼叫的人可以退回待決定；
/// 其餘任何例外（含逾時的取消）都不保證工作引擎沒寫入，一律照丟、讓建議維持「建立中」。
/// 之後的失敗不復原已經建立的，掛在失敗項目底下的跳過，說明在 <see cref="NewItemApplyOutcome.Error"/>。
/// 每個項目建好、記下編號之後才附它的檔案（<see cref="NewItemAttacher"/>）；附不上的只寫進說明，項目照樣算建立成功。
/// </summary>
internal sealed class NewItemApplier(
    IDbContextFactory<AiDbContext> contexts,
    IWorkItemService items,
    IProjectService projects,
    NewItemAttacher attacher,
    TimeProvider time,
    ILogger<NewItemApplier> logger)
{
    /// <summary>每個項目建立時的時限。不跟著請求取消：使用者關掉頁面不能讓建立停在一半。</summary>
    internal static readonly TimeSpan CreateTimeout = TimeSpan.FromSeconds(60);

    private const string SkippedReason = "上層沒有建立成功";

    /// <param name="conversationId">建議所在的對話：附的檔案只從這則對話讀。</param>
    public async Task<Result<NewItemApplyOutcome>> ApplyAsync(
        Actor actor,
        Guid proposalId,
        string projectKey,
        IReadOnlyList<NewItemDraft> drafts,
        IReadOnlyList<MemberAddition> addMembers,
        Guid? conversationId)
    {
        if (addMembers.Count > 0 && (await AddMembersAsync(actor, projectKey, addMembers)).Failure is { } addFailure)
        {
            return addFailure;
        }

        var run = new ApplyRun(actor, proposalId, projectKey, drafts, conversationId);
        for (var i = 0; i < drafts.Count; i++)
        {
            if (await CreateAndAttachAsync(run, i) is { } firstFailure)
            {
                return firstFailure;
            }
        }

        return new NewItemApplyOutcome(run.Keys, NewItemApplyReport.Of(drafts, run.Reasons, run.Unattached));
    }

    /// <summary>一次套用的進度；只在這個 applier 的一次呼叫裡用，依序寫入。</summary>
    private sealed record ApplyRun(Actor Actor, Guid ProposalId, string ProjectKey, IReadOnlyList<NewItemDraft> Drafts, Guid? ConversationId)
    {
        public string?[] Keys { get; } = new string?[Drafts.Count];

        public List<(int Index, string Reason)> Reasons { get; } = [];

        public List<(string ItemKey, NewItemAttachFailure Failure)> Unattached { get; } = [];

        public bool AnyCreated => Keys.Any(key => key is not null);
    }

    // 建立第 index 個並附它的檔案。只有第一個項目就被工作引擎明確拒絕時回傳失敗（呼叫的人退回待決定），其餘的問題記在 run 裡。
    private async Task<Failure?> CreateAndAttachAsync(ApplyRun run, int index)
    {
        var draft = run.Drafts[index];
        var parent = ParentOf(draft, run.Drafts, run.Keys);
        if (parent.Skip)
        {
            run.Reasons.Add((index, SkippedReason));
            return null;
        }

        var anyCreated = run.AnyCreated;
        var created = await CreateOneAsync(run.Actor, run.ProjectKey, draft, parent.Key, anyCreated);
        if (created.Failure is { } failure)
        {
            if (!anyCreated)
            {
                return failure;
            }

            run.Reasons.Add((index, failure.Message));
            return null;
        }

        var key = created.Value.Key;
        run.Keys[index] = key;
        await SaveKeysAsync(run.ProposalId, run.Keys);
        if (draft.Attachments is { Count: > 0 } files)
        {
            var failed = await attacher.AttachAsync(run.Actor, run.ConversationId, key, files, () => SaveKeysAsync(run.ProposalId, run.Keys));
            run.Unattached.AddRange(failed.Select(f => (key, f)));
        }

        return null;
    }

    // 成員的寫入是冪等的：加到一半失敗再按一次，已經加的會被當成已經是成員略過；此時還沒建任何項目，
    // 所以例外也轉成失敗，讓呼叫的人退回待決定，不會卡在「建立中」。
    private async Task<Result<Unit>> AddMembersAsync(Actor actor, string projectKey, IReadOnlyList<MemberAddition> addMembers)
    {
        try
        {
            return await AddMembersCoreAsync(actor, projectKey, addMembers);
        }
        catch (Exception exception) when (exception is not OutOfMemoryException)
        {
            // 只記例外的種類：訊息可能帶內部資訊。
            logger.LogError("套用新增項目的建議時加人丟了例外：{ExceptionType}", exception.GetType().Name);
            return new Failure(FailureKind.Invalid, AiErrorCodes.FieldInvalid, "發生未預期的錯誤。");
        }
    }

    private async Task<Result<Unit>> AddMembersCoreAsync(Actor actor, string projectKey, IReadOnlyList<MemberAddition> addMembers)
    {
        using var timeout = new CancellationTokenSource(CreateTimeout);
        var project = await projects.GetAsync(actor, projectKey, timeout.Token);
        if (project.Failure is { } notFound)
        {
            return notFound;
        }

        var current = project.Value.Members.Select(m => m.PersonId).ToHashSet();
        foreach (var addition in addMembers.Where(a => !current.Contains(a.PersonId)))
        {
            var added = await projects.SetMemberAsync(actor, projectKey, addition.PersonId, addition.Role, timeout.Token);
            if (added.Failure is { } failure)
            {
                return failure;
            }
        }

        return Unit.Value;
    }

    // 已經有項目建立之後，後面的項目丟例外不能讓整個請求變成 500、建議維持待決定（再按一次會重複建立）：
    // 當作那一個失敗，標成已套用並說明。第一個項目丟例外時照常丟出去：工作引擎可能已經寫入（例如逾時的取消），
    // 呼叫的人不會退回待決定，讀出來時過了時限就是已套用加說明。
    private async Task<Result<WorkItem>> CreateOneAsync(Actor actor, string projectKey, NewItemDraft draft, string? parentKey, bool somethingDone)
    {
        using var timeout = new CancellationTokenSource(CreateTimeout);
        try
        {
            return await items.CreateAsync(actor, projectKey, ToNewWorkItem(draft, parentKey), timeout.Token);
        }
        catch (Exception exception) when (somethingDone && exception is not OutOfMemoryException)
        {
            // 只記例外的種類：訊息可能帶內部資訊。
            logger.LogError("套用新增項目的建議時有一個項目丟了例外：{ExceptionType}", exception.GetType().Name);
            return new Failure(FailureKind.Invalid, AiErrorCodes.FieldInvalid, "發生未預期的錯誤。");
        }
    }

    private static (bool Skip, string? Key) ParentOf(NewItemDraft draft, IReadOnlyList<NewItemDraft> drafts, string?[] keys)
    {
        if (draft.ParentRef is not { } reference)
        {
            return (false, draft.ParentKey);
        }

        // 檢查時保證 parentRef 指到排在前面的項目；資料被改過、找不到時也當作上層沒建立成功。
        var index = drafts.ToList().FindIndex(d => d.Ref == reference);
        return index >= 0 && keys[index] is { } parentKey ? (false, parentKey) : (true, null);
    }

    // 失敗時重試一次；還是失敗就丟出去：項目已經建立了，呼叫的人不能退回待決定（記憶體裡的 anyCreated 才是依據，不讀資料庫）。
    private async Task SaveKeysAsync(Guid proposalId, IReadOnlyList<string?> keys)
    {
        try
        {
            await WriteKeysAsync(proposalId, keys);
        }
        catch (Exception exception) when (exception is not OutOfMemoryException)
        {
            logger.LogWarning("記下已建立的項目編號失敗，重試一次：{ExceptionType}", exception.GetType().Name);
            await WriteKeysAsync(proposalId, keys);
        }
    }

    private async Task WriteKeysAsync(Guid proposalId, IReadOnlyList<string?> keys)
    {
        var json = NewItemMapper.WriteKeys(keys);
        var now = time.GetUtcNow();
        await using var db = await contexts.CreateDbContextAsync(CancellationToken.None);
        await db.NewItemProposals.Where(p => p.Id == proposalId).ExecuteUpdateAsync(
            set => set.SetProperty(p => p.CreatedKeys, json).SetProperty(p => p.DecidedAt, now), CancellationToken.None);
    }

    private static NewWorkItem ToNewWorkItem(NewItemDraft draft, string? parentKey) => new()
    {
        Type = draft.Type,
        Title = draft.Title,
        Description = draft.Description,
        AssigneeId = draft.AssigneeId,
        Priority = draft.Priority is null ? Priority.None : Enum.Parse<Priority>(draft.Priority, ignoreCase: true),
        StartDate = ParseDate(draft.StartDate),
        DueDate = ParseDate(draft.DueDate),
        Estimate = draft.Estimate,
        ParentKey = parentKey,
        CycleId = draft.CycleId,
        MilestoneId = draft.MilestoneId,
        Fields = draft.Fields,
    };

    private static DateOnly? ParseDate(string? text) =>
        text is null ? null : DateOnly.ParseExact(text, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
}
