using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Kumi.Abstractions;
using Kumi.Ai.Actions;
using Kumi.Ai.Actions.Sites;
using Kumi.Ai.Tests.Actions.People;
using Kumi.Identity;
using Kumi.Knowledge;
using Kumi.Work;

namespace Kumi.Ai.Tests.Actions.Sites;

/// <summary>網站動作建議的測試共用：每個測試自己組處理器與假服務（不碰共用的測試主機）。</summary>
public abstract class SiteActionTestBase
{
    private protected RecordingSites Sites { get; private set; } = null!;

    private protected FakeSiteWork Work { get; private set; } = null!;

    private protected RecordingPeople People { get; private set; } = null!;

    private protected Actor Me { get; private set; } = null!;

    private SiteActionHandler _handler = null!;

    [SetUp]
    public void CreateHandler()
    {
        Sites = new RecordingSites();
        Work = new FakeSiteWork();
        People = new RecordingPeople();
        var meId = People.Add("example 成員", OrganizationRole.Member);
        Me = new Actor(Guid.NewGuid(), meId, IsOrganizationAdmin: false);
        _handler = new SiteActionHandler(
            new ServiceCollection()
                .AddSingleton<ISiteService>(Sites)
                .AddSingleton<IWorkAccessQueries>(Work)
                .AddSingleton<IPeopleDirectory>(People)
                .BuildServiceProvider());
    }

    private protected Task<Result<PreparedAction>> PrepareAsync(params object[] changes) => PrepareAsAsync(Me, changes);

    private protected Task<Result<PreparedAction>> PrepareAsAsync(Actor actor, params object[] changes) =>
        _handler.PrepareAsync(new ActionContext(actor, null, null), JsonSerializer.SerializeToElement(new { changes }), CancellationToken.None);

    private protected async Task<PreparedAction> PrepareOkAsync(params object[] changes)
    {
        var result = await PrepareAsync(changes);
        Assert.That(result.Failure, Is.Null, () => Describe(result.Failure!));
        return result.Value;
    }

    private protected async Task<Failure> PrepareFailAsync(params object[] changes)
    {
        var result = await PrepareAsync(changes);
        Assert.That(result.Failure, Is.Not.Null);
        return result.Failure!;
    }

    private protected Task<ActionStepResult> ApplyAsync(PreparedAction prepared, int index) =>
        _handler.ApplyStepAsync(new ActionContext(Me, null, null), prepared.State, index, new Dictionary<string, string>(), CancellationToken.None);

    private protected static string Describe(Failure failure) => failure.Message + "；" + string.Join("；", failure.Details.Select(d => $"{d.Path}:{d.Message}"));
}
