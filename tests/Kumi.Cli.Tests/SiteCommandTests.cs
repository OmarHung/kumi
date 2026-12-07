using System.Net;
using System.Text.Json.Nodes;

namespace Kumi.Cli.Tests;

/// <summary>網站清單：kumi site 與 kumi item list --site。</summary>
[TestFixture]
public sealed class SiteCommandTests
{
    private const string UpdatedAt = "2026-12-01T08:05:00+00:00";
    private static readonly object Person = new { personId = Guid.Parse("0190a000-0000-7000-8000-0000000000a1"), displayName = "王小明" };

    private static CliHarness LoggedIn() => new CliHarness().LoggedInByEnvironment();

    private static object Entry(int number, string name, string? snippet = null, string? archivedAt = null) => new
    {
        number, name, url = $"https://{name}.example.com", archivedAt, updatedAt = UpdatedAt, updatedBy = Person, snippet,
        projects = new[] { new { key = "WEB", name = "官網", isArchived = false }, new { key = "OPS", name = "維運", isArchived = false } },
    };

    private static object Site(string? description = "## 主機\n- example", int revision = 2, int itemCount = 1) => new
    {
        number = 3, name = "example 官網", url = "https://www.example.com", archivedAt = (string?)null,
        createdAt = UpdatedAt, createdBy = Person, updatedAt = UpdatedAt, updatedBy = Person,
        description, descriptionRevision = revision, descriptionUpdatedAt = UpdatedAt, descriptionUpdatedBy = Person,
        projects = new[] { new { key = "WEB", name = "官網", isArchived = false, canUnlink = true } },
        items = new[]
        {
            new { key = "WEB-1", projectKey = "WEB", title = "改首頁", state = "todo", stateName = "待辦", stateCategory = "not_started",
                  assignee = Person, updatedAt = UpdatedAt, canUnlink = true },
        },
        itemCount,
    };

