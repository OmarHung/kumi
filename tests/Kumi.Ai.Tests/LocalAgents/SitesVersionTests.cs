using Kumi.Ai.Assistant;
using Kumi.Ai.LocalAgents;
using Kumi.Ai.Tests.Assistant.Fakes;
using Kumi.Ai.Tests.HostAgents;

namespace Kumi.Ai.Tests.LocalAgents;

/// <summary>網站清單的三個工具：工具清單與提示都跟著 kumi 的版本（0.24.0 以上才有），舊版的提示拿掉那幾行並請使用者更新。</summary>
[TestFixture]
public sealed class SitesVersionTests
{
    private static readonly string[] SiteTools = ["list_sites", "get_site", "propose_site_changes"];

    [Test]
    public void ToolLists_ProjectAndOrganizationConversationsGetTheSiteToolsOnlyOnANewEnoughKumi()
    {
        // Act
        var oldProject = AgentToolLists.For("WEB", AiRules.MinAgentVersionForEverything);
        var newProject = AgentToolLists.For("WEB", AiRules.MinAgentVersionForSites);
        var oldOrganization = AgentToolLists.For(null, AiRules.MinAgentVersionForEverything);
        var newOrganization = AgentToolLists.For(null, AiRules.MinAgentVersionForSites);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(oldProject.Intersect(SiteTools), Is.Empty);
            Assert.That(newProject, Is.SupersetOf(SiteTools));
            Assert.That(oldOrganization.Intersect(SiteTools), Is.Empty);
            Assert.That(newOrganization, Is.SupersetOf(SiteTools));
            Assert.That(AgentToolLists.SupportsSites(AiRules.MinAgentVersionForEverything), Is.False);
            Assert.That(AgentToolLists.SupportsSites(AiRules.MinAgentVersionForSites), Is.True);
            Assert.That(AgentToolLists.SupportsSites(null), Is.False);
        }
    }

    [Test]
    public void SiteTools_AreInTheSharedListSoTheServerLimitAllowsThem()
    {
        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(LocalAgentTools.SharedTools, Is.SupersetOf(SiteTools));
            Assert.That(LocalAgentTools.Allowed, Is.SupersetOf(SiteTools));
            Assert.That(LocalAgentTools.AllowedForOrganization, Is.SupersetOf(SiteTools));
        }
    }

    [TestCase(false, false)]
    [TestCase(true, false)]
    [TestCase(false, true)]
    [TestCase(true, true)]
    public void AgentPrompts_OnANewKumi_ListTheSiteTools(bool host, bool organization)
    {
        // Act
        var prompt = (host, organization) switch
        {
            (false, false) => LocalPromptBuilder.SystemPrompt("WEB", []),
            (true, false) => LocalPromptBuilder.HostSystemPrompt("WEB", []),
            (false, true) => LocalPromptBuilder.OrganizationSystemPrompt(true),
            (true, true) => LocalPromptBuilder.HostOrganizationSystemPrompt(true),
        };

        // Assert
        using (Assert.EnterMultipleScope())
        {
            foreach (var tool in SiteTools)
            {
                Assert.That(prompt, Does.Contain($"- {tool}："), tool);
            }

            Assert.That(prompt, Does.Not.Contain("這一次沒有 list_sites"));
        }
    }

    [TestCase(false, false)]
    [TestCase(true, false)]
    [TestCase(false, true)]
    [TestCase(true, true)]
    public void AgentPrompts_OnAKumiWithoutSites_DropTheThreeLinesAndSayToUpdate(bool host, bool organization)
    {
        // Act
        var prompt = (host, organization) switch
        {
            (false, false) => LocalPromptBuilder.SystemPrompt("WEB", [], supportsSites: false),
            (true, false) => LocalPromptBuilder.HostSystemPrompt("WEB", [], supportsSites: false),
            (false, true) => LocalPromptBuilder.OrganizationSystemPrompt(true, supportsSites: false),
            (true, true) => LocalPromptBuilder.HostOrganizationSystemPrompt(true, supportsSites: false),
        };

        // Assert
        using (Assert.EnterMultipleScope())
        {
            foreach (var tool in SiteTools)
            {
                Assert.That(prompt, Does.Not.Contain($"- {tool}："), tool);
            }

            Assert.That(prompt, Does.Contain("這一次沒有 list_sites").And.Contain("3 個工具").And.Contain(host ? "更新主機的 kumi" : "kumi update"));
            Assert.That(prompt, Does.Contain("- list_spaces："), "其他工具照舊");
        }
    }

    [Test]
    public void AgentPrompts_OnAKumiWithoutTheSecondPhase_SaySoOnlyOnceForTheSiteTools()
    {
        // Act
        var prompt = LocalPromptBuilder.SystemPrompt("WEB", [], supportsEverything: false, supportsSites: false);

        // Assert
        Assert.That(prompt, Does.Not.Contain("這一次沒有 list_sites、get_site、propose_site_changes 這 3 個工具"));
    }

    [Test]
    public void SystemPrompts_TellTheModelToUseTheSiteToolsAndToProposeNotWrite()
    {
        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(AssistantPrompt.SystemPrompt, Does.Contain("list_sites").And.Contain("propose_site_changes"));
            Assert.That(AssistantPrompt.OrganizationSystemPrompt, Does.Contain("list_sites").And.Contain("propose_site_changes"));
            Assert.That(AssistantPrompt.SystemPrompt, Does.Contain("descriptionRevision"));
        }
    }

    [Test]
    public async Task LocalJob_OnOldAndNewKumi_GetsTheToolsAndThePromptThatMatch()
    {
        // Arrange
        await using var oldHarness = await LocalAgentHarness.StartAsync(LocalAgentHarness.PatientTimings);
        await using var newHarness = await LocalAgentHarness.StartAsync(LocalAgentHarness.PatientTimings);
        var oldJob = await ClaimLocalAsync(oldHarness, AiRules.MinAgentVersionForEverything);
        var newJob = await ClaimLocalAsync(newHarness, AiRules.MinAgentVersionForSites);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(oldJob.AllowedTools.Intersect(SiteTools), Is.Empty);
            Assert.That(oldJob.SystemPrompt, Does.Not.Contain("- list_sites：").And.Contain("這一次沒有 list_sites"));
            Assert.That(newJob.AllowedTools, Is.SupersetOf(SiteTools));
            Assert.That(newJob.SystemPrompt, Does.Contain("- propose_site_changes：").And.Not.Contain("這一次沒有 list_sites"));
        }
    }

    [Test]
    public async Task HostJob_OnOldAndNewWorker_GetsTheToolsAndThePromptThatMatch()
    {
        // Arrange
        await using var oldHarness = await HostHarness.StartAsync();
        await using var newHarness = await HostHarness.StartAsync();
        var oldJob = await ClaimHostAsync(oldHarness, AiRules.MinAgentVersionForEverything);
        var newJob = await ClaimHostAsync(newHarness, AiRules.MinAgentVersionForSites);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(oldJob.AllowedTools.Intersect(SiteTools), Is.Empty);
            Assert.That(oldJob.SystemPrompt, Does.Not.Contain("- get_site：").And.Contain("這一次沒有 list_sites"));
            Assert.That(newJob.AllowedTools, Is.SupersetOf(SiteTools));
            Assert.That(newJob.SystemPrompt, Does.Contain("- get_site：").And.Not.Contain("這一次沒有 list_sites"));
        }
    }

    private static async Task<LocalAgentJob> ClaimLocalAsync(LocalAgentHarness harness, string version)
    {
        harness.Assistant.Projects.OnGet = (_, _) => ItemSamples.DetailWithMember();
        harness.AgentVersion = version;
        var engine = await harness.RegisterAsync();
        await harness.SendAsync(engine, "看一下網站");
        return await harness.ClaimAsync();
    }

    private static async Task<HostJob> ClaimHostAsync(HostHarness harness, string version)
    {
        var setup = await harness.SetUpAsync();
        setup.Worker.AgentVersion = version;
        await harness.CheckInAsync(setup.Worker);
        await harness.SendAsync(harness.Member, setup.Source, "看一下網站");
        return await harness.ClaimAsync(setup.Worker);
    }
}
