using Kumi.Identity;

namespace Kumi.Knowledge.Tests.Sites;

/// <summary>建立網站：誰能建、內容的檢查（一次回齊）、同名、流水號與上限。</summary>
[TestFixture]
public sealed class SiteCreationTests
{
    private KnowledgeTestHost _host = null!;

    [OneTimeSetUp]
    public async Task StartAsync() => _host = await KnowledgeTestHost.StartAsync();

    [OneTimeTearDown]
    public async Task StopAsync() => await _host.DisposeAsync();

    [TestCase(OrganizationRole.Owner)]
    [TestCase(OrganizationRole.Admin)]
    [TestCase(OrganizationRole.Member)]
    public async Task CreateAsync_OrganizationMember_CreatesTheSite(OrganizationRole role)
    {
        // Arrange
        var org = new Org(_host);
        var actor = org.Person(role);

        // Act
        var created = await _host.Sites.CreateAsync(actor, new NewSite("  官網  ", " https://example.com/a ", null), CancellationToken.None);

        // Assert
        var site = created.Succeeded();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(site.Site.Name, Is.EqualTo("官網"));
            Assert.That(site.Site.Url, Is.EqualTo("https://example.com/a"));
            Assert.That(site.Site.Number, Is.EqualTo(1));
            Assert.That(site.Site.CreatedBy, Is.EqualTo(actor.PersonId));
            Assert.That(site.Description, Is.Null);
            Assert.That(site.DescriptionRevision, Is.Zero);
            Assert.That(site.Projects, Is.Empty);
            Assert.That(site.Items, Is.Empty);
            Assert.That(site.ItemCount, Is.Zero);
        }
    }

    [Test]
    public async Task CreateAsync_GuestOrStranger_IsForbiddenAndSeesNothing()
    {
        // Arrange
        var org = new Org(_host);
        var site = await org.CreateAsync("官網");
        var guest = org.Guest();
        var stranger = org.Stranger();

        // Act
        var byGuest = await _host.Sites.CreateAsync(guest, new NewSite("訪客的", null, null), CancellationToken.None);
        var byStranger = await _host.Sites.CreateAsync(stranger, new NewSite("外人的", null, null), CancellationToken.None);
        var readByGuest = await _host.Sites.GetAsync(guest, site.Site.Number, CancellationToken.None);
        var listedByStranger = await _host.Sites.ListAsync(stranger, new SiteQuery(), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(byGuest.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.Forbidden));
            Assert.That(byStranger.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.Forbidden));
            Assert.That(readByGuest.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteNotFound));
            Assert.That(listedByStranger.Succeeded(), Is.Empty);
        }
    }

    [Test]
    public async Task CreateAsync_InvalidNameUrlAndDescription_ReportsEveryProblemAtOnce()
    {
        // Arrange
        var org = new Org(_host);
        var secret = "-----" + "BEGIN RSA PRIVATE KEY-----\nabc";

        // Act
        var result = await _host.Sites.CreateAsync(org.Admin, new NewSite("  ", "ftp://example.com", secret), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Failure?.Kind, Is.EqualTo(Abstractions.FailureKind.Invalid));
            Assert.That(
                result.CodesOf(),
                Is.EqualTo(new[] { KnowledgeErrorCodes.SiteNameRequired, KnowledgeErrorCodes.SiteUrlInvalid, KnowledgeErrorCodes.SiteDescriptionSecret }));
            Assert.That(result.Failure!.Details.Select(d => d.Path), Is.EqualTo(new[] { "name", "url", "description" }));
        }
    }

    [TestCase("a\nb", KnowledgeErrorCodes.SiteNameRequired)]
    [TestCase("a\0b", KnowledgeErrorCodes.SiteNameRequired)]
    [TestCase("a\u200Bb", KnowledgeErrorCodes.SiteNameRequired)]
    public async Task CreateAsync_NameWithInvisibleOrControlCharacters_IsRejected(string name, string code)
    {
        // Arrange
        var org = new Org(_host);

        // Act
        var result = await _host.Sites.CreateAsync(org.Admin, new NewSite(name, null, null), CancellationToken.None);

        // Assert
        Assert.That(result.CodesOf(), Is.EqualTo(new[] { code }));
    }

    [Test]
    public async Task CreateAsync_NameOverTheLimit_IsTooLong()
    {
        // Arrange
        var org = new Org(_host);

        // Act
        var result = await _host.Sites.CreateAsync(org.Admin, new NewSite(new string('字', SiteRules.MaxNameLength + 1), null, null), CancellationToken.None);

        // Assert
        Assert.That(result.CodesOf(), Is.EqualTo(new[] { KnowledgeErrorCodes.SiteNameTooLong }));
    }

    [TestCase("example.com")]
    [TestCase("https://")]
    [TestCase("javascript:alert(1)")]
    [TestCase("https://exa mple.com")]
    [TestCase("https://example.com/\u0007")]
    public async Task CreateAsync_UrlThatIsNotAnAbsoluteHttpAddress_IsRejected(string url)
    {
        // Arrange
        var org = new Org(_host);

        // Act
        var result = await _host.Sites.CreateAsync(org.Admin, new NewSite("官網", url, null), CancellationToken.None);

        // Assert
        Assert.That(result.CodesOf(), Is.EqualTo(new[] { KnowledgeErrorCodes.SiteUrlInvalid }));
    }

    [TestCase("https://user:pass@host.example/")]
    [TestCase("https://user@host.example/")]
    [TestCase("https://example.com/\u200B")]
    [TestCase("https://exam\uFEFFple.com/")]
    [TestCase("http:/example.com")]
    [TestCase("https:example.com")]
    public async Task CreateAndUpdateAsync_UrlWithCredentialsInvisibleCharactersOrMissingSlashes_IsRejected(string url)
    {
        // Arrange
        var org = new Org(_host);
        var site = await org.CreateAsync("既有的");

        // Act
        var created = await _host.Sites.CreateAsync(org.Admin, new NewSite("新的", url, null), CancellationToken.None);
        var updated = await _host.Sites.UpdateAsync(org.Admin, site.Site.Number, new SitePatch { Url = url }, CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(created.CodesOf(), Is.EqualTo(new[] { KnowledgeErrorCodes.SiteUrlInvalid }));
            Assert.That(updated.CodesOf(), Is.EqualTo(new[] { KnowledgeErrorCodes.SiteUrlInvalid }));
        }
    }

    [TestCase("HTTPS://Example.com/a")]
    [TestCase("http://example.com:8080/a?b=c#d")]
    public async Task CreateAsync_UppercaseSchemeOrPort_IsAccepted(string url)
    {
        // Arrange
        var org = new Org(_host);

        // Act
        var created = await _host.Sites.CreateAsync(org.Admin, new NewSite("官網", url, null), CancellationToken.None);

        // Assert
        Assert.That(created.Succeeded().Site.Url, Is.EqualTo(url));
    }

    [Test]
    public async Task CreateAsync_UrlTooLong_IsRejected()
    {
        // Arrange
        var org = new Org(_host);
        var url = "https://example.com/" + new string('a', SiteRules.MaxUrlLength);

        // Act
        var result = await _host.Sites.CreateAsync(org.Admin, new NewSite("官網", url, null), CancellationToken.None);

        // Assert
        Assert.That(result.CodesOf(), Is.EqualTo(new[] { KnowledgeErrorCodes.SiteUrlInvalid }));
    }

    [Test]
    public async Task CreateAsync_BlankUrlAndDescription_AreStoredAsNothing()
    {
        // Arrange
        var org = new Org(_host);

        // Act
        var site = (await _host.Sites.CreateAsync(org.Admin, new NewSite("官網", "   ", " \n  "), CancellationToken.None)).Succeeded();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(site.Site.Url, Is.Null);
            Assert.That(site.Description, Is.Null);
            Assert.That(site.DescriptionRevision, Is.Zero);
        }
    }

    [Test]
    public async Task CreateAsync_Description_IsKeptAsWrittenAndStartsRevisionOne()
    {
        // Arrange
        var org = new Org(_host);
        var text = "\n  ## 主機\r\n- 位址 example.com\n";

        // Act
        var site = (await _host.Sites.CreateAsync(org.Admin, new NewSite("官網", null, text), CancellationToken.None)).Succeeded();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(site.Description, Is.EqualTo("\n  ## 主機\n- 位址 example.com\n"));
            Assert.That(site.DescriptionRevision, Is.EqualTo(1));
            Assert.That(site.DescriptionUpdatedBy, Is.EqualTo(org.Admin.PersonId));
            Assert.That(site.DescriptionUpdatedAt, Is.EqualTo(site.Site.CreatedAt));
        }
    }

    [Test]
    public async Task CreateAsync_DescriptionOverTheLimitOrWithControlCharacters_IsRejected()
    {
        // Arrange
        var org = new Org(_host);

        // Act
        var tooLong = await _host.Sites.CreateAsync(org.Admin, new NewSite("甲", null, new string('x', SiteRules.MaxDescriptionLength + 1)), CancellationToken.None);
        var control = await _host.Sites.CreateAsync(org.Admin, new NewSite("乙", null, "a\u0001b"), CancellationToken.None);
        var nul = await _host.Sites.CreateAsync(org.Admin, new NewSite("丙", null, "a\0b"), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(tooLong.CodesOf(), Is.EqualTo(new[] { KnowledgeErrorCodes.SiteDescriptionTooLong }));
            Assert.That(control.CodesOf(), Is.EqualTo(new[] { KnowledgeErrorCodes.SiteDescriptionInvalid }));
            Assert.That(nul.CodesOf(), Is.EqualTo(new[] { KnowledgeErrorCodes.SiteDescriptionInvalid }));
        }
    }

    [Test]
    public async Task CreateAsync_SameNameInAnyCase_IsTakenEvenWhenArchived()
    {
        // Arrange
        var org = new Org(_host);
        var first = await org.CreateAsync("Example Shop");
        await _host.Sites.SetArchivedAsync(org.Admin, first.Site.Number, true, CancellationToken.None);

        // Act
        var second = await _host.Sites.CreateAsync(org.Admin, new NewSite("example SHOP", null, null), CancellationToken.None);
        var otherOrganization = await _host.Sites.CreateAsync(new Org(_host).Admin, new NewSite("Example Shop", null, null), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(second.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteNameTaken));
            Assert.That(second.Failure?.Kind, Is.EqualTo(Abstractions.FailureKind.Conflict));
            Assert.That(second.Failure!.Details.Single().Path, Is.EqualTo("name"));
            Assert.That(otherOrganization.Succeeded, Is.True);
        }
    }

    [Test]
    public async Task CreateAsync_NumbersCountUpPerOrganization()
    {
        // Arrange
        var org = new Org(_host);
        var other = new Org(_host);

        // Act
        var first = await org.CreateAsync("甲");
        var second = await org.CreateAsync("乙");
        var elsewhere = await other.CreateAsync("甲");

        // Assert
        Assert.That(new[] { first.Site.Number, second.Site.Number, elsewhere.Site.Number }, Is.EqualTo(new long[] { 1, 2, 1 }));
    }

    [Test]
    public async Task CreateAsync_ConcurrentSameName_OnlyOneWins()
    {
        // Arrange
        var org = new Org(_host);

        // Act
        var results = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ =>
            _host.Sites.CreateAsync(org.Admin, new NewSite("同時建立", null, null), CancellationToken.None)));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(results.Count(r => r.Succeeded), Is.EqualTo(1));
            Assert.That(results.Where(r => !r.Succeeded).Select(r => r.Failure!.Code), Is.All.EqualTo(KnowledgeErrorCodes.SiteNameTaken));
        }
    }

    [Test]
    public async Task CreateAsync_OrganizationAtTheSiteLimit_IsRefused()
    {
        // Arrange
        var org = new Org(_host);
        await using (var db = await _host.CreateDbContextAsync())
        {
            var now = DateTimeOffset.UtcNow;
            db.Sites.AddRange(Enumerable.Range(1, SiteRules.MaxSitesPerOrganization).Select(number => new Persistence.SiteRow
            {
                Id = Guid.NewGuid(), OrganizationId = org.Id, Number = number, Name = $"站 {number}", DescriptionRevision = 0,
                CreatedBy = org.Admin.PersonId, CreatedAt = now, UpdatedBy = org.Admin.PersonId, UpdatedAt = now,
            }));
            await db.SaveChangesAsync();
        }

        // Act
        var result = await _host.Sites.CreateAsync(org.Admin, new NewSite("多出來的", null, null), CancellationToken.None);

        // Assert
        Assert.That(result.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteLimitReached));
    }
}
