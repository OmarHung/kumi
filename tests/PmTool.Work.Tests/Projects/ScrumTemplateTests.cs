using PmTool.Blueprint;
using PmTool.Blueprint.Model;
using PmTool.Work.Templates;

namespace PmTool.Work.Tests.Projects;

/// <summary>內建模板「Scrum 衝刺」：審查之後還有一關測試，沒過可以退回。</summary>
[TestFixture]
public sealed class ScrumTemplateTests
{
    private static WorkTemplate Scrum() => new TemplateCatalog(BlueprintValidator.CreateDefault()).Find("scrum")!;

    private static Workflow SprintFlow() => Scrum().Blueprint.Workflows.Single(w => w.Key == "sprint_flow");

    [Test]
    public void Catalog_Scrum_TestingComesAfterReviewAndBeforeDone()
    {
        // Act
        var flow = SprintFlow();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(
                flow.States.Select(s => s.Key),
                Is.EqualTo(new[] { "todo", "in_progress", "in_review", "testing", "done", "canceled" }));
            var testing = flow.States.Single(s => s.Key == "testing");
            Assert.That(testing.Name, Is.EqualTo("測試中"));
            Assert.That(testing.Category, Is.EqualTo(StateCategory.InProgress));
        }
    }

    [Test]
    public void Catalog_Scrum_TestingCanPassFailOrBeCanceled()
    {
        // Act
        var transitions = SprintFlow().Transitions!.Select(t => (t.From, t.To)).ToArray();

        // Assert：審查過了進測試；測試過了才完成，沒過退回進行中；不用另外測的審查過了可以直接完成。
        Assert.That(transitions, Is.SupersetOf(new[]
        {
            ("in_review", "testing"),
            ("testing", "done"),
            ("testing", "in_progress"),
            ("testing", "canceled"),
            ("in_review", "done"),
            ("in_review", "in_progress"),
        }));
        Assert.That(transitions, Does.Not.Contain(("todo", "testing")), "沒寫完、沒審查過的不能直接進測試");
    }

    [Test]
    public void Catalog_Scrum_ExamplesFillEveryColumnOfTheCurrentSprintIncludingTesting()
    {
        // Act
        var current = Scrum().Examples.Where(e => e.Cycle == "sprint_now").Select(e => e.State).ToHashSet();

        // Assert：範例最多 8 筆（TemplateTests），所以不另加一筆，讓目前衝刺的看板每一欄都看得到一張。
        Assert.That(current, Is.SupersetOf(new[] { "in_progress", "in_review", "testing" }));
    }

    [Test]
    public void Catalog_Scrum_VersionMovesOnBecauseTheFlowChanged()
    {
        // Act
        var template = Scrum();

        // Assert：開專案時記進專案的 basedOn，看得出是從哪一版開的。
        Assert.That(template.Version, Is.EqualTo("1.1.0"));
    }
}
