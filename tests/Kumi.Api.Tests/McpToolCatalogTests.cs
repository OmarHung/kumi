using System.Text.Json;
using ModelContextProtocol.Protocol;
using Kumi.Ai;
using Kumi.Api.Tests.Support;
using Kumi.Identity;

namespace Kumi.Api.Tests;

/// <summary>工具清單：名稱與範圍是對外的合約，參數的 Schema 只能用允許的關鍵字。</summary>
[TestFixture]
public sealed class McpToolCatalogTests
{
    private static readonly IReadOnlyDictionary<string, (AccessTokenScope Scope, bool ReadOnly)> Expected =
        new Dictionary<string, (AccessTokenScope, bool)>
        {
            ["list_projects"] = (AccessTokenScope.ItemsRead, true),
            ["search_items"] = (AccessTokenScope.ItemsRead, true),
            ["list_items"] = (AccessTokenScope.ItemsRead, true),
            ["my_work"] = (AccessTokenScope.ItemsRead, true),
            ["find_items"] = (AccessTokenScope.ItemsRead, true),
            ["get_item"] = (AccessTokenScope.ItemsRead, true),
            ["create_item"] = (AccessTokenScope.ItemsWrite, false),
            ["update_item"] = (AccessTokenScope.ItemsWrite, false),
            ["move_item"] = (AccessTokenScope.ItemsWrite, false),
            ["add_comment"] = (AccessTokenScope.ItemsWrite, false),
            ["get_blueprint"] = (AccessTokenScope.BlueprintRead, true),
            ["list_templates"] = (AccessTokenScope.BlueprintRead, true),
            ["get_template"] = (AccessTokenScope.BlueprintRead, true),
            ["describe_usage"] = (AccessTokenScope.BlueprintRead, true),
            ["preview_changeset"] = (AccessTokenScope.BlueprintRead, true),
            ["get_changeset"] = (AccessTokenScope.BlueprintRead, true),
            ["propose_changeset"] = (AccessTokenScope.BlueprintWrite, false),
            ["propose_item_changes"] = (AccessTokenScope.AgentRun, false),
            ["propose_project"] = (AccessTokenScope.AgentRun, false),
            ["get_project"] = (AccessTokenScope.ItemsRead, true),
            ["list_people"] = (AccessTokenScope.ItemsRead, true),
            ["propose_member_changes"] = (AccessTokenScope.AgentRun, false),
            ["propose_item_deletions"] = (AccessTokenScope.AgentRun, false),
            ["propose_bulk_item_changes"] = (AccessTokenScope.AgentRun, false),
            ["withdraw_proposal"] = (AccessTokenScope.AgentRun, false),
            ["list_comments"] = (AccessTokenScope.ItemsRead, true),
            ["list_deleted_items"] = (AccessTokenScope.ItemsRead, true),
            ["get_project_info"] = (AccessTokenScope.ItemsRead, true),
            ["get_planning"] = (AccessTokenScope.ItemsRead, true),
            ["propose_planning_changes"] = (AccessTokenScope.AgentRun, false),
            ["propose_comment_changes"] = (AccessTokenScope.AgentRun, false),
            ["propose_item_restores"] = (AccessTokenScope.AgentRun, false),
            ["propose_project_changes"] = (AccessTokenScope.AgentRun, false),
            ["list_spaces"] = (AccessTokenScope.ItemsRead, true),
            ["get_page_tree"] = (AccessTokenScope.ItemsRead, true),
            ["get_page"] = (AccessTokenScope.ItemsRead, true),
            ["list_page_trash"] = (AccessTokenScope.ItemsRead, true),
            ["list_saved_views"] = (AccessTokenScope.ItemsRead, true),
            ["list_description_templates"] = (AccessTokenScope.ItemsRead, true),
            ["get_overview"] = (AccessTokenScope.ItemsRead, true),
            ["list_notifications"] = (AccessTokenScope.ItemsRead, true),
            ["list_changesets"] = (AccessTokenScope.ItemsRead, true),
            ["propose_knowledge_changes"] = (AccessTokenScope.AgentRun, false),
            ["propose_people_changes"] = (AccessTokenScope.AgentRun, false),
            ["propose_attachment_changes"] = (AccessTokenScope.AgentRun, false),
            ["propose_saved_view_changes"] = (AccessTokenScope.AgentRun, false),
            ["propose_description_template_changes"] = (AccessTokenScope.AgentRun, false),
            ["list_sites"] = (AccessTokenScope.ItemsRead, true),
            ["get_site"] = (AccessTokenScope.ItemsRead, true),
            ["propose_site_changes"] = (AccessTokenScope.AgentRun, false),
        };

