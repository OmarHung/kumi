using Kumi.Abstractions;
using Kumi.Knowledge;

namespace Kumi.Ai.Tests.Actions.Sites;

/// <summary>網站動作建議套用時：依序以使用者的身分呼叫網站服務、siteRef 換成真的編號、模組拒絕時各步的結果。</summary>
[TestFixture]
public sealed class SiteActionApplyTests : SiteActionTestBase
{
    [Test]
    public async Task Create_CallsTheServiceAndLinksToTheNewSite()
    {
        // Arrange
        var prepared = await PrepareOkAsync(new { action = "create", name = "example 官網", url = "https://example.com", description = "## 說明" });

        // Act
        var applied = await ApplyAsync(prepared, 0);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(applied.Failure, Is.Null);
            Assert.That(applied.Link, Is.EqualTo("/sites/100"));
            Assert.That(Sites.Created.Single(), Is.EqualTo(new NewSite("example 官網", "https://example.com", "## 說明")));
        }
    }

    [Test]
    public async Task Update_PassesOnlyTheGivenFieldsAndTheExpectedRevision()
    {
        // Arrange
        Sites.Add(3, "example 官網", "舊說明", revision: 4);
        var prepared = await PrepareOkAsync(new { action = "update", site = 3, url = "", description = "新說明", descriptionRevision = 4 });

        // Act
        var applied = await ApplyAsync(prepared, 0);

        // Assert
        var patch = Sites.Patches.Single();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(applied.Failure, Is.Null);
            Assert.That(patch.Name.HasValue, Is.False);
            Assert.That(patch.Url.HasValue, Is.True);
            Assert.That(patch.Url.Value, Is.EqualTo(""));
            Assert.That(patch.Description.Value, Is.EqualTo("新說明"));
            Assert.That(patch.ExpectedDescriptionRevision, Is.EqualTo(4));
        }
    }

    [Test]
    public async Task Update_WhenTheDescriptionChangedMeanwhile_FailsWithAnActionableMessage()
    {
        // Arrange
        Sites.Add(3, "example 官網", "舊說明", revision: 4);
        var prepared = await PrepareOkAsync(new { action = "update", site = 3, description = "新說明", descriptionRevision = 4 });
        Sites.RejectWith = new Failure(FailureKind.Conflict, KnowledgeErrorCodes.SiteDescriptionConflict, "說明已被改過，請重新整理再決定要不要覆蓋。");

        // Act
        var applied = await ApplyAsync(prepared, 0);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(applied.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteDescriptionConflict));
            Assert.That(applied.Failure?.Message, Does.Contain("重新讀"));
            Assert.That(applied.Wrote, Is.False);
        }
    }

    [Test]
    public async Task EveryActionCallsTheMatchingServiceMethod()
    {
        // Arrange
        Work.AddProject("WEB", FakeSiteWork.Manager);
        Work.AddItem("WEB", "WEB-12", "首頁改版");
        Sites.Add(3, "example 官網", projectKeys: "WEB");
        Sites.LinkItem(3, "WEB-12");
        var prepared = await PrepareOkAsync(
            new { action = "unlink_item", site = 3, itemKey = "WEB-12" },
            new { action = "unlink_project", site = 3, projectKey = "WEB" },
            new { action = "link_item", site = 3, itemKey = "WEB-12" },
            new { action = "link_project", site = 3, projectKey = "WEB" },
            new { action = "archive", site = 3 });
        // 模擬狀態是前面的步驟改完之後的，所以最後兩步才合法；這裡只看套用時呼叫的方法與參數。

        // Act
        for (var i = 0; i < prepared.Steps.Count; i++)
        {
            await ApplyAsync(prepared, i);
        }

        // Assert
        Assert.That(
            Sites.Calls,
            Is.EqualTo(new[] { "unlink_item:3:WEB-12", "unlink_project:3:WEB", "link_item:3:WEB-12", "link_project:3:WEB", "archive:3" }));
    }

    [Test]
    public async Task SiteRef_IsResolvedToTheNumberOfTheSiteJustCreated()
    {
        // Arrange
        Work.AddProject("WEB", FakeSiteWork.Manager);
        var prepared = await PrepareOkAsync(
            new { action = "create", name = "example 官網", @ref = "site" },
            new { action = "link_project", siteRef = "site", projectKey = "WEB" });

        // Act
        await ApplyAsync(prepared, 0);
        var second = await ApplyAsync(prepared, 1);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(second.Failure, Is.Null);
            Assert.That(Sites.Calls, Is.EqualTo(new[] { "create", "link_project:100:WEB" }));
            Assert.That(second.Link, Is.EqualTo("/sites/100"));
        }
    }

    [Test]
    public async Task SiteRef_WhenTheCreateFailed_SkipsTheDependentStep()
    {
        // Arrange
        Work.AddProject("WEB", FakeSiteWork.Manager);
        var prepared = await PrepareOkAsync(
            new { action = "create", name = "example 官網", @ref = "site" },
            new { action = "link_project", siteRef = "site", projectKey = "WEB" });
        Sites.RejectWith = new Failure(FailureKind.Conflict, KnowledgeErrorCodes.SiteNameTaken, "名稱重複。");
        Sites.RejectCall = 0;

        // Act
        var first = await ApplyAsync(prepared, 0);
        var second = await ApplyAsync(prepared, 1);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(first.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteNameTaken));
            Assert.That(second.Failure?.Message, Does.Contain("沒有建立成功"));
            Assert.That(Sites.Calls, Is.EqualTo(new[] { "create" }));
        }
    }

    [Test]
    public async Task SiteRef_WhenTheCreateFailedBecauseTheNameIsTaken_NeverTouchesTheSiteWithThatName()
    {
        // Arrange：建議提出之後別人剛好建了同名的網站，前面的 create 撞名失敗，後面的步驟不能退回用名稱找到別人的網站。
        Work.AddProject("WEB", FakeSiteWork.Manager);
        var prepared = await PrepareOkAsync(
            new { action = "create", name = "example 官網", @ref = "site" },
            new { action = "update", siteRef = "site", url = "https://example.com" },
            new { action = "link_project", siteRef = "site", projectKey = "WEB" });
        Sites.Add(7, "example 官網");
        Sites.RejectWith = new Failure(FailureKind.Conflict, KnowledgeErrorCodes.SiteNameTaken, "名稱重複。");
        Sites.RejectCall = 0;

        // Act
        var first = await ApplyAsync(prepared, 0);
        var second = await ApplyAsync(prepared, 1);
        var third = await ApplyAsync(prepared, 2);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(first.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteNameTaken));
            Assert.That(second.Failure?.Message, Does.Contain("沒有建立成功"));
            Assert.That(third.Failure?.Message, Does.Contain("沒有建立成功"));
            Assert.That(Sites.Calls, Is.EqualTo(new[] { "create" }));
        }
    }

    [Test]
    public async Task Link_RejectedByTheService_FailsTheStepWithTheModulesFailure()
    {
        // Arrange
        Work.AddProject("WEB", FakeSiteWork.Manager);
        Sites.Add(3, "example 官網");
        var prepared = await PrepareOkAsync(
            new { action = "link_project", site = 3, projectKey = "WEB" },
            new { action = "archive", site = 3 });
        Sites.RejectWith = new Failure(FailureKind.Conflict, KnowledgeErrorCodes.SiteLinkLimitReached, "連結達到上限。");
        Sites.RejectCall = 1;

        // Act
        var first = await ApplyAsync(prepared, 0);
        var second = await ApplyAsync(prepared, 1);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(first.Failure, Is.Null);
            Assert.That(second.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteLinkLimitReached));
        }
    }
}
