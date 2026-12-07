using Kumi.Abstractions;
using Kumi.Ai.Actions;
using Kumi.Identity;
using Kumi.Knowledge;
using Kumi.Work;

namespace Kumi.Ai.Tests.Actions.Sites;

/// <summary>網站動作建議建立時的檢查：權限、現況、同名、說明版本、連結狀態與卡片的文字。</summary>
[TestFixture]
public sealed class SiteActionPrepareTests : SiteActionTestBase
{
    [Test]
    public async Task Prepare_ByAGuest_IsForbidden()
    {
        // Arrange
        var guest = People.Add("example 訪客", OrganizationRole.Guest);
        var asGuest = Me with { PersonId = guest };

        // Act
        var result = await PrepareAsAsync(asGuest, new { action = "create", name = "example 官網" });

        // Assert
        Assert.That(result.Failure?.Kind, Is.EqualTo(FailureKind.Forbidden));
    }

    [Test]
    public async Task Prepare_ByAPersonNoLongerInTheOrganization_IsForbidden()
    {
        // Arrange
        var gone = Me with { PersonId = Guid.NewGuid() };

        // Act
        var result = await PrepareAsAsync(gone, new { action = "create", name = "example 官網" });

        // Assert
        Assert.That(result.Failure?.Kind, Is.EqualTo(FailureKind.Forbidden));
    }

    [Test]
    public async Task Create_ShowsTheNameUrlAndDescriptionAsMarkdown()
    {
        // Act
        var prepared = await PrepareOkAsync(new { action = "create", name = "example 官網", url = "https://example.com", description = "## 主機\n- 位址：" });

        // Assert
        var step = prepared.Steps.Single();
        using (Assert.EnterMultipleScope())
        {
            Assert.That((step.Label, step.Target, step.After, step.Format), Is.EqualTo(("建立網站", "「example 官網」", "## 主機\n- 位址：", ActionTextFormat.Markdown)));
            Assert.That(step.Note, Does.Contain("https://example.com"));
        }
    }

