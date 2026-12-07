using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Kumi.Abstractions;
using Kumi.Identity;
using Kumi.Knowledge;
using Kumi.Work;
using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;

namespace Kumi.Ai.Actions.Sites;

/// <summary>
/// 網站清單的動作建議（internal/HANDOFF-sites-2.md 2.2）：建立、修改、封存、取消封存，與專案、項目的連結和取消連結。
/// 建立時照使用者的權限與現況檢查（<see cref="SitePlanner"/>）；套用時依序以使用者自己的身分呼叫網站服務，一步一步做。
/// 服務向容器現要：沒有知識庫模組的測試主機也能建好處理器。
/// </summary>
internal sealed class SiteActionHandler(IServiceProvider services) : IActionProposalHandler
{
    private const string GuestMessage = "訪客與已經不在組織的人不能使用網站清單。請找組織的成員，不要叫使用者自己手動做。";

    // 處理器是 Scoped：一次套用的所有步驟在同一個範圍裡，前面 create 真的建出來的編號留在這裡，後面用 siteRef 的步驟讀；
    // 鍵是（整份狀態的雜湊、ref），不同建議不會互相蓋到。同一次套用共用一個處理器，找不到就是前面那一步沒成功。
    private readonly ConcurrentDictionary<string, long> _createdNumbers = new(StringComparer.Ordinal);

    public string Kind => ActionKinds.Sites;

    public async Task<Result<PreparedAction>> PrepareAsync(ActionContext context, JsonElement payload, CancellationToken cancellationToken)
    {
        var issues = new List<FailureDetail>();
        var read = SiteChangeReader.Read(payload, issues);
        if (issues.Count > 0)
        {
            return Invalid(issues, forbidden: false);
        }

        var people = services.GetRequiredService<IPeopleDirectory>();
        var found = await people.FindManyAsync(context.Actor.OrganizationId, [context.Actor.PersonId], cancellationToken);
        if (!found.TryGetValue(context.Actor.PersonId, out var me) || me.Role == OrganizationRole.Guest)
        {
            return new Failure(FailureKind.Forbidden, AiErrorCodes.Forbidden, GuestMessage);
        }

        var planner = new SitePlanner(new SiteLookup(
            services.GetRequiredService<ISiteService>(), services.GetRequiredService<IWorkAccessQueries>(), context.Actor));
        var planned = new List<PlannedSiteChange>(read.Count);
        for (var i = 0; i < read.Count; i++)
        {
            if (await planner.PlanAsync(read[i]!, i, cancellationToken) is { } change)
            {
                planned.Add(change);
            }
        }

        if (planner.Issues.Count > 0)
        {
            return Invalid(planner.Issues, planner.HasForbidden);
        }

        var state = JsonSerializer.SerializeToElement(planned.Select(p => p.Change).ToList(), SiteChange.Json);
        return new PreparedAction("建議調整網站", planned.Select(p => p.Step).ToList(), state, []);
    }

    public async Task<ActionStepResult> ApplyStepAsync(
        ActionContext context, JsonElement state, int index, IReadOnlyDictionary<string, string> inputs, CancellationToken cancellationToken)
    {
        var change = (state.Deserialize<List<SiteChange>>(SiteChange.Json) ?? [])[index];
        var sites = services.GetRequiredService<ISiteService>();
        var stateKey = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(state.GetRawText())));
        if (change.Action == SiteActions.Create)
        {
            return await CreateAsync(sites, context.Actor, change, stateKey, cancellationToken);
        }

        var resolved = ResolveNumber(change, stateKey);
        if (resolved.Failure is { } skipped)
        {
            return ActionStepResult.Failed(skipped);
        }

        var number = resolved.Value;
        var actor = context.Actor;
        var result = change.Action switch
        {
            SiteActions.Update => await sites.UpdateAsync(actor, number, ToPatch(change), cancellationToken),
            SiteActions.Archive => await sites.SetArchivedAsync(actor, number, true, cancellationToken),
            SiteActions.Unarchive => await sites.SetArchivedAsync(actor, number, false, cancellationToken),
            SiteActions.LinkProject => await sites.LinkProjectAsync(actor, number, change.ProjectKey!, cancellationToken),
            SiteActions.UnlinkProject => await sites.UnlinkProjectAsync(actor, number, change.ProjectKey!, cancellationToken),
            SiteActions.LinkItem => await sites.LinkItemAsync(actor, number, change.ItemKey!, cancellationToken),
            _ => await sites.UnlinkItemAsync(actor, number, change.ItemKey!, cancellationToken),
        };
        return result.Failure is { } failure ? ActionStepResult.Failed(ForCard(failure)) : ActionStepResult.Done($"/sites/{number}");
    }

    private async Task<ActionStepResult> CreateAsync(ISiteService sites, Actor actor, SiteChange change, string stateKey, CancellationToken cancellationToken)
    {
        var created = await sites.CreateAsync(actor, new NewSite(change.Name!, change.Url, change.Description), cancellationToken);
        if (created.Failure is { } failure)
        {
            return ActionStepResult.Failed(failure);
        }

        var number = created.Value.Site.Number;
        if (change.Ref is not null)
        {
            _createdNumbers[$"{stateKey}|{change.Ref}"] = number;
        }

        return ActionStepResult.Done($"/sites/{number}");
    }

    /// <summary>既有網站直接用編號；用 siteRef 的換成前面 create 真的建出來的編號，那一步沒成功就跳過這一步。</summary>
    private Result<long> ResolveNumber(SiteChange change, string stateKey)
    {
        if (change.Site is { } number)
        {
            return number;
        }

        if (_createdNumbers.TryGetValue($"{stateKey}|{change.SiteRef}", out var made))
        {
            return made;
        }

        // 不用名稱退回去找：前面的 create 因為同名失敗時，同名的是別人的網站，後面的步驟不能作用到它身上。
        return new Failure(FailureKind.Conflict, AiErrorCodes.FieldInvalid, $"前面新增的網站（ref「{change.SiteRef}」）沒有建立成功，這一步跳過。");
    }

    private static SitePatch ToPatch(SiteChange change)
    {
        var patch = new SitePatch { ExpectedDescriptionRevision = change.Description is null ? null : change.DescriptionRevision };
        if (change.Name is { } name)
        {
            patch = patch with { Name = name };
        }

        if (change.Url is { } url)
        {
            patch = patch with { Url = url };
        }

        return change.Description is { } description ? patch with { Description = description } : patch;
    }

    // 網站說明的衝突訊息是寫給網頁編輯器的：卡片上再按一次只會再被擋，改成告訴使用者下一步。
    private static Failure ForCard(Failure failure) => failure.Code == KnowledgeErrorCodes.SiteDescriptionConflict
        ? failure with { Message = "這個網站的說明在建議提出之後被別人改過，這次沒有套用（不會蓋掉別人改的）。請助理重新讀這個網站再提一次。" }
        : failure;

    private static Failure Invalid(IReadOnlyList<FailureDetail> issues, bool forbidden) =>
        forbidden
            ? new Failure(FailureKind.Forbidden, AiErrorCodes.Forbidden, "網站建議裡有你沒有權限做的事，沒有建立。") { Details = issues }
            : new Failure(FailureKind.Invalid, AiErrorCodes.FieldInvalid, "網站建議不合規定，沒有建立。") { Details = issues };
}
