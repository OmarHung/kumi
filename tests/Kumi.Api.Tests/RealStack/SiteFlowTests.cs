using System.Net;
using Kumi.Api.Tests.Support;
using Kumi.Knowledge;
using Kumi.Work;

namespace Kumi.Api.Tests.RealStack;

/// <summary>
/// 網站清單的端到端（真的工作引擎與資料庫）：連結的權限、只看自己項目的人只看到自己的、看不到的專案與項目不列、
/// 刪除的項目不列、封存的專案照樣列。
/// </summary>
[TestFixture]
public sealed class SiteFlowTests : RealStackTestBase
{
    [Test]
    public async Task Sites_LinksFollowProjectAndItemPermissions_AndEveryReadIsScopedToWhatTheCallerSees()
    {
        // Arrange
        using var owner = await SignInAsOwnerAsync();
        await RealStackSteps.CreateProjectAsync(owner.Client, "SITEA", "simple_tasks");
        await RealStackSteps.CreateProjectAsync(owner.Client, "SITEB", "simple_tasks");
        using var editor = await AddMemberAsync(owner, "SITEA", "editor", "Editor Example", RealStackSteps.UniqueEmail("site-editor"));
        using var viewer = await AddMemberAsync(owner, "SITEA", "viewer", "Viewer Example", RealStackSteps.UniqueEmail("site-viewer"));
        using var contributor = await AddMemberAsync(owner, "SITEA", "contributor", "Contributor Example", RealStackSteps.UniqueEmail("site-own"));
        var others = await RealStackSteps.CreateItemAsync(owner.Client, "SITEA", new { type = "task", title = "別人的項目" });
        var own = await RealStackSteps.CreateItemAsync(contributor.Client, "SITEA", new { type = "task", title = "自己的項目" });
        var hidden = await RealStackSteps.CreateItemAsync(owner.Client, "SITEB", new { type = "task", title = "看不到的專案" });
        var site = await CreateSiteAsync(owner.Client, "Example 官網");
        var route = $"/v1/sites/{site["number"]}";

        // Act
        await LinkAsync(owner.Client, route, "projects", new { projectKey = "SITEA" });
        await LinkAsync(owner.Client, route, "projects", new { projectKey = "SITEB" });
        await LinkAsync(owner.Client, route, "items", new { itemKey = others["key"]!.GetValue<string>() });
        await LinkAsync(owner.Client, route, "items", new { itemKey = own["key"]!.GetValue<string>() });
        await LinkAsync(owner.Client, route, "items", new { itemKey = hidden["key"]!.GetValue<string>() });
        using var viewerLink = await viewer.Client.PostAsync($"{route}/items", ApiRequests.Json(new { itemKey = others["key"]!.GetValue<string>() }));
        using var viewerProject = await viewer.Client.PostAsync($"{route}/projects", ApiRequests.Json(new { projectKey = "SITEA" }));
        using var contributorProject = await contributor.Client.PostAsync($"{route}/projects", ApiRequests.Json(new { projectKey = "SITEB" }));
        var asOwner = await RealStackSteps.GetAsync(owner.Client, route);
        var asViewer = await RealStackSteps.GetAsync(viewer.Client, route);
        var asContributor = await RealStackSteps.GetAsync(contributor.Client, route);
        var asEditor = await RealStackSteps.GetAsync(editor.Client, route);
        var listedForContributor = await RealStackSteps.GetAsync(contributor.Client, "/v1/sites");
        using var projectSitesForContributor = await contributor.Client.GetAsync("/v1/projects/SITEB/sites");
        var itemSites = await RealStackSteps.GetAsync(owner.Client, $"/v1/items/{others["key"]!.GetValue<string>()}/sites");
        using var hiddenItemSites = await contributor.Client.GetAsync($"/v1/items/{others["key"]!.GetValue<string>()}/sites");

        // Assert
        await ApiRequests.AssertFailureEnvelopeAsync(viewerLink, HttpStatusCode.Forbidden, KnowledgeErrorCodes.Forbidden);
        await ApiRequests.AssertFailureEnvelopeAsync(viewerProject, HttpStatusCode.Forbidden, KnowledgeErrorCodes.Forbidden);
        await ApiRequests.AssertFailureEnvelopeAsync(contributorProject, HttpStatusCode.UnprocessableEntity, KnowledgeErrorCodes.ProjectNotFound);
        await ApiRequests.AssertFailureEnvelopeAsync(projectSitesForContributor, HttpStatusCode.NotFound, WorkErrorCodes.ProjectNotFound);
        await ApiRequests.AssertFailureEnvelopeAsync(hiddenItemSites, HttpStatusCode.NotFound, WorkErrorCodes.ItemNotFound);
        using (Assert.EnterMultipleScope())
        {
            Assert.That(ProjectKeys(asOwner), Is.EquivalentTo(new[] { "SITEA", "SITEB" }));
            Assert.That(ItemKeys(asOwner), Is.EquivalentTo(new[] { others["key"]!.GetValue<string>(), own["key"]!.GetValue<string>(), hidden["key"]!.GetValue<string>() }));
            Assert.That(asOwner["itemCount"]?.GetValue<int>(), Is.EqualTo(3));
            Assert.That(asOwner["items"]!.AsArray().Select(i => i!["canUnlink"]!.GetValue<bool>()), Is.All.True);

            // 檢視者看得到專案與項目，但不能改。
            Assert.That(ProjectKeys(asViewer), Is.EqualTo(new[] { "SITEA" }));
            Assert.That(asViewer["projects"]![0]!["canUnlink"]!.GetValue<bool>(), Is.False);
            Assert.That(asViewer["items"]!.AsArray().Select(i => i!["canUnlink"]!.GetValue<bool>()), Is.All.False);

            // 只看自己項目的人：只有自己的那一個，數量也只算自己的。
            Assert.That(ItemKeys(asContributor), Is.EqualTo(new[] { own["key"]!.GetValue<string>() }));
            Assert.That(asContributor["itemCount"]?.GetValue<int>(), Is.EqualTo(1));
            Assert.That(ProjectKeys(asContributor), Is.EqualTo(new[] { "SITEA" }));
            Assert.That(asEditor["items"]!.AsArray().Select(i => i!["canUnlink"]!.GetValue<bool>()), Is.All.True);
            Assert.That(listedForContributor.AsArray().Single(e => e!["number"]!.GetValue<long>() == site["number"]!.GetValue<long>())!["projects"]!.AsArray().Select(p => p!["key"]!.GetValue<string>()), Is.EqualTo(new[] { "SITEA" }));
            Assert.That(itemSites.AsArray().Select(s => s!["number"]!.GetValue<long>()), Is.EqualTo(new[] { site["number"]!.GetValue<long>() }));
        }
    }

