using Kumi.Abstractions;
using Kumi.Work.Access;
using Kumi.Work.Items;
using Kumi.Work.Persistence;

namespace Kumi.Work.History.Sync;

/// <summary>同步每一筆的署名：做這件事的人要是專案成員（任何角色，停用的也可以），時間要在合理的範圍。</summary>
internal static class SyncSignature
{
    /// <returns>問題（路徑已經是 &lt;集合&gt;/&lt;索引&gt;/&lt;欄位&gt;）；沒有問題是空的。</returns>
    public static async Task<IReadOnlyList<FailureDetail>> ProblemsAsync(
        WorkDbContext db,
        ProjectAccess access,
        string collection,
        int index,
        Guid person,
        string field,
        string personName,
        DateTimeOffset at,
        TimeProvider time,
        CancellationToken cancellationToken)
    {
        List<FailureDetail> problems = [];
        if (HistoryRules.TimeProblem(at, time) is { } timeProblem)
        {
            problems.Add(HistoryRules.Problem(collection, index, "at", timeProblem));
        }

        var members = await MemberRules.CheckAsync(db, access, [new PersonReference(field, personName, person)], cancellationToken);
        problems.AddRange(members.Select(d => d with { Path = $"{collection}/{index}/{d.Path}" }));
        return problems;
    }
}
