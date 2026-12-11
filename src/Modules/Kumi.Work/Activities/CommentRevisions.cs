using Microsoft.EntityFrameworkCore;
using Kumi.Abstractions;
using Kumi.Work.Common;
using Kumi.Work.Persistence;

namespace Kumi.Work.Activities;

/// <summary>留言的舊版本。一般編輯與歷史同步的編輯共用同一份規則，版本的數量上限與編號不會兩邊各算各的。</summary>
internal static class CommentRevisions
{
    /// <summary>
    /// 把現在的內容存成舊版本（只加進變更追蹤，不儲存）。現在的版本不在版本表裡，所以舊版本的數量加一才是現在的版本號；
    /// 現在是第 <see cref="WorkRules.MaxCommentRevisions"/> 版就不能再改。
    /// </summary>
    public static async Task<Failure?> KeepAsync(
        WorkDbContext db, TimeProvider time, ItemActivityEntity row, string previous, CancellationToken cancellationToken)
    {
        var revisionCount = await db.CommentRevisions.CountAsync(
            r => r.OrganizationId == row.OrganizationId && r.CommentId == row.Id, cancellationToken);
        if (revisionCount >= WorkRules.MaxCommentRevisions - 1)
        {
            return new Failure(FailureKind.Conflict, WorkErrorCodes.CommentTooManyEdits, "這則留言已經改過太多次，請另外留一則。");
        }

        db.CommentRevisions.Add(new CommentRevisionEntity
        {
            Id = WorkClock.NewId(time),
            OrganizationId = row.OrganizationId,
            ItemId = row.ItemId,
            CommentId = row.Id,
            Number = revisionCount + 1,
            Body = previous,
            WrittenAt = row.EditedAt ?? row.At,
        });
        return null;
    }
}