    [Test]
    public async Task Create_WithTheNameOfAnExistingSiteIncludingArchived_IsRejectedCaseInsensitively()
    {
        // Arrange
        Sites.Add(3, "Example 官網", archived: true);

        // Act
        var failure = await PrepareFailAsync(new { action = "create", name = "example 官網" });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(failure.Details.Single().Path, Is.EqualTo("changes[0].name"));
            Assert.That(failure.Details.Single().Message, Does.Contain("#3"));
        }
    }

    [Test]
    public async Task Create_TwiceWithTheSameNameInOneProposal_RejectsTheSecond()
    {
        // Act
        var failure = await PrepareFailAsync(
            new { action = "create", name = "example 官網", @ref = "a" },
            new { action = "create", name = "EXAMPLE 官網", @ref = "b" });

        // Assert
        Assert.That(failure.Details.Single().Path, Is.EqualTo("changes[1].name"));
    }

    [Test]
    public async Task Create_WithBadContent_ReportsEveryProblemWithItsPath()
    {
        // Act
        var failure = await PrepareFailAsync(
            new { action = "create", name = "", url = "ftp://example.com" },
            new { action = "create", name = "example 站", description = "-----" + "BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----" },
            new { action = "create", name = "壞\u0000名" });

        // Assert
        var paths = failure.Details.Select(d => d.Path).ToList();
        Assert.That(paths, Is.SupersetOf(new[] { "changes[0].name", "changes[0].url", "changes[1].description", "changes[2].name" }));
    }

    [Test]
    public async Task Update_OfAnExistingSite_RequiresTheCurrentDescriptionRevision()
    {
        // Arrange
        Sites.Add(3, "example 官網", "舊說明", revision: 4);

        // Act
        var missing = await PrepareFailAsync(new { action = "update", site = 3, description = "新說明" });
        var stale = await PrepareFailAsync(new { action = "update", site = 3, description = "新說明", descriptionRevision = 2 });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(missing.Details.Single().Path, Is.EqualTo("changes[0].descriptionRevision"));
            Assert.That(stale.Details.Single().Message, Does.Contain("get_site"));
        }
    }

    [Test]
    public async Task Update_OfADescriptionTooLongToBeRead_IsRefusedEvenWithTheRightRevision()
    {
        // Arrange
        Sites.Add(3, "example 官網", new string('字', AiRules.MaxEditableProjectDescriptionLength + 1), revision: 4);

        // Act
        var failure = await PrepareFailAsync(new { action = "update", site = 3, description = "新說明", descriptionRevision = 4 });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(failure.Details.Single().Path, Is.EqualTo("changes[0].description"));
            Assert.That(failure.Details.Single().Message, Does.Contain("讀不到全文"));
        }
    }

    [Test]
    public async Task Update_OfNameOnly_OnASiteWithALongDescription_StillWorks()
    {
        // Arrange
        Sites.Add(3, "example 官網", new string('字', AiRules.MaxEditableProjectDescriptionLength + 1), revision: 4);

        // Act
        var prepared = await PrepareOkAsync(new { action = "update", site = 3, name = "example 新官網" });

        // Assert
        Assert.That(prepared.Steps, Has.Count.EqualTo(1));
    }

    [Test]
    public async Task Update_WithTheCurrentRevision_ShowsBeforeAndAfterOfTheDescription()
    {
        // Arrange
        Sites.Add(3, "example 官網", "舊說明", revision: 4);

        // Act
        var prepared = await PrepareOkAsync(new { action = "update", site = 3, description = "新說明", descriptionRevision = 4 });

        // Assert
        var step = prepared.Steps.Single();
        using (Assert.EnterMultipleScope())
        {
            Assert.That((step.Label, step.Target, step.Before, step.After), Is.EqualTo(("改網站說明", "網站 #3「example 官網」", "舊說明", "新說明")));
            Assert.That(step.Link, Is.EqualTo("/sites/3"));
        }
    }

    [Test]
    public async Task Update_OfNameAndUrlOnly_NeedsNoRevision_AndListsTheChangesInTheNote()
    {
        // Arrange
        Sites.Add(3, "example 官網");

        // Act
        var prepared = await PrepareOkAsync(new { action = "update", site = 3, name = "example 新官網", url = "" });

        // Assert
        Assert.That(prepared.Steps.Single().Note, Does.Contain("名稱改成「example 新官網」").And.Contain("清掉主要網址"));
    }

    [Test]
    public async Task Update_RenamingToAnotherSitesName_IsRejected()
    {
        // Arrange
        Sites.Add(3, "example 官網");
        Sites.Add(4, "example 後台");

        // Act
        var failure = await PrepareFailAsync(new { action = "update", site = 3, name = "Example 後台" });

        // Assert
        Assert.That(failure.Details.Single().Path, Is.EqualTo("changes[0].name"));
    }

    [Test]
    public async Task Update_WithNothingToChange_IsRejected()
    {
        // Arrange
        Sites.Add(3, "example 官網");

        // Act
        var failure = await PrepareFailAsync(new { action = "update", site = 3 });

        // Assert
        Assert.That(failure.Details.Single().Path, Is.EqualTo("changes[0]"));
    }

    [Test]
    public async Task Prepare_OfASiteThatCannotBeSeen_NamesTheNumber()
    {
        // Act
        var failure = await PrepareFailAsync(new { action = "archive", site = 99 });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(failure.Details.Single().Path, Is.EqualTo("changes[0].site"));
            Assert.That(failure.Details.Single().Message, Does.Contain("#99"));
        }
    }

    [Test]
    public async Task ArchivedSite_OnlyAllowsUnarchiveAndUnlink()
    {
        // Arrange
        Work.AddProject("WEB", FakeSiteWork.Manager);
        Sites.Add(3, "example 官網", archived: true, projectKeys: "WEB");

        // Act
        var failure = await PrepareFailAsync(
            new { action = "update", site = 3, name = "example 新官網" },
            new { action = "link_project", site = 3, projectKey = "WEB" },
            new { action = "archive", site = 3 });
        var prepared = await PrepareOkAsync(
            new { action = "unlink_project", site = 3, projectKey = "WEB" },
            new { action = "unarchive", site = 3 });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(failure.Details.Select(d => d.Path), Is.EqualTo(new[] { "changes[0].site", "changes[1].site", "changes[2].site" }));
            Assert.That(prepared.Steps.Select(s => s.Label), Is.EqualTo(new[] { "取消連結專案", "取消封存網站" }));
        }
    }

    [Test]
    public async Task Archive_OfAnAlreadyArchivedSite_IsAnEmptyStepAndRejected()
    {
        // Arrange
        Sites.Add(3, "example 官網");

        // Act
        var failure = await PrepareFailAsync(new { action = "archive", site = 3 }, new { action = "archive", site = 3 });

        // Assert
        Assert.That(failure.Details.Single().Path, Is.EqualTo("changes[1].site"));
    }

    [Test]
    public async Task LinkProject_RequiresTheProjectToBeVisibleAndManageable()
    {
        // Arrange
        Work.AddProject("OPS", [WorkPermissions.ItemRead]);
        Sites.Add(3, "example 官網");

        // Act
        var hidden = await PrepareFailAsync(new { action = "link_project", site = 3, projectKey = "NOPE" });
        var denied = await PrepareFailAsync(new { action = "link_project", site = 3, projectKey = "OPS" });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(hidden.Kind, Is.EqualTo(FailureKind.Invalid));
            Assert.That(hidden.Details.Single().Path, Is.EqualTo("changes[0].projectKey"));
            Assert.That(denied.Kind, Is.EqualTo(FailureKind.Forbidden));
            Assert.That(denied.Details.Single().Code, Is.EqualTo(AiErrorCodes.Forbidden));
        }
    }

    [Test]
    public async Task LinkProject_AlreadyLinked_AndUnlinkProject_NeverLinked_AreRejected()
    {
        // Arrange
        Work.AddProject("WEB", FakeSiteWork.Manager);
        Work.AddProject("OPS", FakeSiteWork.Manager);
        Sites.Add(3, "example 官網", projectKeys: "WEB");

        // Act
        var failure = await PrepareFailAsync(
            new { action = "link_project", site = 3, projectKey = "web" },
            new { action = "unlink_project", site = 3, projectKey = "OPS" });

        // Assert
        Assert.That(failure.Details.Select(d => d.Path), Is.EqualTo(new[] { "changes[0].projectKey", "changes[1].projectKey" }));
    }

    [Test]
    public async Task LinkProject_ThenUnlinkingItInTheSameProposal_IsAccepted()
    {
        // Arrange
        Work.AddProject("OPS", FakeSiteWork.Manager);
        Sites.Add(3, "example 官網");

        // Act
        var prepared = await PrepareOkAsync(
            new { action = "link_project", site = 3, projectKey = "OPS" },
            new { action = "unlink_project", site = 3, projectKey = "OPS" });

        // Assert
        Assert.That(prepared.Steps.Select(s => s.Target), Is.EqualTo(new[] { "專案 OPS → 網站 #3「example 官網」", "專案 OPS × 網站 #3「example 官網」" }));
    }

    [Test]
    public async Task LinkItem_ChecksVisibilityUpdatePermissionAndArchivedProject()
    {
        // Arrange
        Work.AddProject("WEB", FakeSiteWork.Manager);
        Work.AddProject("RO", [WorkPermissions.ItemRead]);
        Work.AddProject("OLD", FakeSiteWork.Manager, archived: true);
        Work.AddItem("WEB", "WEB-12", "首頁改版");
        Work.AddItem("RO", "RO-1", "唯讀");
        Work.AddItem("OLD", "OLD-1", "封存的專案");
        Sites.Add(3, "example 官網");

        // Act
        var failure = await PrepareFailAsync(
            new { action = "link_item", site = 3, itemKey = "WEB-99" },
            new { action = "link_item", site = 3, itemKey = "RO-1" },
            new { action = "link_item", site = 3, itemKey = "OLD-1" });
        var prepared = await PrepareOkAsync(new { action = "link_item", site = 3, itemKey = "WEB-12" });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(failure.Details.Select(d => d.Code), Is.EqualTo(new[] { AiErrorCodes.FieldInvalid, AiErrorCodes.Forbidden, AiErrorCodes.Forbidden }));
            Assert.That(prepared.Steps.Single().Target, Is.EqualTo("項目 WEB-12「首頁改版」→ 網站 #3「example 官網」"));
        }
    }

    [Test]
    public async Task LinkItem_AlreadyLinked_IsRejected_AndUnlinkOfALinkedOneIsAccepted()
    {
        // Arrange
        Work.AddProject("WEB", FakeSiteWork.Manager);
        Work.AddItem("WEB", "WEB-12", "首頁改版");
        Sites.Add(3, "example 官網");
        Sites.LinkItem(3, "WEB-12");

        // Act
        var failure = await PrepareFailAsync(new { action = "link_item", site = 3, itemKey = "WEB-12" });
        var prepared = await PrepareOkAsync(new { action = "unlink_item", site = 3, itemKey = "WEB-12" });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(failure.Details.Single().Path, Is.EqualTo("changes[0].itemKey"));
            Assert.That(prepared.Steps.Single().Label, Is.EqualTo("取消連結項目"));
        }
    }

    [Test]
    public async Task SiteRef_MustPointAtAnEarlierCreate()
    {
        // Arrange
        Work.AddProject("WEB", FakeSiteWork.Manager);

        // Act
        var failure = await PrepareFailAsync(
            new { action = "link_project", siteRef = "later", projectKey = "WEB" },
            new { action = "create", name = "example 官網", @ref = "later" });
        var prepared = await PrepareOkAsync(
            new { action = "create", name = "example 官網", @ref = "later" },
            new { action = "link_project", siteRef = "later", projectKey = "WEB" });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(failure.Details.Single().Path, Is.EqualTo("changes[0].siteRef"));
            Assert.That(prepared.Steps[1].Target, Is.EqualTo("專案 WEB → 網站「example 官網」"));
        }
    }

    [Test]
    public async Task ShapeProblems_AreReportedTogether()
    {
        // Act
        var failure = await PrepareFailAsync(
            new { action = "explode" },
            new { action = "link_project", site = 3, siteRef = "a", projectKey = "WEB" },
            new { action = "archive", site = 3, name = "多的屬性" },
            new { action = "link_item", site = 3 });

        // Assert
        Assert.That(failure.Details.Select(d => d.Path), Is.SupersetOf(new[] { "changes[0].action", "changes[1]", "changes[2].name", "changes[3].itemKey" }));
    }
}
