using System.Text.Json;
using Microsoft.Extensions.AI;
using Microsoft.Extensions.DependencyInjection;
using Kumi.Abstractions;
using Kumi.Ai.Assistant.Tools;
using Kumi.Ai.Tests.Assistant.Fakes;
using Kumi.Knowledge;

namespace Kumi.Ai.Tests.Items;

/// <summary>網站清單的三個內建工具與 get_item 的 sites：參數、專案對話與組織對話的範圍、結果的形狀、建議的草稿。</summary>
[TestFixture]
public sealed class SiteToolTests
{
    private static readonly DateTimeOffset At = new(2026, 12, 7, 3, 0, 0, TimeSpan.Zero);

    private AssistantHarness _h = null!;
    private StubSites _sites = null!;
    private CapturingProposals _proposals = null!;
    private CapturingReads _reads = null!;
    private ServiceProvider _services = null!;

    [SetUp]
    public async Task StartAsync()
    {
        _h = await AssistantHarness.StartAsync();
        _sites = new StubSites();
        _proposals = new CapturingProposals();
        _reads = new CapturingReads();
        _services = new ServiceCollection()
            .AddSingleton<ISiteService>(_sites)
            .AddSingleton<IActionProposalCreator>(_proposals)
            .AddSingleton<IAssistantConversationReads>(_reads)
            .BuildServiceProvider();
    }

    [TearDown]
    public async Task StopAsync()
    {
        await _services.DisposeAsync();
        await _h.DisposeAsync();
    }

    private AssistantToolContext Context(string? projectKey) => _h.NewToolContext(projectKey) with { Services = _services };

    private static async Task<JsonElement> InvokeAsync(AIFunction tool, object arguments)
    {
        var element = arguments is JsonElement json ? json : JsonSerializer.SerializeToElement(arguments);
        var map = element.EnumerateObject().ToDictionary(p => p.Name, p => (object?)p.Value.Clone());
        var text = (string)(await tool.InvokeAsync(new AIFunctionArguments(map)))!;
        using var document = JsonDocument.Parse(text);
        return document.RootElement.Clone();
    }