    [Test]
    public async Task Sites_DeletedItemsAndArchivedProjects_AreHandledOnTheRealEngine()
    {
        // Arrange
        using var owner = await SignInAsOwnerAsync();
        await RealStackSteps.CreateProjectAsync(owner.Client, "SITEC", "simple_tasks");
        var kept = await RealStackSteps.CreateItemAsync(owner.Client, "SITEC", new { type = "task", title = "留著" });
        var removed = await RealStackSteps.CreateItemAsync(owner.Client, "SITEC", new { type = "task", title = "會被刪除" });
        var site = await CreateSiteAsync(owner.Client, "Example 商店");
        var route = $"/v1/sites/{site["number"]}";
        await LinkAsync(owner.Client, route, "projects", new { projectKey = "SITEC" });
        await LinkAsync(owner.Client, route, "items", new { itemKey = kept["key"]!.GetValue<string>() });
        await LinkAsync(owner.Client, route, "items", new { itemKey = removed["key"]!.GetValue<string>() });

        // Act
        using var deleted = await owner.Client.DeleteAsync($"/v1/items/{removed["key"]!.GetValue<string>()}");
        var afterDelete = await RealStackSteps.GetAsync(owner.Client, route);
        using var linkDeleted = await owner.Client.PostAsync($"{route}/items", ApiRequests.Json(new { itemKey = removed["key"]!.GetValue<string>() }));
        using var archivedProject = await owner.Client.PostAsync("/v1/projects/SITEC/archive", null);
        var afterArchive = await RealStackSteps.GetAsync(owner.Client, route);
        using var linkInArchived = await owner.Client.PostAsync($"{route}/items", ApiRequests.Json(new { itemKey = kept["key"]!.GetValue<string>() }));
        using var unlinkProject = await owner.Client.DeleteAsync($"{route}/projects/SITEC");

        // Assert
        await ApiRequests.AssertSuccessEnvelopeAsync(deleted, HttpStatusCode.OK);
        await ApiRequests.AssertFailureEnvelopeAsync(linkDeleted, HttpStatusCode.UnprocessableEntity, KnowledgeErrorCodes.SiteItemNotFound);
        await ApiRequests.AssertSuccessEnvelopeAsync(archivedProject, HttpStatusCode.OK);
        await ApiRequests.AssertFailureEnvelopeAsync(linkInArchived, HttpStatusCode.Forbidden, KnowledgeErrorCodes.Forbidden);
        var afterUnlink = await ApiRequests.AssertSuccessEnvelopeAsync(unlinkProject, HttpStatusCode.OK);
        using (Assert.EnterMultipleScope())
        {
            Assert.That(ItemKeys(afterDelete), Is.EqualTo(new[] { kept["key"]!.GetValue<string>() }));
            Assert.That(afterDelete["itemCount"]?.GetValue<int>(), Is.EqualTo(1));
            Assert.That(afterDelete["items"]![0]!["stateName"]?.GetValue<string>(), Is.EqualTo("待辦"));
            Assert.That(afterDelete["items"]![0]!["stateCategory"]?.GetValue<string>(), Is.EqualTo("not_started"));
            Assert.That(afterArchive["projects"]![0]!["isArchived"]!.GetValue<bool>(), Is.True);
            Assert.That(afterArchive["projects"]![0]!["canUnlink"]!.GetValue<bool>(), Is.True);
            Assert.That(afterArchive["items"]![0]!["canUnlink"]!.GetValue<bool>(), Is.False);
            Assert.That(afterUnlink!["projects"]!.AsArray(), Is.Empty);
        }
    }

    private static async Task<System.Text.Json.Nodes.JsonNode> CreateSiteAsync(HttpClient client, string name)
    {
        using var response = await client.PostAsync("/v1/sites", ApiRequests.Json(new { name, url = "https://example.com" }));
        return (await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.Created))!;
    }

    private static async Task LinkAsync(HttpClient client, string route, string kind, object body)
    {
        using var response = await client.PostAsync($"{route}/{kind}", ApiRequests.Json(body));
        await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);
    }

    private static string[] ProjectKeys(System.Text.Json.Nodes.JsonNode site) =>
        [.. site["projects"]!.AsArray().Select(p => p!["key"]!.GetValue<string>())];

    private static string[] ItemKeys(System.Text.Json.Nodes.JsonNode site) =>
        [.. site["items"]!.AsArray().Select(i => i!["key"]!.GetValue<string>())];
}
