using PmTool.Abstractions;
using PmTool.Blueprint;
using PmTool.Blueprint.Model;
using PmTool.Blueprint.Planning;
using PmTool.Work.Access;
using PmTool.Work.Blueprints;
using PmTool.Work.Persistence;
using static PmTool.Work.Common.TextRules;

namespace PmTool.Work.ChangeSets;

/// <summary>
/// 匯入藍圖檔時替檔案補上不影響資料的指示：計畫規則要求拿掉的狀態與欄位一定要有搬移與刪除的指示，
/// 就算底下沒有任何項目也一樣；網頁匯入只能選檔、補不了，結構不同的藍圖就幾乎匯不進去。
/// 沒有項目停在那個狀態、沒有項目有那個欄位的值時，指示什麼都不會動到，由這裡補；否則照舊要檔案自己寫明。
/// 「有沒有項目」的算法和變更集的資料影響是同一份（<see cref="ImpactEvaluator"/>）。
/// </summary>
internal static class ImportMigrationFiller
{
    private const string MoveStatesPath = "/migrations/moveStates";
    private const string DropFieldsPath = "/migrations/dropFields";

    /// <returns>補好指示的請求；有項目或值會被動到的部分在 <see cref="FillResult.Blocked"/>。</returns>
    public static async Task<FillResult> FillAsync(
        WorkDbContext db, ProjectAccess access, ChangeSetRequest request, CancellationToken cancellationToken)
    {
        var current = access.Schema.Blueprint;
        var scope = new MigrationScope(access.Project, access.Schema, ProjectSchema.From(request.Blueprint), []);
        var hints = request.Migrations ?? new MigrationHints();
        var blocked = new List<FailureDetail>();

        var moves = new List<StateMove>();
        foreach (var required in RequiredMoves(current, request.Blueprint, hints))
        {
            var count = await ImpactEvaluator.CountInStateAsync(db, scope, required.Workflow, required.From, cancellationToken);
            if (count == 0)
            {
                moves.Add(new StateMove { Workflow = required.Workflow, From = required.From, To = required.To });
                continue;
            }

            blocked.Add(new FailureDetail(
                IssueCodes.PlanStateMoveRequired,
                MoveStatesPath,
                $"流程{Quote(required.WorkflowName)}的狀態{Quote(required.FromName)}不在新藍圖裡了，但還有 {count} 個項目停在這個狀態；"
                + "請在檔案的 migrations.moveStates 寫明它們要搬去哪個狀態，或先在專案設定頁把這些項目處理掉再匯入。"));
        }

        var drops = new List<string>();
        foreach (var field in RemovedFields(current, request.Blueprint, hints))
        {
            var count = await ImpactEvaluator.CountWithValueAsync(db, scope, field.Key, cancellationToken);
            if (count == 0)
            {
                drops.Add(field.Key);
                continue;
            }

            blocked.Add(new FailureDetail(
                IssueCodes.PlanFieldDropRequired,
                DropFieldsPath,
                $"欄位{Quote(field.Name)}不在新藍圖裡了，但有 {count} 個項目有它的值；"
                + "確定這些值可以封存的話，請在檔案的 migrations.dropFields 列出它。"));
        }

        var filled = request with
        {
            Migrations = hints with { MoveStates = [.. hints.MoveStates, .. moves], DropFields = [.. hints.DropFields, .. drops] },
        };
        return new FillResult(filled, blocked);
    }

    /// <summary>計畫要求的搬移（見 StateMoveRules）：新藍圖的類型原本用的流程裡有、新的流程沒有的狀態，檔案沒寫到的。</summary>
    private static IEnumerable<RequiredMove> RequiredMoves(ProjectBlueprint current, ProjectBlueprint next, MigrationHints hints)
    {
        var written = hints.MoveStates.Select(move => (move.Workflow, move.From)).ToHashSet();
        var seen = new HashSet<(string Workflow, string From)>();
        foreach (var type in next.ItemTypes)
        {
            var before = current.ItemTypes.FirstOrDefault(t => t.Key == type.Key) is { } currentType
                ? current.Workflows.FirstOrDefault(w => w.Key == currentType.Workflow)
                : null;
            var after = next.Workflows.FirstOrDefault(w => w.Key == type.Workflow);
            if (before is null || after is null)
            {
                continue;
            }

            var remaining = after.States.Select(state => state.Key).ToHashSet(StringComparer.Ordinal);
            foreach (var state in before.States.Where(
                state => !remaining.Contains(state.Key) && !written.Contains((type.Workflow, state.Key)) && seen.Add((type.Workflow, state.Key))))
            {
                yield return new RequiredMove(type.Workflow, after.Name, state.Key, state.Name, after.States[0].Key);
            }
        }
    }

    private static IEnumerable<FieldDefinition> RemovedFields(ProjectBlueprint current, ProjectBlueprint next, MigrationHints hints)
    {
        var remaining = next.Fields.Select(field => field.Key).ToHashSet(StringComparer.Ordinal);
        var written = hints.DropFields.ToHashSet(StringComparer.Ordinal);
        return current.Fields
            .Where(field => !remaining.Contains(field.Key) && !written.Contains(field.Key))
            .DistinctBy(field => field.Key);
    }

    private sealed record RequiredMove(string Workflow, string WorkflowName, string From, string FromName, string To);
}

/// <param name="Request">補好指示的請求。</param>
/// <param name="Blocked">不能自動補的原因：有項目停在被拿掉的狀態、有項目有被拿掉的欄位的值。</param>
internal sealed record FillResult(ChangeSetRequest Request, IReadOnlyList<FailureDetail> Blocked);
