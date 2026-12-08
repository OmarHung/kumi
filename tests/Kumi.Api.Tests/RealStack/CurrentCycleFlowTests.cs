using System.Net;
using System.Text.Json.Nodes;
using Kumi.Api.Tests.Support;

namespace Kumi.Api.Tests.RealStack;

/// <summary>整個堆疊（真的資料庫）上 <c>cycle=current</c> 的跨專案清單與專案清單，以及「我的工作」的檢視存週期、里程碑。</summary>
[TestFixture]
public sealed class CurrentCycleFlowTests : RealStackTestBase
{
    private const string ViewsRoute = "/v1/my-work/saved-views";

    [Test]
    public async Task Items_CycleCurrent_KeepsOnlyItemsInEachProjectsCurrentCycle_AndTheViewStoresIt()
    {
        // Arrange：週期涵蓋前後兩天，不管組織的時區今天是哪一天都包得到；另一個週期在很久以前。
        using var owner = await SignInAsOwnerAsync();
        await RealStackSteps.CreateProjectAsync(owner.Client, "XPK", "simple_tasks");
        await RealStackSteps.CreateProjectAsync(owner.Client, "XPL", "simple_tasks");
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var now = await CreateCycleAsync(owner, "XPK", "目前", today.AddDays(-2), today.AddDays(2));
        var old = await CreateCycleAsync(owner, "XPK", "很久以前", new DateOnly(2020, 1, 1), new DateOnly(2020, 1, 14));
        await CreateTaskAsync(owner, "XPK", "目前的任務", now);
        await CreateTaskAsync(owner, "XPK", "過去的任務", old);
        await CreateTaskAsync(owner, "XPL", "沒有週期的任務");

        // Act
        var across = await RealStackSteps.GetAsync(owner.Client, "/v1/items?project=XPK&project=XPL&cycle=current");
        var inProject = await RealStackSteps.GetAsync(owner.Client, "/v1/projects/XPK/items?cycle=current");
        using var view = await owner.Client.PostAsync(
            ViewsRoute, ApiRequests.Json(Body("規劃", "table", new { cycle = "current", milestone = "none" })));
        var created = await ApiRequests.AssertSuccessEnvelopeAsync(view, HttpStatusCode.Created);
        var listed = await RealStackSteps.GetAsync(owner.Client, ViewsRoute);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(Keys(across), Is.EqualTo(new[] { "XPK-1" }));
            Assert.That(Keys(inProject), Is.EqualTo(new[] { "XPK-1" }));
            Assert.That(created!["query"]!["cycle"]!.GetValue<string>(), Is.EqualTo("current"));
            Assert.That(listed[0]!["query"]!["milestone"]!.GetValue<string>(), Is.EqualTo("none"));
        }
    }

    private static async Task CreateTaskAsync(SignedInClient client, string projectKey, string title, Guid? cycleId = null)
    {
        using var response = await client.Client.PostAsync(
            $"/v1/projects/{projectKey}/items", ApiRequests.Json(new { type = "task", title, cycleId }));
        await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.Created);
    }

    private static async Task<Guid> CreateCycleAsync(SignedInClient client, string projectKey, string name, DateOnly start, DateOnly end)
    {
        using var response = await client.Client.PostAsync(
            $"/v1/projects/{projectKey}/cycles",
            ApiRequests.Json(new { name, startDate = start.ToString("yyyy-MM-dd"), endDate = end.ToString("yyyy-MM-dd") }));
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.Created);
        return data!["id"]!.GetValue<Guid>();
    }

    private static object Body(string name, string layout, object query) => new { name, layout, query };

    private static string[] Keys(JsonNode? page) =>
        [.. page!["items"]!.AsArray().Select(i => i!["key"]!.GetValue<string>())];
}
