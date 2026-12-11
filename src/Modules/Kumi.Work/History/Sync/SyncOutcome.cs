using Kumi.Abstractions;

namespace Kumi.Work.History.Sync;

internal enum SyncOutcomeKind
{
    /// <summary>這一筆做了。</summary>
    Done,

    /// <summary>和現在一樣（改的）或已經刪除（刪的）：什麼都沒寫。</summary>
    Same,
    Skipped,
    Failed,
}

/// <summary>一筆的處理結果。四種同步共用，各自把它放進自己的結果清單。</summary>
/// <typeparam name="TDone">做了的那一筆回報什麼。</typeparam>
/// <typeparam name="TSame">一樣或已經刪除的那一筆回報什麼。</typeparam>
internal sealed record SyncOutcome<TDone, TSame>(
    SyncOutcomeKind Kind, TDone? Done = default, TSame? Same = default, string? SkipReason = null, IReadOnlyList<FailureDetail>? Problems = null)
{
    public static SyncOutcome<TDone, TSame> Applied(TDone done) => new(SyncOutcomeKind.Done, Done: done);

    public static SyncOutcome<TDone, TSame> Unchanged(TSame same) => new(SyncOutcomeKind.Same, Same: same);

    public static SyncOutcome<TDone, TSame> Skip(string reason) => new(SyncOutcomeKind.Skipped, SkipReason: reason);

    public static SyncOutcome<TDone, TSame> Fail(IReadOnlyList<FailureDetail> problems) => new(SyncOutcomeKind.Failed, Problems: problems);
}

/// <summary>一批的結果清單：照請求的順序收每一筆。</summary>
internal sealed class SyncBatch<TDone, TSame>
{
    private readonly List<TDone> _done = [];
    private readonly List<TSame> _same = [];
    private readonly List<HistorySkip> _skipped = [];
    private readonly List<HistoryRowFailure> _failed = [];

    public IReadOnlyList<TDone> Done => _done;

    public IReadOnlyList<TSame> Same => _same;

    public IReadOnlyList<HistorySkip> Skipped => _skipped;

    public IReadOnlyList<HistoryRowFailure> Failed => _failed;

    public void Add(string? externalId, SyncOutcome<TDone, TSame> outcome)
    {
        switch (outcome.Kind)
        {
            case SyncOutcomeKind.Done:
                _done.Add(outcome.Done!);
                break;
            case SyncOutcomeKind.Same:
                _same.Add(outcome.Same!);
                break;
            case SyncOutcomeKind.Skipped:
                _skipped.Add(new HistorySkip(externalId ?? string.Empty, outcome.SkipReason!));
                break;
            default:
                _failed.Add(new HistoryRowFailure(externalId ?? string.Empty, outcome.Problems!));
                break;
        }
    }
}
