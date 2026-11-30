using System.Text.Json;

namespace PmTool.Blueprint.Tests;

/// <summary>匯入藍圖檔：單純的藍圖與匯出檔（baseVersion 加 blueprint）都收，讀出來的藍圖一樣。</summary>
[TestFixture]
public sealed class BlueprintImportTests
{
    private static readonly BlueprintValidator Validator = BlueprintValidator.CreateDefault();

    private static string Example(string name) => File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Examples", name));

    [Test]
    public void Read_BareBlueprint_ReturnsItWithoutMigrations()
    {
        // Arrange
        var text = Example("website-redesign.blueprint.yaml");

        // Act
        var imported = BlueprintImport.Read(Validator, text, DocumentFormat.Yaml);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(imported.IsValid, Is.True, () => string.Join("；", imported.Report.Issues.Select(i => i.Message)));
            Assert.That(imported.Blueprint!.Metadata.Key, Is.EqualTo("website_redesign"));
            Assert.That(imported.Migrations, Is.Null);
            Assert.That(imported.Summary, Is.Null);
        }
    }

    [Test]
    public void Read_ExportFile_ReturnsTheSameBlueprintAsTheBareOne()
    {
        // Arrange
        var bare = Validator.ValidateBlueprint(Example("website-redesign.blueprint.yaml"), DocumentFormat.Yaml).Blueprint!;
        var exported = BlueprintExport.Render("WEB", 7, BlueprintSerializer.ToElement(bare), DocumentFormat.Yaml);

        // Act
        var imported = BlueprintImport.Read(Validator, exported, DocumentFormat.Yaml);

        // Assert
        Assert.That(imported.IsValid, Is.True, () => string.Join("；", imported.Report.Issues.Select(i => i.Message)));
        Assert.That(JsonSerializer.Serialize(imported.Blueprint), Is.EqualTo(JsonSerializer.Serialize(bare)));
    }

    [Test]
    public void Read_ChangeSetDocument_KeepsMigrationsAndSummary()
    {
        // Act
        var imported = BlueprintImport.Read(Validator, Example("split-acceptance.changeset.yaml"), DocumentFormat.Yaml);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(imported.IsValid, Is.True);
            Assert.That(imported.Migrations?.MoveStates, Is.Not.Empty);
            Assert.That(imported.Summary, Does.StartWith("把驗收拆成"));
        }
    }

    [Test]
    public void Read_InvalidBareBlueprint_ReportsIssuesAtTheRoot()
    {
        // Arrange
        const string text = "apiVersion: blueprint/v0\nkind: ProjectBlueprint\nmetadata: { key: x, name: X }\nfields: []\nworkflows: []\n";

        // Act
        var imported = BlueprintImport.Read(Validator, text, DocumentFormat.Yaml);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(imported.IsValid, Is.False);
            Assert.That(imported.Blueprint, Is.Null);
            Assert.That(imported.Report.Issues.Select(i => i.Code), Does.Contain(IssueCodes.StructureRequired));
        }
    }

    [Test]
    public void Read_InvalidExportFile_ReportsIssuesUnderBlueprint()
    {
        // Arrange
        const string text = "baseVersion: 3\nblueprint:\n  apiVersion: blueprint/v0\n  kind: ProjectBlueprint\n  metadata: { key: x, name: X }\n  fields: []\n  workflows: []\n";

        // Act
        var imported = BlueprintImport.Read(Validator, text, DocumentFormat.Yaml);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(imported.IsValid, Is.False);
            Assert.That(imported.Report.Issues.Select(i => i.Path), Has.Some.StartWith("/blueprint"));
        }
    }

    [Test]
    public void Read_UnreadableText_ReportsADocumentIssue()
    {
        // Act
        var imported = BlueprintImport.Read(Validator, "{ not json", DocumentFormat.Json);

        // Assert
        Assert.That(imported.Report.Issues.Select(i => i.Code), Does.Contain(IssueCodes.DocumentSyntax));
    }
}
