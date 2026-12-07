using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Kumi.Knowledge.Persistence;

namespace Kumi.Knowledge.Tests.Sites;

/// <summary>遷移 AddSites：資料庫自己擋同名（不分大小寫）、連結跟著網站刪除、可以退回上一版再回來。</summary>
[TestFixture]
public sealed class SiteMigrationTests
{
    private const string BeforeSites = "20261125084033_AddKnowledgeSafeguards";

    [TearDown]
    public void ClosePooledConnections() => NpgsqlConnection.ClearAllPools();

    [Test]
    public async Task Database_RejectsTheSameNameInAnotherCaseEvenWhenWrittenDirectly()
    {
        // Arrange
        await using var host = await KnowledgeTestHost.StartAsync();
        var organization = Guid.NewGuid();
        await using (var db = await host.CreateDbContextAsync())
        {
            db.Sites.Add(Row(organization, 1, "Example Shop"));
            await db.SaveChangesAsync();
        }

        // Act
        await using var second = await host.CreateDbContextAsync();
        second.Sites.Add(Row(organization, 2, "EXAMPLE shop"));
        var error = Assert.ThrowsAsync<DbUpdateException>(() => second.SaveChangesAsync());

        // Assert
        Assert.That((error!.InnerException as PostgresException)?.SqlState, Is.EqualTo(PostgresErrorCodes.UniqueViolation));
    }

    [Test]
    public async Task Database_DeletingASiteRemovesItsLinks()
    {
        // Arrange
        await using var host = await KnowledgeTestHost.StartAsync();
        var organization = Guid.NewGuid();
        var site = Row(organization, 1, "官網");
        await using (var db = await host.CreateDbContextAsync())
        {
            db.Sites.Add(site);
            db.SiteProjects.Add(new SiteProjectRow { SiteId = site.Id, ProjectId = Guid.NewGuid(), OrganizationId = organization, LinkedAt = DateTimeOffset.UtcNow, LinkedBy = Guid.NewGuid() });
            db.SiteItems.Add(new SiteItemRow { SiteId = site.Id, ItemId = Guid.NewGuid(), OrganizationId = organization, LinkedAt = DateTimeOffset.UtcNow, LinkedBy = Guid.NewGuid() });
            await db.SaveChangesAsync();
        }

        // Act
        await using var cleanup = await host.CreateDbContextAsync();
        await cleanup.Sites.Where(s => s.Id == site.Id).ExecuteDeleteAsync();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(await cleanup.SiteProjects.CountAsync(l => l.SiteId == site.Id), Is.Zero);
            Assert.That(await cleanup.SiteItems.CountAsync(l => l.SiteId == site.Id), Is.Zero);
        }
    }

    [Test]
    public async Task Migrate_DownToTheVersionBeforeAndUpAgain_Works()
    {
        // Arrange
        await using var host = await KnowledgeTestHost.StartAsync();
        await using var db = await host.CreateDbContextAsync();
        var migrator = db.GetService<IMigrator>();

        // Act
        await migrator.MigrateAsync(BeforeSites);
        var tablesAfterDown = await TablesAsync(host);
        await migrator.MigrateAsync();
        var tablesAfterUp = await TablesAsync(host);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(tablesAfterDown, Does.Not.Contain("sites").And.Not.Contain("site_projects").And.Not.Contain("site_items"));
            Assert.That(tablesAfterUp, Does.Contain("sites").And.Contain("site_projects").And.Contain("site_items"));
        }
    }

    private static async Task<string[]> TablesAsync(KnowledgeTestHost host)
    {
        await using var connection = new NpgsqlConnection(host.ConnectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand("SELECT table_name FROM information_schema.tables WHERE table_schema = 'knowledge'", connection);
        var names = new List<string>();
        await using var reader = await command.ExecuteReaderAsync();
        while (await reader.ReadAsync())
        {
            names.Add(reader.GetString(0));
        }

        return [.. names];
    }

    private static SiteRow Row(Guid organization, long number, string name)
    {
        var now = DateTimeOffset.UtcNow;
        return new SiteRow
        {
            Id = Guid.NewGuid(), OrganizationId = organization, Number = number, Name = name, DescriptionRevision = 0,
            CreatedBy = Guid.NewGuid(), CreatedAt = now, UpdatedBy = Guid.NewGuid(), UpdatedAt = now,
        };
    }
}
