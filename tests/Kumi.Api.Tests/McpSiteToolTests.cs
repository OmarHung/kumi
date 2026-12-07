using System.Text.Json;
using Kumi.Abstractions;
using Kumi.Ai;
using Kumi.Api.Tests.Support;
using Kumi.Identity;
using Kumi.Knowledge;

namespace Kumi.Api.Tests;

/// <summary>MCP 的網站工具：list_sites、get_site（items:read）與 propose_site_changes（agent:run），以及 get_item 帶的 sites。</summary>
[TestFixture]
public sealed class McpSiteToolTests
{
    private static readonly AccessTokenScope[] AgentScopes = [AccessTokenScope.AgentRun, AccessTokenScope.ItemsRead];

    [Test]
    public async Task ListSites_PassesTheSearchAndReturnsTheShape()
    {
        // Arrange
        await using var mcp = await McpHarness.StartAsync(AccessTokenScope.ItemsRead);
        mcp.Modules.Sites.OnList = (_, _) => new List<SiteListEntry>
        {
            new(SiteSamples.Summary(), [new SiteProjectRef("WEB", "Example 網站", false)]) { Snippet = "主機在 example.com" },
        };

        // Act
        var (isError, body) = await mcp.CallAsync("list_sites", new { search = "example", includeArchived = true });

        // Assert
        var site = body["sites"]![0]!;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(isError, Is.False, body.ToJsonString());
            Assert.That(body["notice"]?.GetValue<string>(), Does.Contain("使用者寫的內容"));
            Assert.That(site["number"]?.GetValue<long>(), Is.EqualTo(12));
            Assert.That(site["url"]?.GetValue<string>(), Is.EqualTo("https://example.com"));
            Assert.That(site["archived"]?.GetValue<bool>(), Is.False);
            Assert.That(site["projects"]![0]?.GetValue<string>(), Is.EqualTo("WEB"));
            Assert.That(site["snippet"]?.GetValue<string>(), Is.EqualTo("主機在 example.com"));
            Assert.That(body["truncated"]?.GetValue<bool>(), Is.False);
            var query = (SiteQuery)mcp.Modules.Sites.Calls.Single(call => call.Name == "ListAsync").Arguments[0];
            Assert.That((query.Search, query.IncludeArchived), Is.EqualTo(("example", true)));
        }
    }

    [Test]
    public async Task ListSites_MoreThanTheLimit_ReturnsTheLimitAndSaysTruncated()
    {
        // Arrange
        await using var mcp = await McpHarness.StartAsync(AccessTokenScope.ItemsRead);
        mcp.Modules.Sites.OnList = (_, _) => Enumerable.Range(1, 101).Select(n => new SiteListEntry(SiteSamples.Summary(n, $"站{n}"), [])).ToList();

        // Act
        var (_, body) = await mcp.CallAsync("list_sites");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(body["sites"]!.AsArray(), Has.Count.EqualTo(100));
            Assert.That(body["truncated"]?.GetValue<bool>(), Is.True);
        }
    }

    [Test]
    public async Task ListSites_AnOrganizationOnlyAgent_CanUseIt()
    {
        // Arrange
        await using var mcp = await McpHarness.StartForOrganizationJobAsync(AgentScopes);

        // Act
        var (isError, body) = await mcp.CallAsync("list_sites");

        // Assert
        Assert.That(isError, Is.False, body.ToJsonString());
    }

    [Test]
    public async Task GetSite_AnUnrestrictedToken_ReturnsTheWholeDetailWithRevisionAndPeople()
    {
        // Arrange
        await using var mcp = await McpHarness.StartAsync(AccessTokenScope.ItemsRead);

        // Act
        var (isError, body) = await mcp.CallAsync("get_site", new { number = 12 });

        // Assert
        var item = body["items"]![0]!;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(isError, Is.False, body.ToJsonString());
            Assert.That(body["number"]?.GetValue<long>(), Is.EqualTo(12));
            Assert.That(body["descriptionRevision"]?.GetValue<long>(), Is.EqualTo(3));
            Assert.That(body["truncated"]?.GetValue<bool>(), Is.False);
            Assert.That(body["description"]?.GetValue<string>(), Does.Contain("example.com"));
            Assert.That(body["projects"]![0]!["key"]?.GetValue<string>(), Is.EqualTo("WEB"));
            Assert.That(item["key"]?.GetValue<string>(), Is.EqualTo("OPS-7"));
            Assert.That(item["stateCategory"]?.GetValue<string>(), Is.EqualTo("in_progress"));
            Assert.That(item["assignee"]!["id"]?.GetValue<Guid>(), Is.EqualTo(TestUsers.Member.PersonId));
            Assert.That(body["itemCount"]?.GetValue<int>(), Is.EqualTo(9));
        }
    }

    [Test]
    public async Task GetSite_ALongDescription_IsCutAndFlaggedTruncated()
    {
        // Arrange
        await using var mcp = await McpHarness.StartAsync(AccessTokenScope.ItemsRead);
        mcp.Modules.Sites.OnGet = (_, number) =>
            SiteSamples.Detail(number) with { Description = new string('字', AiRules.MaxEditableProjectDescriptionLength + 5) };

        // Act
        var (_, body) = await mcp.CallAsync("get_site", new { number = 12 });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(body["truncated"]?.GetValue<bool>(), Is.True);
            Assert.That(body["description"]?.GetValue<string>(), Has.Length.EqualTo(AiRules.MaxEditableProjectDescriptionLength));
        }
    }

    [Test]
    public async Task GetSite_ALocalAgentForOneProject_OnlySeesThatProjectsProjectsAndItems()
    {
        // Arrange：樣本裡的項目是 OPS-7，專案是 WEB：對 WEB 的代理只剩專案、沒有項目。
        await using var mcp = await McpHarness.StartForAgentAsync("WEB", AgentScopes);

        // Act
        var (isError, body) = await mcp.CallAsync("get_site", new { number = 12 });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(isError, Is.False, body.ToJsonString());
            Assert.That(body["projects"]!.AsArray(), Has.Count.EqualTo(1));
            Assert.That(body["items"]!.AsArray(), Is.Empty);
            Assert.That(body["itemCount"]?.GetValue<int>(), Is.Zero, "不洩漏別的專案連了幾個項目");
        }
    }

    [Test]
    public async Task GetSite_AnOrganizationJob_RemembersTheProjectsItTouched()
    {
        // Arrange
        await using var mcp = await McpHarness.StartForOrganizationJobAsync(AgentScopes);

        // Act
        var (isError, body) = await mcp.CallAsync("get_site", new { number = 12 });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(isError, Is.False, body.ToJsonString());
            Assert.That(body["items"]!.AsArray(), Has.Count.EqualTo(1));
            Assert.That(mcp.Modules.ConversationReads.Calls.Single().ProjectKeys, Is.EquivalentTo(new[] { "WEB", "OPS" }));
        }
    }

    [Test]
    public async Task GetSite_AnOrganizationJob_ReportsTheRealItemCount()
    {
        // Arrange
        await using var mcp = await McpHarness.StartForOrganizationJobAsync(AgentScopes);

        // Act
        var (_, body) = await mcp.CallAsync("get_site", new { number = 12 });

        // Assert
        Assert.That(body["itemCount"]?.GetValue<int>(), Is.EqualTo(9), "組織對話沒有過濾項目，和內建的 get_site 一致");
    }

    [Test]
    public async Task ListSites_ALocalAgentForOneProject_OnlyNamesThatProject()
    {
        // Arrange
        await using var mcp = await McpHarness.StartForAgentAsync("WEB", AgentScopes);
        mcp.Modules.Sites.OnList = (_, _) => new List<SiteListEntry>
        {
            new(SiteSamples.Summary(), [new SiteProjectRef("WEB", "Example 網站", false), new SiteProjectRef("OPS", "維運", false)]),
        };

        // Act
        var (isError, body) = await mcp.CallAsync("list_sites");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(isError, Is.False, body.ToJsonString());
            Assert.That(body["sites"]![0]!["projects"]!.AsArray().Select(p => p!.GetValue<string>()), Is.EqualTo(new[] { "WEB" }));
        }
    }

    [Test]
    public async Task ListSites_AnOrganizationJob_KeepsEveryProjectAndRemembersNone()
    {
        // Arrange
        await using var mcp = await McpHarness.StartForOrganizationJobAsync(AgentScopes);
        mcp.Modules.Sites.OnList = (_, _) => new List<SiteListEntry>
        {
            new(SiteSamples.Summary(), [new SiteProjectRef("WEB", "Example 網站", false), new SiteProjectRef("OPS", "維運", false)]),
        };

        // Act
        var (_, body) = await mcp.CallAsync("list_sites");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(body["sites"]![0]!["projects"]!.AsArray(), Has.Count.EqualTo(2));
            Assert.That(mcp.Modules.ConversationReads.Calls, Is.Empty);
        }
    }

    [Test]
    public async Task GetSite_NotFound_IsAToolError()
    {
        // Arrange
        await using var mcp = await McpHarness.StartAsync(AccessTokenScope.ItemsRead);
        mcp.Modules.Sites.OnGet = (_, _) => new Failure(FailureKind.NotFound, KnowledgeErrorCodes.SiteNotFound, "找不到這個網站。");

        // Act
        var (isError, body) = await mcp.CallAsync("get_site", new { number = 99 });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(isError, Is.True);
            Assert.That(body["error"]?.GetValue<string>(), Does.Contain("找不到這個網站"));
        }
    }

    [TestCase("""{}""")]
    [TestCase("""{"number":0}""")]
    [TestCase("""{"number":1,"extra":true}""")]
    public async Task GetSite_BadArguments_AreToolErrors(string json)
    {
        // Arrange
        await using var mcp = await McpHarness.StartAsync(AccessTokenScope.ItemsRead);

        // Act
        var (isError, _) = await mcp.CallAsync("get_site", JsonSerializer.Deserialize<JsonElement>(json));

        // Assert
        Assert.That(isError, Is.True);
    }

    [Test]
    public async Task ProposeSiteChanges_BuildsASitesDraftWithoutAProjectAndForwardsTheArguments()
    {
        // Arrange
        await using var mcp = await McpHarness.StartForAgentAsync("WEB", AgentScopes);

        // Act
        var (isError, body) = await mcp.CallAsync("propose_site_changes", new
        {
            changes = new object[] { new { action = "update", site = 12, description = "新", descriptionRevision = 3 } },
            reason = "更新主機",
        });

        // Assert
        var draft = mcp.Modules.ActionProposals.Creates.Single().Draft;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(isError, Is.False, body.ToJsonString());
            Assert.That(body["proposalId"]?.GetValue<Guid>(), Is.EqualTo(FakeActionProposals.ProposalId));
            Assert.That(body["note"]?.GetValue<string>(), Does.Contain("不要說已經改好了"));
            Assert.That((draft.Kind, draft.ProjectKey, draft.Reason), Is.EqualTo((ActionKinds.Sites, (string?)null, "更新主機")));
            Assert.That(draft.ConversationId, Is.EqualTo(FakeAgentToolBudget.ConversationId));
            Assert.That(draft.Payload.GetProperty("changes")[0].GetProperty("descriptionRevision").GetInt32(), Is.EqualTo(3));
        }
    }

    [TestCase("""{"action":"link_item","site":12,"itemKey":"OPS-5"}""")]
    [TestCase("""{"action":"unlink_item","site":12,"itemKey":"OPS-5"}""")]
    [TestCase("""{"action":"link_project","site":12,"projectKey":"OPS"}""")]
    public async Task ProposeSiteChanges_ALocalAgentForOneProject_CannotReachAnotherProject(string change)
    {
        // Arrange
        await using var mcp = await McpHarness.StartForAgentAsync("WEB", AgentScopes);

        // Act
        var (isError, body) = await mcp.CallAsync("propose_site_changes", new { changes = new[] { JsonDocument.Parse(change).RootElement.Clone() } });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(isError, Is.True, body.ToJsonString());
            Assert.That(mcp.Modules.ActionProposals.Creates, Is.Empty);
        }
    }

    [Test]
    public async Task ProposeSiteChanges_ALocalAgentForOneProject_CanLinkItsOwnItemsAndProject()
    {
        // Arrange
        await using var mcp = await McpHarness.StartForAgentAsync("WEB", AgentScopes);

        // Act
        var (isError, body) = await mcp.CallAsync("propose_site_changes", new
        {
            changes = new object[] { new { action = "link_item", site = 12, itemKey = "WEB-5" }, new { action = "link_project", site = 12, projectKey = "web" } },
        });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(isError, Is.False, body.ToJsonString());
            Assert.That(mcp.Modules.ActionProposals.Creates, Has.Count.EqualTo(1));
        }
    }

    [Test]
    public async Task ProposeSiteChanges_AnOrganizationJob_RemembersTheProjectsItTouched()
    {
        // Arrange
        await using var mcp = await McpHarness.StartForOrganizationJobAsync(AgentScopes);

        // Act
        var (isError, body) = await mcp.CallAsync("propose_site_changes", new
        {
            changes = new object[] { new { action = "link_item", site = 12, itemKey = "WEB-5" }, new { action = "link_project", site = 12, projectKey = "OPS" } },
        });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(isError, Is.False, body.ToJsonString());
            Assert.That(mcp.Modules.ConversationReads.Calls.Single().ProjectKeys, Is.EquivalentTo(new[] { "WEB", "OPS" }));
        }
    }

    [Test]
    public async Task ProposeSiteChanges_WhenTheCreatorRefuses_ForwardsTheFailure()
    {
        // Arrange
        await using var mcp = await McpHarness.StartForAgentAsync("WEB", AgentScopes);
        mcp.Modules.ActionProposals.OnCreate = _ => new Failure(FailureKind.Forbidden, AiErrorCodes.Forbidden, "訪客不能改網站。");

        // Act
        var (isError, body) = await mcp.CallAsync("propose_site_changes", new { changes = new object[] { new { action = "create", name = "站" } } });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(isError, Is.True);
            Assert.That(body["error"]?.GetValue<string>(), Does.Contain("訪客"));
        }
    }

    [TestCase("""{"changes":[{"action":"create","name":"x","surprise":1}]}""")]
    [TestCase("""{"changes":["create"]}""")]
    [TestCase("""{"reason":"沒給 changes"}""")]
    public async Task ProposeSiteChanges_BadShapes_AreRejectedWithoutCallingTheCreator(string json)
    {
        // Arrange
        await using var mcp = await McpHarness.StartForAgentAsync("WEB", AgentScopes);

        // Act
        var (isError, _) = await mcp.CallAsync("propose_site_changes", JsonDocument.Parse(json).RootElement.Clone());

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(isError, Is.True);
            Assert.That(mcp.Modules.ActionProposals.Creates, Is.Empty);
        }
    }

    [Test]
    public async Task ListTools_AnOAuthGrant_ListsTheReadSiteToolsButNotThePropose()
    {
        // Arrange
        await using var mcp = await McpHarness.StartAsync(AccessTokenScope.ItemsRead);

        // Act
        var tools = (await mcp.Client.ListToolsAsync()).Select(tool => tool.Name).ToArray();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(tools, Does.Contain("list_sites").And.Contain("get_site"));
            Assert.That(tools, Does.Not.Contain("propose_site_changes"));
        }
    }

    [Test]
    public async Task GetItem_CarriesTheSitesTheItemIsLinkedTo()
    {
        // Arrange
        await using var mcp = await McpHarness.StartAsync(AccessTokenScope.ItemsRead);
        mcp.Modules.Sites.OnListFor = _ => new List<SiteSummary> { SiteSamples.Summary(), SiteSamples.Summary(13, "舊站", null, archived: true) };

        // Act
        var (isError, body) = await mcp.CallAsync("get_item", new { itemKey = "WEB-1" });

        // Assert
        var sites = body["sites"]!.AsArray();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(isError, Is.False, body.ToJsonString());
            Assert.That(sites, Has.Count.EqualTo(2));
            Assert.That(sites[0]!["number"]?.GetValue<long>(), Is.EqualTo(12));
            Assert.That(sites[1]!["archived"]?.GetValue<bool>(), Is.True);
            Assert.That(mcp.Modules.Sites.Calls.Single(call => call.Name == "ListForItemAsync").Arguments[0], Is.EqualTo("WEB-1"));
        }
    }

    [Test]
    public async Task GetItem_WhenTheSitesCannotBeRead_ReturnsAnEmptyArrayAndStillSucceeds()
    {
        // Arrange
        await using var mcp = await McpHarness.StartAsync(AccessTokenScope.ItemsRead);
        mcp.Modules.Sites.OnListFor = _ => new Failure(FailureKind.NotFound, "item.not_found", "找不到。");

        // Act
        var (isError, body) = await mcp.CallAsync("get_item", new { itemKey = "WEB-1" });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(isError, Is.False, body.ToJsonString());
            Assert.That(body["sites"]!.AsArray(), Is.Empty);
        }
    }
}
