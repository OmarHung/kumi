using Kumi.Cli.Agent;

namespace Kumi.Cli.Tests.Agent;

[TestFixture]
public sealed class ClaudeCodeTranslatorTests
{
    private const string ValidInit = """{"type":"system","subtype":"init","tools":[],"mcp_servers":[{"name":"kumi","status":"connected"}],"skills":[],"slash_commands":[]}""";

    private static TranslatorRun Play(string fixture) => TranslatorRun.Play(new ClaudeCodeTranslator(), fixture);

    [Test]
    public void Success_TurnsDeltasIntoTextAndKeepsTurnsApart()
    {
        // Act
        var run = Play("claude-success.jsonl");

        // Assert
        Assert.That(run.Text, Is.EqualTo("我先看一下藍圖。\n\n提出變更集。\n\n已提出變更集 #12。"));
    }

    [Test]
    public void Success_ReportsToolsStartedOnceAndFinishedWithTheChangeSetNumber()
    {
        // Act
        var tools = Play("claude-success.jsonl").Tools;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(tools.Select(tool => (tool.CallId, tool.Name, tool.Status)), Is.EqualTo(new[]
            {
                ("toolu_1", "get_blueprint", "running"),
                ("toolu_1", "get_blueprint", "done"),
                ("toolu_2", "propose_changeset", "running"),
                ("toolu_2", "propose_changeset", "done"),
            }), "同一個工具的重複事件不能算兩次");
            Assert.That(tools[1].ChangeSetNumber, Is.Null);
            Assert.That(tools[3].ChangeSetNumber, Is.EqualTo(12));
        }
    }

    [Test]
    public void ItemProposal_Claude_CarriesTheProposalIdOnTheFinishedTool()
    {
        // Act
        var tools = Play("claude-item-proposal.jsonl").Tools;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(tools.Select(tool => (tool.Name, tool.Status)), Is.EqualTo(new[]
            {
                ("get_item", "running"), ("get_item", "done"), ("propose_item_changes", "running"), ("propose_item_changes", "done"),
            }));
            Assert.That(tools[1].ItemProposalId, Is.Null, "get_item 只是一般的進度");
            Assert.That(tools[2].ItemProposalId, Is.Null, "開始時還沒有結果");
            Assert.That(tools[3].ItemProposalId, Is.EqualTo("3f2b8c1e-9a4d-4e6b-8f10-2c5d7a9b0e11"));
        }
    }

    [TestCase("claude-item-proposal-missing.jsonl")]
    [TestCase("claude-item-proposal-bad.jsonl")]
    public void ItemProposal_Claude_WithoutAGuidProposalId_OmitsIt(string fixture)
    {
        // Act
        var done = Play(fixture).Tools.Last();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(done.Status, Is.EqualTo("done"));
            Assert.That(done.ItemProposalId, Is.Null);
        }
    }

    [Test]
    public void NewItemsProposal_Claude_CarriesTheProposalIdOnTheFinishedTool()
    {
        // Act
        var tools = Play("claude-new-items-proposal.jsonl").Tools;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(tools.Last().Name, Is.EqualTo("propose_new_items"));
            Assert.That(tools.Last().Status, Is.EqualTo("done"));
            Assert.That(tools.Last().NewItemProposalId, Is.EqualTo("3f2b8c1e-9a4d-4e6b-8f10-2c5d7a9b0e11"));
            Assert.That(tools.Last().ItemProposalId, Is.Null);
            Assert.That(tools.Take(tools.Count - 1).All(tool => tool.NewItemProposalId is null), Is.True, "開始時與別的工具都不帶");
        }
    }

    [Test]
    public void MemberProposal_Claude_CarriesTheProposalIdOnTheFinishedTool()
    {
        // Act
        var tools = Play("claude-member-proposal.jsonl").Tools;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(tools.Last().Name, Is.EqualTo("propose_member_changes"));
            Assert.That(tools.Last().Status, Is.EqualTo("done"));
            Assert.That(tools.Last().MemberProposalId, Is.EqualTo("3f2b8c1e-9a4d-4e6b-8f10-2c5d7a9b0e11"));
            Assert.That(tools.Last().ItemProposalId, Is.Null);
            Assert.That(tools.Last().NewItemProposalId, Is.Null);
            Assert.That(tools.Take(tools.Count - 1).All(tool => tool.MemberProposalId is null), Is.True, "開始時與別的工具都不帶");
        }
    }

    [TestCase("claude-planning-proposal.jsonl", "propose_planning_changes", "3f2b8c1e-9a4d-4e6b-8f10-2c5d7a9b0e41")]
    [TestCase("claude-project-change-proposal.jsonl", "propose_project_changes", "3f2b8c1e-9a4d-4e6b-8f10-2c5d7a9b0e42")]
    [TestCase("claude-comment-proposal.jsonl", "propose_comment_changes", "3f2b8c1e-9a4d-4e6b-8f10-2c5d7a9b0e43")]
    [TestCase("claude-restore-proposal.jsonl", "propose_item_restores", "3f2b8c1e-9a4d-4e6b-8f10-2c5d7a9b0e44")]
    [TestCase("claude-knowledge-action-proposal.jsonl", "propose_knowledge_changes", "3f2b8c1e-9a4d-4e6b-8f10-2c5d7a9b0e51")]
    [TestCase("claude-people-action-proposal.jsonl", "propose_people_changes", "3f2b8c1e-9a4d-4e6b-8f10-2c5d7a9b0e52")]
    [TestCase("claude-attachment-action-proposal.jsonl", "propose_attachment_changes", "3f2b8c1e-9a4d-4e6b-8f10-2c5d7a9b0e53")]
    [TestCase("claude-saved-view-action-proposal.jsonl", "propose_saved_view_changes", "3f2b8c1e-9a4d-4e6b-8f10-2c5d7a9b0e54")]
    [TestCase("claude-description-template-action-proposal.jsonl", "propose_description_template_changes", "3f2b8c1e-9a4d-4e6b-8f10-2c5d7a9b0e55")]
    [TestCase("claude-site-action-proposal.jsonl", "propose_site_changes", "3f2b8c1e-9a4d-4e6b-8f10-2c5d7a9b0e56")]
    public void ProjectWriteProposal_Claude_CarriesTheGenericProposalIdOnlyOnTheFinishedProposalTool(string fixture, string toolName, string proposalId)
    {
        // Act
        var tools = Play(fixture).Tools;
        var done = tools.Last();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That((done.Name, done.Status), Is.EqualTo((toolName, "done")));
            Assert.That(done.ProposalId, Is.EqualTo(proposalId));
            Assert.That(done.ItemProposalId, Is.Null);
            Assert.That(done.ItemBatchProposalId, Is.Null);
            Assert.That(tools.Take(tools.Count - 1).All(tool => tool.ProposalId is null), Is.True, "開始時與讀取工具（結果裡就算有 proposalId）都不帶");
        }
    }

    [TestCase("claude-deletion-proposal.jsonl", "propose_item_deletions", "3f2b8c1e-9a4d-4e6b-8f10-2c5d7a9b0e22")]
    [TestCase("claude-bulk-proposal.jsonl", "propose_bulk_item_changes", "3f2b8c1e-9a4d-4e6b-8f10-2c5d7a9b0e33")]
    public void RevisionProposal_Claude_CarriesItsOwnProposalIdOnTheFinishedTool(string fixture, string toolName, string proposalId)
    {
        // Act
        var tools = Play(fixture).Tools;
        var done = tools.Last();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That((done.Name, done.Status), Is.EqualTo((toolName, "done")));
            Assert.That(done.ItemDeletionProposalId, Is.EqualTo(toolName == "propose_item_deletions" ? proposalId : null));
            Assert.That(done.ItemBatchProposalId, Is.EqualTo(toolName == "propose_bulk_item_changes" ? proposalId : null));
            Assert.That(done.MemberProposalId, Is.Null);
            Assert.That(done.ItemProposalId, Is.Null);
            Assert.That(done.NewItemProposalId, Is.Null);
            Assert.That(tools.Take(tools.Count - 1).All(tool => tool.ItemDeletionProposalId is null && tool.ItemBatchProposalId is null), Is.True, "開始時與別的工具都不帶");
        }
    }

    [Test]
    public void WithdrawProposal_Claude_IsReportedAsAPlainToolWithoutAProposalId()
    {
        // Act
        var done = Play("claude-withdraw.jsonl").Tools.Last();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That((done.Name, done.Status), Is.EqualTo(("withdraw_proposal", "done")));
            Assert.That(done.ItemDeletionProposalId, Is.Null);
            Assert.That(done.ItemBatchProposalId, Is.Null);
            Assert.That(done.MemberProposalId, Is.Null);
        }
    }

    [Test]
    public void NewItemsProposal_Claude_WithoutAGuidProposalId_OmitsIt()
    {
        // Act
        var done = Play("claude-new-items-proposal-bad.jsonl").Tools.Last();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(done.Status, Is.EqualTo("done"));
            Assert.That(done.NewItemProposalId, Is.Null);
        }
    }

    [Test]
    public void Success_CountsCachedTokensAsInput()
    {
        // Act
        var outcome = Play("claude-success.jsonl").Outcome;

        // Assert
        Assert.That(outcome, Is.EqualTo(new JobOutcome(JobStatus.Complete, null, 160, 55)));
    }

    [Test]
    public void ToolError_BecomesFailedToolWithoutTokensOrPaths()
    {
        // Act
        var run = Play("claude-tool-error.jsonl");

        // Assert
        var failed = run.Tools.Single(tool => tool.Status == "failed");
        using (Assert.EnterMultipleScope())
        {
            Assert.That(failed.Name, Is.EqualTo("preview_changeset"));
            Assert.That(failed.Error, Does.Contain("狀態 review 不存在"));
            Assert.That(failed.Error, Does.Not.Contain("/Users/someone").And.Not.Contain("kmt_abc123"));
            Assert.That(run.Outcome?.Status, Is.EqualTo(JobStatus.Complete), "工具失敗不等於回覆失敗，模型會自己處理");
        }
    }

    [Test]
    public void NotLoggedIn_FailsWithHowToLogIn()
    {
        // Act
        var outcome = Play("claude-not-logged-in.jsonl").Outcome;

        // Assert
        Assert.That(outcome, Is.EqualTo(new JobOutcome(JobStatus.Failed, ClaudeCodeTranslator.NotLoggedInMessage, 0, 0)));
    }

    [Test]
    public void MaxTurns_FailsWithAReasonEvenWhenTheEngineGivesNone()
    {
        // Act
        var outcome = Play("claude-max-turns.jsonl").Outcome;

        // Assert
        Assert.That(outcome, Is.EqualTo(new JobOutcome(JobStatus.Failed, "引擎來回的次數超過上限，已經停下。", 10, 4)));
    }

    [Test]
    public void Init_WithBuiltInTools_AbortsImmediately()
    {
        // Act
        var run = Play("claude-builtin-tools.jsonl");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(run.Aborted, Is.True);
            Assert.That(run.Outcome?.Error, Does.Contain("沒有照預期關掉內建工具"));
            Assert.That(run.Events, Is.Empty, "停下之後不能再把引擎的話轉出去");
        }
    }

    [Test]
    public void Init_WhenMcpIsNotConnected_AbortsImmediately()
    {
        // Act
        var run = Play("claude-mcp-down.jsonl");

        // Assert
        Assert.That(run.Aborted, Is.True);
        Assert.That(run.Outcome?.Error, Does.Contain("連不上 Kumi 的 MCP"));
    }

    [Test]
    public void Result_WithoutStreamingDeltas_UsesTheFinalTextSoNothingIsLost()
    {
        // Arrange
        var translator = new ClaudeCodeTranslator();
        translator.Feed(ValidInit);

        // Act
        var step = translator.Feed("""{"type":"result","subtype":"success","is_error":false,"result":"全文","usage":{"input_tokens":1,"output_tokens":2}}""");

        // Assert
        Assert.That(step.Events, Is.EqualTo(new AgentEvent[] { new TextEvent("全文") }));
    }

    [Test]
    public void Feed_IgnoresNoiseAndEverythingAfterTheResult()
    {
        // Arrange
        var translator = new ClaudeCodeTranslator();
        translator.Feed(ValidInit);
        translator.Feed("""{"type":"result","subtype":"success","is_error":false,"result":""}""");

        // Act
        var noise = translator.Feed("不是 JSON 的雜訊");
        var late = translator.Feed("""{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"太晚"}}}""");

        // Assert
        Assert.That(noise.Events.Concat(late.Events), Is.Empty);
    }

    [Test]
    public void Conclude_WithoutAResultEvent_ExplainsFromTheExitCodeAndStandardError()
    {
        // Arrange
        var translator = new ClaudeCodeTranslator();

        // Act
        var crashed = translator.Conclude(1, "boom\nsomething failed at /Users/someone/.claude/x.json\n");
        var silent = new ClaudeCodeTranslator().Conclude(0, string.Empty);
        var loggedOut = new ClaudeCodeTranslator().Conclude(1, "Not logged in");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(crashed.Error, Does.StartWith("本機的 Claude Code 結束了（代碼 1）：").And.Not.Contain("/Users/someone"));
            Assert.That(silent.Error, Does.Contain("沒有回報結果"));
            Assert.That(loggedOut.Error, Is.EqualTo(ClaudeCodeTranslator.NotLoggedInMessage));
        }
    }

    [TestCase("""{"type":"system","subtype":"init","mcp_servers":[{"name":"kumi","status":"connected"}]}""")]
    [TestCase("""{"type":"system","subtype":"init","tools":"none","mcp_servers":[{"name":"kumi","status":"connected"}]}""")]
    [TestCase("""{"type":"system","subtype":"init","tools":[]}""")]
    [TestCase("""{"type":"system","subtype":"init","tools":[],"mcp_servers":{"kumi":"connected"}}""")]
    [TestCase("""{"type":"system","subtype":"init","tools":[],"mcp_servers":[{"name":"kumi","status":"connected"}],"skills":["pdf"]}""")]
    [TestCase("""{"type":"system","subtype":"init","tools":[],"mcp_servers":[{"name":"kumi","status":"connected"}],"slash_commands":["init"]}""")]
    [TestCase("""{"type":"system","subtype":"init","tools":[],"mcp_servers":[{"name":"kumi","status":"connected"}],"skills":"x"}""")]
    public void Init_ThatIsMissingFieldsOrHasTheWrongShape_IsNotAccepted(string init)
    {
        // Act
        var step = new ClaudeCodeTranslator().Feed(init);

        // Assert
        Assert.That(step.Abort, Is.True);
    }

    [TestCase("""{"type":"assistant","message":{"content":[]}}""")]
    [TestCase("""{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"x"}}}""")]
    [TestCase("""{"type":"result","subtype":"success","is_error":false,"result":"x"}""")]
    public void EventsBeforeAnAcceptedInit_StopTheJob(string line)
    {
        // Act
        var step = new ClaudeCodeTranslator().Feed(line);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(step.Abort, Is.True);
            Assert.That(step.Outcome?.Error, Does.Contain("沒有先回報工具清單"));
            Assert.That(step.Events, Is.Empty);
        }
    }

    [Test]
    public void Init_WithEmptySkillsAndCommandsAndExtraPlugins_IsAccepted()
    {
        // Act
        var step = new ClaudeCodeTranslator().Feed("""{"type":"system","subtype":"init","tools":["mcp__kumi__get_blueprint"],"mcp_servers":[{"name":"kumi","status":"connected"}],"skills":[],"slash_commands":[],"plugins":[{"name":"builtin"}],"agents":["general"]}""");

        // Assert
        Assert.That(step.Abort, Is.False);
    }
}