    private static readonly string[] AgentOnlyTools =
    [
        "propose_item_changes", "propose_project", "propose_member_changes", "propose_item_deletions", "propose_bulk_item_changes", "withdraw_proposal",
        "propose_planning_changes", "propose_comment_changes", "propose_item_restores", "propose_project_changes",
        "propose_knowledge_changes", "propose_people_changes", "propose_attachment_changes", "propose_saved_view_changes", "propose_description_template_changes", "propose_site_changes",
    ];

    // CLAUDE.md：JSON Schema 只能用這幾個關鍵字（同一份 Schema 要能直接拿去約束語言模型的輸出），description 是說明，不算約束。
    private static readonly HashSet<string> AllowedKeywords =
        ["type", "properties", "required", "additionalProperties", "items", "enum", "const", "$ref", "description"];

    [Test]
    public async Task ListTools_ReturnsTheNonAgentToolsForAnOAuthGrant_WithoutTheAgentOnlyOnes()
    {
        // Arrange
        await using var mcp = await McpHarness.StartAsync();

        // Act
        var tools = await mcp.Client.ListToolsAsync();

        // Assert
        Assert.That(tools.Select(tool => tool.Name), Is.EquivalentTo(Expected.Keys.Where(name => !AgentOnlyTools.Contains(name))));
    }

    [Test]
    public async Task ListTools_LocalAgentToken_ReturnsOnlyTheLocalAgentTools()
    {
        // Arrange
        await using var mcp = await McpHarness.StartForAgentAsync("WEB", [.. AccessTokenScopes.All]);

        // Act
        var tools = await mcp.Client.ListToolsAsync();

        // Assert
        Assert.That(tools.Select(tool => tool.Name), Is.EquivalentTo(LocalAgentTools.Allowed));
    }

    [Test]
    public async Task ListTools_OnlyListsToolsTheTokensScopesCover()
    {
        // Arrange
        await using var mcp = await McpHarness.StartAsync(AccessTokenScope.ItemsRead, AccessTokenScope.BlueprintRead);

        // Act
        var tools = await mcp.Client.ListToolsAsync();

        // Assert
        Assert.That(
            tools.Select(tool => tool.Name),
            Is.EquivalentTo(Expected.Where(pair => pair.Value.Scope is AccessTokenScope.ItemsRead or AccessTokenScope.BlueprintRead).Select(pair => pair.Key)));
    }

