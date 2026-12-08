using Microsoft.Extensions.DependencyInjection;
using Kumi.Abstractions;

namespace Kumi.Work.Tests.Items;

/// <summary>
/// 「目前的週期」篩選（專案清單與跨專案清單）：每個專案今天落在哪一個週期，今天依組織時區。
/// 組織在 UTC+14：測試時鐘撥到 UTC 的 11-02 13:00，組織那邊已經是 11-03 03:00，兩邊的日期差一天。
/// </summary>
[TestFixture]
public sealed class CurrentCycleFilterTests
{
    private static readonly DateOnly OrganizationToday = new(2026, 11, 3);

    private WorkTestHost _host = null!;

    [OneTimeSetUp]
    public async Task StartAsync()
    {
        var zone = TimeZoneInfo.CreateCustomTimeZone("test-utc+14", TimeSpan.FromHours(14), "UTC+14", "UTC+14");
        _host = await WorkTestHost.StartAsync(services => services.AddSingleton<IOrganizationClock>(new FixedOrganizationClock(zone)));
        _host.Clock.Advance(TimeSpan.FromHours(4));
    }

    [OneTimeTearDown]
    public async Task StopAsync() => await _host.DisposeAsync();

    [Test]
    public async Task ListAsync_OnlyCurrentCycle_KeepsItemsInTodaysCycleOfTheOrganizationTimeZone()
    {
        // Arrange：昨天（組織的昨天，也是 UTC 的今天）結束的週期不算，今天開始的才算。
        var world = await WorldAsync();

        // Act
        var page = await ListAsync(world.Scenario.Admin, "WEB", new WorkItemQuery { OnlyCurrentCycle = true });

        // Assert
        Assert.That(page.Items.Select(i => i.Key), Is.EqualTo(new[] { world.WebCurrent.Key }));
    }

    [Test]
    public async Task ListAcrossProjectsAsync_OnlyCurrentCycle_EachProjectUsesItsOwnCurrentCycle()
    {
        // Arrange：WEB 的週期今天開始、APP 的今天結束（兩端都算），OLD 今天不在任何週期裡。
        var world = await WorldAsync();

        // Act
        var page = await AcrossAsync(world.Scenario.Admin, new WorkItemQuery { OnlyCurrentCycle = true });

        // Assert
        Assert.That(page.Items.Select(i => i.Key), Is.EqualTo(new[] { world.WebCurrent.Key, world.AppCurrent.Key }));
    }

    [Test]
    public async Task ListAcrossProjectsAsync_OnlyCurrentCycle_ProjectWithoutCurrentCycleHasNoMatchingItems()
    {
        // Arrange
        var world = await WorldAsync();

        // Act
        var page = await AcrossAsync(world.Scenario.Admin, new CrossProjectScope(["OLD"]), new WorkItemQuery { OnlyCurrentCycle = true });

        // Assert
        Assert.That(page.Items, Is.Empty);
    }

    [Test]
    public async Task ListAcrossProjectsAsync_OnlyCurrentCycle_PagesStayCorrectAndCursorsContinue()
    {
        // Arrange
        var world = await WorldAsync();
        var query = new WorkItemQuery { OnlyCurrentCycle = true, Limit = 1 };

        // Act
        var first = await AcrossAsync(world.Scenario.Admin, query);
        var second = await AcrossAsync(world.Scenario.Admin, query with { Cursor = first.NextCursor });

        // Assert
        Assert.That(first.Items.Select(i => i.Key), Is.EqualTo(new[] { world.WebCurrent.Key }));
        Assert.That(first.NextCursor, Is.Not.Null);
        Assert.That(second.Items.Select(i => i.Key), Is.EqualTo(new[] { world.AppCurrent.Key }));
        Assert.That(second.NextCursor, Is.Null);
    }

    [Test]
    public async Task ListAsync_OnlyCurrentCycleWithOtherConditions_AreCombined()
    {
        // Arrange
        var world = await WorldAsync();

        // Act
        var none = await ListAsync(world.Scenario.Admin, "WEB", new WorkItemQuery { OnlyCurrentCycle = true, Search = "不存在的字" });
        var found = await ListAsync(world.Scenario.Admin, "WEB", new WorkItemQuery { OnlyCurrentCycle = true, Search = "目前" });

        // Assert
        Assert.That(none.Items, Is.Empty);
        Assert.That(found.Items.Select(i => i.Key), Is.EqualTo(new[] { world.WebCurrent.Key }));
    }

    [Test]
    public async Task ListAsync_OnlyCurrentCycleWithCycleId_IsQueryInvalidAtCycle()
    {
        // Arrange
        var world = await WorldAsync();

        // Act
        var project = await _host.Items.ListAsync(
            world.Scenario.Admin, "WEB", new WorkItemQuery { OnlyCurrentCycle = true, CycleId = Guid.NewGuid() }, CancellationToken.None);
        var across = await _host.Items.ListAcrossProjectsAsync(
            world.Scenario.Admin, CrossProjectScope.All, new WorkItemQuery { OnlyCurrentCycle = true, CycleId = Guid.NewGuid() }, CancellationToken.None);

        // Assert
        ItemAssert.Invalid(project, WorkErrorCodes.QueryInvalid, "cycle");
        ItemAssert.Invalid(across, WorkErrorCodes.QueryInvalid, "cycle");
    }