    [Test]
    public async Task List_PrintsNumberNameUrlAndProjectKeys()
    {
        // Arrange
        using var cli = LoggedIn();
        cli.Server.On("GET", "/v1/sites", new[] { Entry(3, "alpha"), Entry(4, "beta", archivedAt: UpdatedAt) });

        // Act
        var result = await cli.RunAsync("site", "list");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(result.Out, Does.Contain("https://alpha.example.com").And.Contain("WEB,OPS").And.Contain("beta（已封存）"));
            Assert.That(result.Out, Does.Not.Contain("摘錄"));
        }
    }

    [Test]
    public async Task List_SearchAndArchived_SendQueryAndShowSnippetColumn()
    {
        // Arrange
        using var cli = LoggedIn();
        cli.Server.On("GET", "/v1/sites", new[] { Entry(3, "alpha", snippet: "…備援主機 db01…") });

        // Act
        var result = await cli.RunAsync("site", "list", "--search", "db01", "--archived");

        // Assert
        var request = cli.Server.To("GET", "/v1/sites").Single();
        using (Assert.EnterMultipleScope())
        {
            Assert.That((request.Query("q"), request.Query("archived")), Is.EqualTo(("db01", "1")));
            Assert.That(result.Out, Does.Contain("摘錄").And.Contain("備援主機 db01"));
        }
    }

    [Test]
    public async Task List_NoResult_SaysSoWithExitCode0()
    {
        // Arrange
        using var cli = LoggedIn();
        cli.Server.On("GET", "/v1/sites", Array.Empty<object>());

        // Act
        var result = await cli.RunAsync("site", "list");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(result.Out.Trim(), Is.EqualTo("沒有符合的網站。"));
        }
    }

    [Test]
    public async Task View_PrintsHeaderDescriptionProjectsAndItems()
    {
        // Arrange
        using var cli = LoggedIn();
        cli.Server.On("GET", "/v1/sites/3", Site());

        // Act
        var result = await cli.RunAsync("site", "view", "3");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(result.Out, Does.Contain("#3 example 官網").And.Contain("https://www.example.com").And.Contain("說明的版本：2"));
            Assert.That(result.Out, Does.Contain("## 主機").And.Contain("王小明").And.Contain("WEB-1").And.Contain("改首頁").And.Contain("待辦"));
            Assert.That(result.Out, Does.Not.Contain("列出最近更新"));
        }
    }

    [Test]
    public async Task View_MoreItemsThanListed_SaysHowManyAreShown()
    {
        // Arrange
        using var cli = LoggedIn();
        cli.Server.On("GET", "/v1/sites/3", Site(itemCount: 120));

        // Act
        var result = await cli.RunAsync("site", "view", "3");

        // Assert
        Assert.That(result.Out, Does.Contain("共 120 個，列出最近更新的 1 個"));
    }

    [Test]
    public async Task View_NoDescription_SaysSo()
    {
        // Arrange
        using var cli = LoggedIn();
        cli.Server.On("GET", "/v1/sites/3", Site(description: null));

        // Act
        var result = await cli.RunAsync("site", "view", "3");

        // Assert
        Assert.That(result.Out, Does.Contain("（沒有說明）"));
    }

    [Test]
    public async Task View_NotANumber_IsAUsageError()
    {
        // Arrange
        using var cli = LoggedIn();

        // Act
        var result = await cli.RunAsync("site", "view", "abc");

        // Assert
        Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Invalid));
    }

    [Test]
    public async Task Create_PostsNameUrlAndDescriptionFromStandardInput()
    {
        // Arrange
        using var cli = LoggedIn();
        cli.StandardInput = "- 正式機\n";
        cli.Server.On("POST", "/v1/sites", Site(), HttpStatusCode.Created);

        // Act
        var result = await cli.RunAsync("site", "create", "example 官網", "--url", "https://www.example.com", "--file", "-");

        // Assert
        var body = cli.Server.To("POST", "/v1/sites").Single().Json!;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(body["name"]!.GetValue<string>(), Is.EqualTo("example 官網"));
            Assert.That(body["url"]!.GetValue<string>(), Is.EqualTo("https://www.example.com"));
            Assert.That(body["description"]!.GetValue<string>(), Is.EqualTo("- 正式機\n"));
            Assert.That(result.Out, Does.Contain("#3"));
        }
    }

    [Test]
    public async Task Describe_WithRevision_SendsExpectedDescriptionRevision()
    {
        // Arrange
        using var cli = LoggedIn();
        cli.StandardInput = "新說明";
        cli.Server.On("PATCH", "/v1/sites/3", Site(revision: 3));

        // Act
        var result = await cli.RunAsync("site", "describe", "3", "--file", "-", "--revision", "2");

        // Assert
        var body = cli.Server.To("PATCH", "/v1/sites/3").Single().Json!;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(body["description"]!.GetValue<string>(), Is.EqualTo("新說明"));
            Assert.That(body["expectedDescriptionRevision"]!.GetValue<long>(), Is.EqualTo(2));
        }
    }

    [Test]
    public async Task Describe_WithoutRevision_DoesNotSendTheCheck()
    {
        // Arrange
        using var cli = LoggedIn();
        cli.StandardInput = "新說明";
        cli.Server.On("PATCH", "/v1/sites/3", Site());

        // Act
        await cli.RunAsync("site", "describe", "3", "--file", "-");

        // Assert
        Assert.That(cli.Server.To("PATCH", "/v1/sites/3").Single().Json!.AsObject().ContainsKey("expectedDescriptionRevision"), Is.False);
    }

    [Test]
    public async Task Describe_Conflict_TellsToViewThenRetryWithRevision()
    {
        // Arrange
        using var cli = LoggedIn();
        cli.StandardInput = "新說明";
        cli.Server.OnError("PATCH", "/v1/sites/3", HttpStatusCode.Conflict, "site.description_conflict", "說明已經被別人改過。");

        // Act
        var result = await cli.RunAsync("site", "describe", "3", "--file", "-", "--revision", "1");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Error));
            Assert.That(result.Error, Does.Contain("kumi site view 3").And.Contain("--revision"));
        }
    }

    [Test]
    public async Task Describe_Clear_SendsNullDescription()
    {
        // Arrange
        using var cli = LoggedIn();
        cli.Server.On("PATCH", "/v1/sites/3", Site(description: null));

        // Act
        var result = await cli.RunAsync("site", "describe", "3", "--clear");

        // Assert
        var body = cli.Server.To("PATCH", "/v1/sites/3").Single().Json!.AsObject();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(body.ContainsKey("description") && body["description"] is null, Is.True);
        }
    }

    [Test]
    public async Task Describe_NeitherFileNorClear_IsAUsageError()
    {
        // Arrange
        using var cli = LoggedIn();

        // Act
        var result = await cli.RunAsync("site", "describe", "3");

        // Assert
        Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Invalid));
    }

    [Test]
    public async Task Link_Project_PostsProjectKey()
    {
        // Arrange
        using var cli = LoggedIn();
        cli.Server.On("POST", "/v1/sites/3/projects", Site());

        // Act
        var result = await cli.RunAsync("site", "link", "3", "--project", "WEB");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(cli.Server.To("POST", "/v1/sites/3/projects").Single().Json!["projectKey"]!.GetValue<string>(), Is.EqualTo("WEB"));
        }
    }

    [Test]
    public async Task Link_Item_PostsItemKey()
    {
        // Arrange
        using var cli = LoggedIn();
        cli.Server.On("POST", "/v1/sites/3/items", Site());

        // Act
        var result = await cli.RunAsync("site", "link", "3", "--item", "WEB-1");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(cli.Server.To("POST", "/v1/sites/3/items").Single().Json!["itemKey"]!.GetValue<string>(), Is.EqualTo("WEB-1"));
        }
    }

    [Test]
    public async Task Unlink_Project_DeletesThePath()
    {
        // Arrange
        using var cli = LoggedIn();
        cli.Server.On("DELETE", "/v1/sites/3/projects/WEB", Site());

        // Act
        var result = await cli.RunAsync("site", "unlink", "3", "--project", "WEB");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(cli.Server.To("DELETE", "/v1/sites/3/projects/WEB"), Has.Count.EqualTo(1));
        }
    }

    [Test]
    public async Task Unlink_Item_DeletesThePath()
    {
        // Arrange
        using var cli = LoggedIn();
        cli.Server.On("DELETE", "/v1/sites/3/items/WEB-1", Site());

        // Act
        var result = await cli.RunAsync("site", "unlink", "3", "--item", "WEB-1");

        // Assert
        Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
    }

    [TestCase("link")]
    [TestCase("unlink")]
    public async Task LinkAndUnlink_NeitherOrBoth_IsAUsageError(string verb)
    {
        // Arrange
        using var cli = LoggedIn();

        // Act
        var neither = await cli.RunAsync("site", verb, "3");
        var both = await cli.RunAsync("site", verb, "3", "--project", "WEB", "--item", "WEB-1");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(neither.ExitCode, Is.EqualTo(ExitCodes.Invalid));
            Assert.That(both.ExitCode, Is.EqualTo(ExitCodes.Invalid));
        }
    }

    [Test]
    public async Task ItemList_Site_SendsSiteQuery()
    {
        // Arrange
        using var cli = LoggedIn();
        cli.Server.On("GET", "/v1/projects/WEB", new { key = "WEB", name = "官網" });
        cli.Server.On("GET", "/v1/projects/WEB/items", new { items = Array.Empty<object>(), nextCursor = (string?)null });

        // Act
        var result = await cli.RunAsync("item", "list", "-p", "WEB", "--site", "3");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(cli.Server.To("GET", "/v1/projects/WEB/items").Single().Query("site"), Is.EqualTo("3"));
        }
    }
}