    [Test]
    public async Task ListTools_ATokenWithoutAgentRun_NeverSeesTheProposeTools()
    {
        // Arrange：OAuth 授權發的權杖沒有 agent:run。
        await using var mcp = await McpHarness.StartAsync([.. AccessTokenScopes.Grantable]);

        // Act
        var tools = await mcp.Client.ListToolsAsync();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(tools.Select(tool => tool.Name), Does.Not.Contain("propose_item_changes").And.Not.Contain("propose_project").And.Not.Contain("propose_member_changes").And.Not.Contain("propose_item_deletions").And.Not.Contain("propose_bulk_item_changes").And.Not.Contain("withdraw_proposal"));
            Assert.That(tools, Has.Count.EqualTo(Expected.Count - AgentOnlyTools.Length));
        }
    }

    [Test]
    public async Task ListTools_EveryToolHasAChineseDescriptionAndAnObjectSchemaThatRejectsExtraProperties()
    {
        // Arrange
        await using var mcp = await McpHarness.StartAsync();

        // Act
        var tools = await mcp.Client.ListToolsAsync();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            foreach (var tool in tools)
            {
                var schema = tool.ProtocolTool.InputSchema;
                Assert.That(tool.Description, Does.Match("[一-鿿]"), $"{tool.Name} 的描述要用繁體中文");
                Assert.That(schema.GetProperty("type").GetString(), Is.EqualTo("object"), tool.Name);
                Assert.That(schema.GetProperty("additionalProperties").ValueKind, Is.EqualTo(JsonValueKind.False), tool.Name);
            }
        }
    }

    [Test]
    public async Task ListTools_SchemasUseOnlyTheAllowedKeywords_AndEveryPropertyIsDescribed()
    {
        // Arrange
        await using var mcp = await McpHarness.StartAsync();

        // Act
        var tools = await mcp.Client.ListToolsAsync();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            foreach (var tool in tools)
            {
                AssertAllowedKeywords(tool.ProtocolTool.InputSchema, tool.Name);
                foreach (var property in tool.ProtocolTool.InputSchema.GetProperty("properties").EnumerateObject())
                {
                    Assert.That(property.Value.TryGetProperty("description", out _), Is.True, $"{tool.Name}.{property.Name} 要有說明");
                }
            }
        }
    }

    [Test]
    public async Task ListTools_ReadOnlyHintFollowsWhetherTheToolWrites()
    {
        // Arrange
        await using var mcp = await McpHarness.StartAsync();

        // Act
        var tools = await mcp.Client.ListToolsAsync();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            foreach (var tool in tools)
            {
                Assert.That(tool.ProtocolTool.Annotations?.ReadOnlyHint, Is.EqualTo(Expected[tool.Name].ReadOnly), tool.Name);
                Assert.That(tool.ProtocolTool.Annotations?.DestructiveHint, Is.False, tool.Name);
            }
        }
    }

    [Test]
    public async Task EveryTool_RefusesWhenTheTokenLacksItsScope_WithoutTouchingAnyModule()
    {
        // Arrange：每個工具各用一把「除了它的範圍以外都有」的權杖。
        foreach (var (name, (scope, _)) in Expected)
        {
            var others = McpTesting.AllScopes.Where(other => other != scope).ToArray();
            await using var mcp = await McpHarness.StartAsync(others);

            // Act
            var (isError, body) = await mcp.CallAsync(name, ValidArgumentsFor(name));

            // Assert
            using (Assert.EnterMultipleScope())
            {
                Assert.That(isError, Is.True, name);
                Assert.That(body["error"]?.GetValue<string>(), Does.Contain(AccessTokenScopes.NameOf(scope)).And.Contain("我的帳號"), name);
                Assert.That(mcp.Modules.Items.GetCalls, Is.Empty, name);
                Assert.That(mcp.Modules.Changes.TotalCalls, Is.Zero, name);
                Assert.That(mcp.Modules.Projects.ListCalls, Is.Empty, name);
            }
        }
    }

    private static void AssertAllowedKeywords(JsonElement schema, string tool)
    {
        if (schema.ValueKind != JsonValueKind.Object)
        {
            return;
        }

        foreach (var property in schema.EnumerateObject())
        {
            // properties 底下的名字是參數名稱，不是關鍵字；它們的值才是子 Schema。
            if (property.Name == "properties")
            {
                foreach (var parameter in property.Value.EnumerateObject())
                {
                    AssertAllowedKeywords(parameter.Value, tool);
                }

                continue;
            }

            Assert.That(AllowedKeywords, Does.Contain(property.Name), $"{tool} 的 Schema 用了不允許的關鍵字 {property.Name}");
            if (property.Name == "items")
            {
                AssertAllowedKeywords(property.Value, tool);
            }
        }
    }

    /// <summary>每個工具的一組合格參數：範圍不夠的測試要證明是被範圍擋下，不是被參數擋下。</summary>
    public static object ValidArgumentsFor(string tool) => tool switch
    {
        "search_items" => new { query = "首頁" },
        "list_items" or "get_blueprint" or "describe_usage" => new { projectKey = "WEB" },
        "get_item" => new { itemKey = "WEB-1" },
        "create_item" => new { projectKey = "WEB", type = "task", title = "新項目" },
        "update_item" => new { itemKey = "WEB-1", title = "新標題" },
        "move_item" => new { itemKey = "WEB-1", state = "doing" },
        "add_comment" => new { itemKey = "WEB-1", body = "好" },
        "get_template" => new { templateKey = "simple_tasks" },
        "propose_item_changes" => new { projectKey = "WEB", itemKey = "WEB-1", changes = new[] { new { field = "title", value = "x" } } },
        "preview_changeset" or "propose_changeset" => new { projectKey = "WEB", changeset = new { baseVersion = 1 } },
        "get_changeset" => new { projectKey = "WEB", number = 1 },
        "get_site" => new { number = 12 },
        _ => new { },
    };
}