    [Test]
    public async Task ListAsync_OnlyCurrentCycleWithOnlyWithoutCycle_IsQueryInvalidAtCycle()
    {
        // Arrange
        var world = await WorldAsync();

        // Act
        var result = await _host.Items.ListAsync(
            world.Scenario.Admin, "WEB", new WorkItemQuery { OnlyCurrentCycle = true, OnlyWithoutCycle = true }, CancellationToken.None);

        // Assert
        ItemAssert.Invalid(result, WorkErrorCodes.QueryInvalid, "cycle");
    }

    [Test]
    public async Task ListAcrossProjectsAsync_OnlyCurrentCycle_OwnOnlyMemberSeesOnlyOwnItems()
    {
        // Arrange：執行者只看得到指派給自己的，即使別人的項目也在目前的週期裡。
        var world = await WorldAsync();
        var contributor = await world.Scenario.MemberAsync("WEB", "contributor");
        var mine = await world.Scenario.CreateItemAsync(
            "WEB", new NewWorkItem { Type = "task", Title = "我的", CycleId = world.WebCycleId, AssigneeId = contributor.PersonId });

        // Act
        var page = await AcrossAsync(contributor, new WorkItemQuery { OnlyCurrentCycle = true });
        var project = await ListAsync(contributor, "WEB", new WorkItemQuery { OnlyCurrentCycle = true });

        // Assert
        Assert.That(page.Items.Select(i => i.Key), Is.EqualTo(new[] { mine.Key }));
        Assert.That(project.Items.Select(i => i.Key), Is.EqualTo(new[] { mine.Key }));
    }

    private sealed record World(Scenario Scenario, WorkItem WebCurrent, WorkItem AppCurrent, Guid WebCycleId);

    private async Task<World> WorldAsync()
    {
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("WEB");
        _host.Clock.Advance(TimeSpan.FromSeconds(1));
        await scenario.CreateProjectAsync("APP");
        _host.Clock.Advance(TimeSpan.FromSeconds(1));
        await scenario.CreateProjectAsync("OLD");

        var past = await CycleAsync(scenario, "WEB", "過去", OrganizationToday.AddDays(-14), OrganizationToday.AddDays(-1));
        var webCycle = (await CycleAsync(scenario, "WEB", "目前", OrganizationToday, OrganizationToday.AddDays(6))).Id;
        var appCycle = await CycleAsync(scenario, "APP", "目前", OrganizationToday.AddDays(-6), OrganizationToday);
        var future = await CycleAsync(scenario, "OLD", "未來", OrganizationToday.AddDays(1), OrganizationToday.AddDays(7));

        var webCurrent = await ItemAsync(scenario, "WEB", "目前的任務", webCycle);
        await ItemAsync(scenario, "WEB", "過去的任務", past.Id);
        await ItemAsync(scenario, "WEB", "沒有週期", null);
        var appCurrent = await ItemAsync(scenario, "APP", "目前的任務", appCycle.Id);
        await ItemAsync(scenario, "OLD", "未來的任務", future.Id);
        await ItemAsync(scenario, "OLD", "沒有週期", null);
        return new World(scenario, webCurrent, appCurrent, webCycle);
    }

    private async Task<Cycle> CycleAsync(Scenario scenario, string project, string name, DateOnly start, DateOnly end)
    {
        var result = await _host.Planning.CreateCycleAsync(scenario.Admin, project, new CycleDraft(name, start, end), CancellationToken.None);
        Assert.That(result.Succeeded, Is.True, () => result.Failure!.Message);
        return result.Value;
    }

    private static Task<WorkItem> ItemAsync(Scenario scenario, string project, string title, Guid? cycleId) =>
        scenario.CreateItemAsync(project, new NewWorkItem { Type = "task", Title = title, CycleId = cycleId });

    private async Task<WorkItemPage> ListAsync(Actor actor, string project, WorkItemQuery query)
    {
        var result = await _host.Items.ListAsync(actor, project, query, CancellationToken.None);
        Assert.That(result.Succeeded, Is.True, () => result.Failure!.Message);
        return result.Value;
    }

    private Task<WorkItemPage> AcrossAsync(Actor actor, WorkItemQuery query) => AcrossAsync(actor, CrossProjectScope.All, query);

    private async Task<WorkItemPage> AcrossAsync(Actor actor, CrossProjectScope scope, WorkItemQuery query)
    {
        var result = await _host.Items.ListAcrossProjectsAsync(actor, scope, query, CancellationToken.None);
        Assert.That(result.Succeeded, Is.True, () => result.Failure!.Message);
        return result.Value;
    }
}