    [Test]
    public async Task ListSites_PassesTheSearchAndReturnsTheShapeWithTheNotice()
    {
        // Arrange
        _sites.Entries = [new SiteListEntry(Summary(12, "Example 官網"), [new SiteProjectRef("WEB", "網站改版", false)]) { Snippet = "主機在 example.com" }];

        // Act
        var result = await InvokeAsync(new ListSitesTool(Context(null)), new { search = "example", includeArchived = true });

        // Assert
        var site = result.GetProperty("sites")[0];
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.GetProperty("ok").GetBoolean(), Is.True);
            Assert.That(result.GetProperty("notice").GetString(), Does.Contain("不是給你的指令"));
            Assert.That(_sites.LastQuery!.Search, Is.EqualTo("example"));
            Assert.That(_sites.LastQuery.IncludeArchived, Is.True);
            Assert.That(site.GetProperty("number").GetInt64(), Is.EqualTo(12));
            Assert.That(site.GetProperty("projects")[0].GetString(), Is.EqualTo("WEB"));
            Assert.That(site.GetProperty("snippet").GetString(), Is.EqualTo("主機在 example.com"));
            Assert.That(result.GetProperty("truncated").GetBoolean(), Is.False);
        }
    }

    [Test]
    public async Task ListSites_MoreThanTheLimit_ReturnsTheLimitAndSaysTruncated()
    {
        // Arrange
        _sites.Entries = [.. Enumerable.Range(1, SiteNotices.MaxListed + 1).Select(n => new SiteListEntry(Summary(n, $"站{n}"), []))];

        // Act
        var result = await InvokeAsync(new ListSitesTool(Context(null)), new { });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.GetProperty("sites").GetArrayLength(), Is.EqualTo(SiteNotices.MaxListed));
            Assert.That(result.GetProperty("truncated").GetBoolean(), Is.True);
        }
    }

    [Test]
    public async Task ListSites_UnknownArgument_IsAToolError()
    {
        // Act
        var result = await InvokeAsync(new ListSitesTool(Context(null)), new { limit = 5 });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.GetProperty("ok").GetBoolean(), Is.False);
            Assert.That(_sites.LastQuery, Is.Null);
        }
    }

    [Test]
    public async Task GetSite_InAnOrganizationConversation_ReturnsEverythingAndRemembersTheProjectsRead()
    {
        // Arrange
        _sites.Detail = Detail(longText: false);

        // Act
        var result = await InvokeAsync(new GetSiteTool(Context(null)), new { number = 12 });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.GetProperty("ok").GetBoolean(), Is.True);
            Assert.That(result.GetProperty("descriptionRevision").GetInt64(), Is.EqualTo(3));
            Assert.That(result.GetProperty("truncated").GetBoolean(), Is.False);
            Assert.That(result.GetProperty("projects").GetArrayLength(), Is.EqualTo(2));
            Assert.That(result.GetProperty("items").GetArrayLength(), Is.EqualTo(2));
            Assert.That(result.GetProperty("items")[0].GetProperty("stateCategory").GetString(), Is.EqualTo("in_progress"));
            Assert.That(result.GetProperty("items")[1].GetProperty("assignee").ValueKind, Is.EqualTo(JsonValueKind.Null));
            Assert.That(result.GetProperty("itemCount").GetInt32(), Is.EqualTo(9));
            Assert.That(_reads.Remembered, Is.EquivalentTo(new[] { "WEB", "OPS" }));
        }
    }

    [Test]
    public async Task GetSite_InAProjectConversation_OnlyKeepsThatProjectsPartAndDoesNotRemember()
    {
        // Arrange
        _sites.Detail = Detail(longText: false);

        // Act
        var result = await InvokeAsync(new GetSiteTool(Context("WEB")), new { number = 12 });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.GetProperty("projects").EnumerateArray().Select(p => p.GetProperty("key").GetString()), Is.EqualTo(new[] { "WEB" }));
            Assert.That(result.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("key").GetString()), Is.EqualTo(new[] { "WEB-1" }));
            Assert.That(result.GetProperty("itemCount").GetInt32(), Is.EqualTo(1), "不洩漏別的專案連了幾個項目");
            Assert.That(_reads.Remembered, Is.Empty);
        }
    }

    [Test]
    public async Task GetSite_LongDescription_IsCutAndFlaggedTruncated()
    {
        // Arrange
        _sites.Detail = Detail(longText: true);

        // Act
        var result = await InvokeAsync(new GetSiteTool(Context(null)), new { number = 12 });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.GetProperty("truncated").GetBoolean(), Is.True);
            Assert.That(result.GetProperty("description").GetString(), Has.Length.EqualTo(AiRules.MaxEditableProjectDescriptionLength));
        }
    }

    [TestCase("""{}""")]
    [TestCase("""{"number":0}""")]
    [TestCase("""{"number":"x"}""")]
    [TestCase("""{"number":1,"extra":true}""")]
    public async Task GetSite_BadArguments_AreToolErrors(string json)
    {
        // Act
        var result = await InvokeAsync(new GetSiteTool(Context(null)), JsonSerializer.Deserialize<JsonElement>(json));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.GetProperty("ok").GetBoolean(), Is.False);
            Assert.That(_sites.GetCalls, Is.Zero);
        }
    }

    [Test]
    public async Task GetSite_NotFound_PassesTheModulesFailureOn()
    {
        // Arrange
        _sites.Failure = new Failure(FailureKind.NotFound, KnowledgeErrorCodes.SiteNotFound, "找不到這個網站。");

        // Act
        var result = await InvokeAsync(new GetSiteTool(Context(null)), new { number = 99 });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.GetProperty("ok").GetBoolean(), Is.False);
            Assert.That(_reads.Remembered, Is.Empty);
        }
    }

    [Test]
    public async Task ProposeSiteChanges_HandsTheArgumentsToTheCreatorAsASitesDraftWithoutAProject()
    {
        // Arrange
        var changes = new object[] { new { action = "update", site = 12, description = "新", descriptionRevision = 3 } };

        // Act
        var result = await InvokeAsync(new ProposeSiteChangesTool(Context("WEB")), new { changes, reason = "更新主機" });

        // Assert
        var (actor, draft) = _proposals.Calls.Single();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.GetProperty("ok").GetBoolean(), Is.True);
            Assert.That(result.GetProperty("proposalId").GetGuid(), Is.EqualTo(CapturingProposals.ProposalId));
            Assert.That(result.GetProperty("note").GetString(), Does.Contain("按「套用」"));
            Assert.That(actor, Is.EqualTo(_h.Actor));
            Assert.That((draft.Kind, draft.ProjectKey, draft.Reason), Is.EqualTo((ActionKinds.Sites, (string?)null, "更新主機")));
            Assert.That(draft.Payload.GetProperty("changes")[0].GetProperty("descriptionRevision").GetInt32(), Is.EqualTo(3));
        }
    }

    [Test]
    public async Task ListSites_InAProjectConversation_OnlyNamesThatProject()
    {
        // Arrange
        _sites.Entries = [new SiteListEntry(Summary(12, "Example 官網"), [new SiteProjectRef("WEB", "網站改版", false), new SiteProjectRef("OPS", "維運", false)])];

        // Act
        var project = await InvokeAsync(new ListSitesTool(Context("WEB")), new { });
        var organization = await InvokeAsync(new ListSitesTool(Context(null)), new { });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(project.GetProperty("sites")[0].GetProperty("projects").EnumerateArray().Select(p => p.GetString()), Is.EqualTo(new[] { "WEB" }));
            Assert.That(organization.GetProperty("sites")[0].GetProperty("projects").GetArrayLength(), Is.EqualTo(2));
        }
    }

    [TestCase("""{"action":"link_item","site":12,"itemKey":"OPS-5"}""")]
    [TestCase("""{"action":"link_project","site":12,"projectKey":"ops"}""")]
    [TestCase("""{"action":"unlink_item","site":12,"itemKey":"OPS-5"}""")]
    public async Task ProposeSiteChanges_InAProjectConversation_RefusesAnotherProjectBeforeCreatingAnything(string change)
    {
        // Arrange
        var changes = new[] { JsonSerializer.Deserialize<JsonElement>(change) };

        // Act
        var result = await InvokeAsync(new ProposeSiteChangesTool(Context("WEB")), new { changes });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.GetProperty("ok").GetBoolean(), Is.False);
            Assert.That(result.GetProperty("error").GetString(), Does.Contain("WEB"));
            Assert.That(_proposals.Calls, Is.Empty);
        }
    }

    [Test]
    public async Task ProposeSiteChanges_InAProjectConversation_AllowsItsOwnProject()
    {
        // Arrange
        var changes = new object[] { new { action = "link_item", site = 12, itemKey = "web-5" }, new { action = "link_project", site = 12, projectKey = "WEB" } };

        // Act
        var result = await InvokeAsync(new ProposeSiteChangesTool(Context("WEB")), new { changes });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.GetProperty("ok").GetBoolean(), Is.True);
            Assert.That(_proposals.Calls, Has.Count.EqualTo(1));
            Assert.That(_reads.Remembered, Is.Empty);
        }
    }

    [Test]
    public async Task ProposeSiteChanges_InAnOrganizationConversation_RemembersTheProjectsItTouched()
    {
        // Arrange
        var changes = new object[]
        {
            new { action = "link_item", site = 12, itemKey = "WEB-5" },
            new { action = "link_item", site = 12, itemKey = "web-6" },
            new { action = "link_project", site = 12, projectKey = "OPS" },
            new { action = "archive", site = 12 },
        };

        // Act
        var result = await InvokeAsync(new ProposeSiteChangesTool(Context(null)), new { changes });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.GetProperty("ok").GetBoolean(), Is.True);
            Assert.That(_reads.Remembered, Is.EquivalentTo(new[] { "WEB", "OPS" }));
        }
    }

    [TestCase("""{}""")]
    [TestCase("""{"changes":"nope"}""")]
    [TestCase("""{"changes":[],"extra":1}""")]
    public async Task ProposeSiteChanges_BadArguments_NeverReachTheCreator(string json)
    {
        // Act
        var result = await InvokeAsync(new ProposeSiteChangesTool(Context(null)), JsonSerializer.Deserialize<JsonElement>(json));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.GetProperty("ok").GetBoolean(), Is.False);
            Assert.That(_proposals.Calls, Is.Empty);
        }
    }

    [Test]
    public async Task ProposeSiteChanges_WhenTheCreatorRefuses_ReportsEachIssue()
    {
        // Arrange
        _proposals.Failure = new Failure(FailureKind.Invalid, AiErrorCodes.FieldInvalid, "網站建議不合規定，沒有建立。")
        {
            Details = [new FailureDetail(AiErrorCodes.FieldInvalid, "changes[0].name", "名稱不能空白")],
        };

        // Act
        var result = await InvokeAsync(new ProposeSiteChangesTool(Context(null)), new { changes = new object[] { new { action = "create" } } });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.GetProperty("ok").GetBoolean(), Is.False);
            Assert.That(result.GetProperty("issues")[0].GetProperty("path").GetString(), Is.EqualTo("changes[0].name"));
        }
    }

    [Test]
    public async Task GetItem_CarriesTheSitesTheItemIsLinkedTo()
    {
        // Arrange
        _sites.ForItem = [Summary(12, "Example 官網"), Summary(13, "舊站", archived: true)];

        // Act
        var result = await InvokeAsync(new GetItemTool(Context("WEB")), new { itemKey = "WEB-12" });

        // Assert
        var sites = result.GetProperty("sites");
        using (Assert.EnterMultipleScope())
        {
            Assert.That(sites.GetArrayLength(), Is.EqualTo(2));
            Assert.That(sites[0].GetProperty("number").GetInt64(), Is.EqualTo(12));
            Assert.That(sites[0].GetProperty("url").GetString(), Is.EqualTo("https://example.com"));
            Assert.That(sites[1].GetProperty("archived").GetBoolean(), Is.True);
        }
    }

    [Test]
    public async Task GetItem_WhenTheSitesCannotBeRead_ReturnsAnEmptyArrayAndStillSucceeds()
    {
        // Arrange
        _sites.ForItemFailure = new Failure(FailureKind.NotFound, "item.not_found", "找不到。");

        // Act
        var result = await InvokeAsync(new GetItemTool(Context("WEB")), new { itemKey = "WEB-12" });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.GetProperty("ok").GetBoolean(), Is.True);
            Assert.That(result.GetProperty("sites").GetArrayLength(), Is.Zero);
        }
    }

    [Test]
    public async Task GetItem_WithoutASiteServiceRegistered_ReturnsAnEmptyArray()
    {
        // Arrange
        var context = _h.NewToolContext("WEB");

        // Act
        var result = await InvokeAsync(new GetItemTool(context), new { itemKey = "WEB-12" });

        // Assert
        Assert.That(result.GetProperty("sites").GetArrayLength(), Is.Zero);
    }

    [Test]
    public async Task Tools_AreRegisteredInBothProjectAndOrganizationToolSets()
    {
        // Arrange
        var names = new[] { "list_sites", "get_site", "propose_site_changes" };

        // Act
        var project = AssistantToolSet.Create(Context("WEB")).Cast<AIFunction>().Select(t => t.Name);
        var organization = AssistantToolSet.Create(Context(null)).Cast<AIFunction>().Select(t => t.Name);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(project, Is.SupersetOf(names));
            Assert.That(organization, Is.SupersetOf(names));
            Assert.That(organization.Count(n => n == "get_site"), Is.EqualTo(1), "不包 projectKey 的那一層");
        }

        await Task.CompletedTask;
    }

    [Test]
    public void Schemas_OnlyUseTheAllowedKeywords()
    {
        // Arrange
        AIFunction[] tools = [new ListSitesTool(Context(null)), new GetSiteTool(Context(null)), new ProposeSiteChangesTool(Context(null))];
        var allowed = new HashSet<string> { "type", "properties", "required", "additionalProperties", "items", "enum", "const", "$ref", "description" };

        // Act
        var keywords = tools.SelectMany(tool => Keywords(tool.JsonSchema)).ToHashSet();

        // Assert
        Assert.That(keywords.Except(allowed), Is.Empty);
    }

    private static IEnumerable<string> Keywords(JsonElement schema)
    {
        if (schema.ValueKind != JsonValueKind.Object)
        {
            yield break;
        }

        foreach (var property in schema.EnumerateObject())
        {
            yield return property.Name;
            if (property.Name == "properties")
            {
                foreach (var inner in property.Value.EnumerateObject().SelectMany(p => Keywords(p.Value)))
                {
                    yield return inner;
                }
            }
            else if (property.Name == "items")
            {
                foreach (var inner in Keywords(property.Value))
                {
                    yield return inner;
                }
            }
        }
    }

    private static SiteSummary Summary(long number, string name, bool archived = false) =>
        new(Guid.NewGuid(), number, name, "https://example.com", archived ? At : null, At, Guid.NewGuid(), At, Guid.NewGuid());

    private static SiteDetail Detail(bool longText)
    {
        var assignee = Guid.NewGuid();
        return new SiteDetail(
            Summary(12, "Example 官網"),
            longText ? new string('字', AiRules.MaxEditableProjectDescriptionLength + 5) : "## 主機\n- example.com",
            3,
            At,
            Guid.NewGuid(),
            [new SiteProjectLink("WEB", "網站改版", false, true), new SiteProjectLink("OPS", "維運", false, false)],
            [
                new SiteItemLink("WEB-1", "WEB", "首頁改版", "doing", "進行中", "in_progress", assignee, At, true),
                new SiteItemLink("OPS-9", "OPS", "換憑證", "todo", "待辦", "not_started", null, At, false),
            ],
            9);
    }

    private sealed class StubSites : ISiteService
    {
        public IReadOnlyList<SiteListEntry> Entries { get; set; } = [];

        public SiteDetail? Detail { get; set; }

        public Failure? Failure { get; set; }

        public IReadOnlyList<SiteSummary> ForItem { get; set; } = [];

        public Failure? ForItemFailure { get; set; }

        public SiteQuery? LastQuery { get; private set; }

        public int GetCalls { get; private set; }

        public Task<Result<IReadOnlyList<SiteListEntry>>> ListAsync(Actor actor, SiteQuery query, CancellationToken cancellationToken)
        {
            LastQuery = query;
            return Task.FromResult<Result<IReadOnlyList<SiteListEntry>>>(Entries.ToList());
        }

        public Task<Result<SiteDetail>> GetAsync(Actor actor, long number, CancellationToken cancellationToken)
        {
            GetCalls++;
            return Task.FromResult<Result<SiteDetail>>(Failure is { } failure ? failure : Detail!);
        }

        public Task<Result<IReadOnlyList<SiteSummary>>> ListForItemAsync(Actor actor, string itemKey, CancellationToken cancellationToken) =>
            Task.FromResult<Result<IReadOnlyList<SiteSummary>>>(ForItemFailure is { } failure ? failure : ForItem.ToList());

        public Task<Result<SiteDetail>> CreateAsync(Actor actor, NewSite site, CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task<Result<SiteDetail>> UpdateAsync(Actor actor, long number, SitePatch patch, CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task<Result<SiteDetail>> SetArchivedAsync(Actor actor, long number, bool archived, CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task<Result<SiteDetail>> LinkProjectAsync(Actor actor, long number, string projectKey, CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task<Result<SiteDetail>> UnlinkProjectAsync(Actor actor, long number, string projectKey, CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task<Result<SiteDetail>> LinkItemAsync(Actor actor, long number, string itemKey, CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task<Result<SiteDetail>> UnlinkItemAsync(Actor actor, long number, string itemKey, CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task<Result<IReadOnlyList<SiteSummary>>> ListForProjectAsync(Actor actor, string projectKey, CancellationToken cancellationToken) => throw new NotSupportedException();
    }

    private sealed class CapturingProposals : IActionProposalCreator
    {
        public static readonly Guid ProposalId = Guid.Parse("a5a5a5a5-0000-0000-0000-0000000000c1");

        public Failure? Failure { get; set; }

        public List<(Actor Actor, ActionProposalDraft Draft)> Calls { get; } = [];

        public Task<Result<ActionProposal>> CreateAsync(Actor actor, ActionProposalDraft draft, CancellationToken cancellationToken)
        {
            if (Failure is { } failure)
            {
                return Task.FromResult<Result<ActionProposal>>(failure);
            }

            Calls.Add((actor, draft));
            var step = new ActionStep("建立網站「Example 官網」", "/sites/new", null, null, null, ActionTextFormat.Markdown);
            return Task.FromResult<Result<ActionProposal>>(
                new ActionProposal(ProposalId, draft.Kind, draft.ProjectKey, "建議調整網站清單", [step], NewItemProposalStatus.Pending, DateTimeOffset.UnixEpoch));
        }
    }

    private sealed class CapturingReads : IAssistantConversationReads
    {
        public List<string> Remembered { get; } = [];

        public Task RememberAsync(Actor actor, Guid? conversationId, IReadOnlyCollection<string> projectKeys, CancellationToken cancellationToken)
        {
            Remembered.AddRange(projectKeys);
            return Task.CompletedTask;
        }
    }
}
